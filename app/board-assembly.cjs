const fs = require('node:fs');
const path = require('node:path');
const { Euler } = require('three/src/math/Euler.js');
const { Matrix4 } = require('three/src/math/Matrix4.js');
const { Vector3 } = require('three/src/math/Vector3.js');
const kicad = require('./kicad.cjs');

// Files sharing a KiCad basename describe one design, even if opened through
// different extensions or a symlink to the project folder.
function designKey(source) {
  const real = file => fs.existsSync(file) ? fs.realpathSync(file) : file;
  const file = real(path.resolve(source));
  return path.join(real(path.dirname(file)),path.basename(file,path.extname(file)));
}
function boardLinks(folder, saved, explicit) {
  const links = (saved?.kicadBoards ?? (saved?.kicad ? [saved.kicad] : [])).map(link => ({
    ...link, source:path.resolve(folder,link.file),
  }));
  const source = explicit || (!links.length && !saved?.kicadBoards && kicad.discover(folder));
  if (source && !links.some(link => designKey(link.source) === designKey(source))) {
    links.push({source});
  }
  return links;
}
function vector(values) {
  if (!Array.isArray(values) || values.length !== 3 ||
      !values.every(n => Number.isFinite(n) && Math.abs(n) <= 1e7)) {
    throw Error('Provide three finite placement values within ±10,000,000');
  }
  return values;
}

// Transform a fresh copy from the original on every edit. The renderer,
// measurements, sections and exported part meshes all see the same coordinates.
const originals = new WeakMap();
function placeMesh(mesh, position, rotation) {
  const raw = originals.get(mesh) || mesh;
  if ([...position,...rotation].every(v => v === 0)) return raw;
  const angles = rotation.map(deg => deg * Math.PI / 180);
  const matrix = new Matrix4().makeRotationFromEuler(new Euler(...angles,'ZYX'));
  matrix.setPosition(...position);
  const attributes = {...raw.attributes};
  const point = new Vector3();
  for (const kind of ['position','normal']) {
    if (!attributes[kind]) continue;
    const array = attributes[kind].array.slice();
    for (let i = 0; i < array.length; i += 3) {
      point.fromArray(array,i);
      if (kind === 'normal') point.transformDirection(matrix);
      else point.applyMatrix4(matrix);
      point.toArray(array,i);
    }
    attributes[kind] = {...attributes[kind],array};
  }
  const result = {...raw,attributes};
  originals.set(result,raw);
  return result;
}
function bounds(mesh) {
  const points = mesh.attributes.position.array;
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (let i = 0; i < points.length; i++) {
    const a = i % 3;
    min[a] = Math.min(min[a],points[i]);
    max[a] = Math.max(max[a],points[i]);
  }
  return {min,max,size:max.map((v,a) => v-min[a])};
}
function beside(parts, others) {
  if (!parts.length || !others.length) return [0,0,0];
  const low = (list,i) => Math.min(...list.map(p => p.bounds.min[i]));
  const high = (list,i) => Math.max(...list.map(p => p.bounds.max[i]));
  const midY = list => (low(list,1)+high(list,1))/2;
  return [high(others,0)+10-low(parts,0),midY(others)-midY(parts),0].map(v => Math.round(v*1000)/1000);
}

function createAssembly({state, geometries, load, emit, changed}) {
  const boards = new Map();
  let active, explicitLinks = false, placementRevision = 0;
  const list = () => [...boards.values()];
  const busy = () => list().some(b => b.state.syncing || b.state.checking);
  function current(id = active) {
    const board = boards.get(id);
    if (!board) throw Error(id ? 'Unknown board ID' : 'Open a KiCad project in this tab first');
    return board;
  }
  function status() {
    return {kicad:boards.get(active)?.state || null,kicadBoards:list().map(b => b.state)};
  }
  function save() {
    if (!boards.size && !explicitLinks) return {};
    const kicadBoards = list().map(({state:b}) => ({
      id:b.id, file:path.relative(state.folder,b.source), origin:b.origin,
      position:b.position, rotation:b.rotation,
      collapsed:state.groups.find(g => g.boardId === b.id)?.collapsed,
    }));
    return {kicad:kicadBoards[0],kicadBoards,activeBoardId:active,kicadView:boards.get(active)?.state.view};
  }
  function activate(id, view = boards.get(active)?.state.view) {
    const {state:b} = current(id);
    active = b.id;
    if (['3d','layout','schematic'].includes(view)) {
      b.view = (view === 'layout' && !b.board || view === 'schematic' && !b.schematic) ? '3d' : view;
    }
  }
  function groups() {
    const old = state.groups;
    const manual = old.filter(g => !g.boardId);
    const automatic = list().map(({state:b}) => {
      const existing = old.find(g => g.boardId === b.id);
      const name = list().filter(other => other.state.name === b.name).length > 1
        ? b.id + ' · ' + b.name : b.name;
      return {id:'board-group-'+b.id,boardId:b.id,name,
        collapsed:existing?.collapsed ?? b.initiallyCollapsed ?? (boards.size > 1),
        partIds:state.parts.filter(p => p.boardId === b.id).map(p => p.id)};
    });
    state.groups = [...automatic,...manual];
  }
  function transform(b, position, rotation) {
    vector(position);
    vector(rotation);
    b.position = position;
    b.rotation = rotation;
    for (const part of state.parts.filter(p => p.boardId === b.id)) {
      const mesh = placeMesh(geometries.get(part.id),position,rotation);
      geometries.set(part.id,mesh);
      part.bounds = bounds(mesh);
    }
    const source = state.sources.find(s => s.boardId === b.id);
    if (source) source.placementRevision = ++placementRevision;
  }
  function discard(files) {
    const ids = new Set(state.parts.filter(p => files.has(p.source)).map(p => p.id));
    for (const id of ids) geometries.delete(id);
    state.parts = state.parts.filter(p => !ids.has(p.id));
    state.sources = state.sources.filter(s => !files.has(s.path));
    state.selectionIds = state.selectionIds.filter(id => !ids.has(id));
    state.selection = state.selectionIds.at(-1) || null;
    for (const g of state.groups) g.partIds = g.partIds.filter(id => !ids.has(id));
  }
  async function attach(link, prior) {
    const {source,origin} = link;
    if (!state.folder) throw Error('Open a CAD folder before linking a board');
    if (list().some(b => designKey(b.state.source) === designKey(source))) {
      throw Error('This KiCad project is already linked');
    }
    let index = 1;
    while (boards.has('pcb-'+index)) index++;
    const id = link.id ?? 'pcb-'+index;
    if (typeof id !== 'string' || !/^pcb-[1-9]\d{0,8}$/.test(id) || boards.has(id)) throw Error('Invalid or duplicate board ID');
    const position = vector(link.position ?? [0,0,0]), rotation = vector(link.rotation ?? [0,0,0]);
    const autoPlace = !prior && boards.size > 0;
    let first = true;
    const project = kicad.createProject({
      source, folder:state.folder, origin, id, restoring:!!prior, onChange:emit,
      onBoard:async (file,preview) => {
        const saved = prior?.get(path.relative(state.folder,file));
        const b = project.state;
        await load(file,true,false,preview,saved?.parts,id);
        const parts = state.parts.filter(p => p.boardId === id);
        const others = state.parts.filter(p => p.boardId && p.boardId !== id);
        transform(b,first && autoPlace ? beside(parts,others) : b.position,b.rotation);
        groups();
        if (first && (!state.controls.camera || autoPlace)) {
          if (autoPlace) state.controls = {...state.controls,view:'fit',camera:null};
          state.viewRequest++;
          state.controlsRevision++;
        }
        first = false;
        emit();
      },
    });
    Object.assign(project.state,{id,position,rotation,initiallyCollapsed:link.collapsed});
    boards.set(id,project);
    active = id;
    if (!prior) {
      discard(kicad.modelFiles(source));
      project.state.view = '3d';
    }
    await project.refresh();
    groups();
  }
  function unlink(id) {
    const board = current(id);
    if (board.state.syncing || board.state.checking) throw Error('KiCad is busy');
    const view = current().state.view;
    board.close();
    boards.delete(id);
    discard(new Set(state.sources.filter(s => s.boardId === id).map(s => s.path)));
    if (id === active) {
      active = boards.keys().next().value;
      if (active) activate(active,view);
    }
    explicitLinks = true;
    groups();
    changed();
  }
  function close() {
    for (const b of boards.values()) b.close();
    boards.clear();
    active = undefined;
    explicitLinks = false;
  }
  return {list,busy,status,save,activate,current,groups,attach,transform,unlink,close,
    restoreEmpty:() => { explicitLinks = true; }};
}
module.exports = { createAssembly, boardLinks, designKey, placeMesh, bounds, beside };
