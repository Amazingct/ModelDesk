// KiCad emits a self-contained GLB with a primitive per face. Keep each component
// selectable as one part and each board layer as one mesh, not thousands of faces.
async function readBoard(bytes) {
  const { LoadingManager, Matrix4 } = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const manager = new LoadingManager();
  manager.setURLModifier(() => { throw Error('External resources in board preview'); });
  const loader = new GLTFLoader(manager);
  const { scene, parser } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''
  );
  // glTF uses metres and Y up. KiCad STEP uses millimetres and Z up.
  const toCAD = new Matrix4().makeRotationX(Math.PI / 2).multiply(new Matrix4().makeScale(1000,1000,1000));
  scene.updateMatrixWorld(true);
  const components = [], layers = [], keys = new Map();
  scene.traverse(node => {
    const assoc = parser.associations.get(node);
    if (assoc?.nodes == null || assoc.meshes == null) return;
    const faces = node.isMesh ? [node] : node.children.filter(child => child.isMesh);
    if (!faces.length) return;
    const name = parser.json.meshes[assoc.meshes].name || 'Board part';
    const ref = node.userData.name || '';
    const kind = /_(PCB|copper|pad|via|silkscreen|soldermask)$/i.exec(name)?.[1].toLowerCase();
    const layer = kind && (!ref || ref.startsWith('=>')) ? kind : null;
    const isComponent = !layer && ref && !ref.startsWith('=>');
    const mesh = combine(faces, toCAD);
    if (!mesh.index.array.length) return;
    const side = ['silkscreen','soldermask'].includes(layer)
      ? (mesh.attributes.position.array[2] > 0 ? 'Front' : 'Back') : '';
    const base = layer ? 'layer:' + layer + side : 'part:' + (isComponent ? ref : name);
    const count = keys.get(base) || 0;
    keys.set(base, count + 1);
    mesh.boardKey = base + ':' + count;
    mesh.name = isComponent ? ref + ' · ' + name : side ? side + ' ' + layer : name;
    // Keep mask openings and underlying copper visible. An almost-opaque PCB
    // substrate must still write depth, or components on the far side bleed through.
    if (layer === 'soldermask') mesh.opacity = faces[0].material.opacity;
    (layer && layer !== 'pcb' ? layers : components).push(mesh);
  });
  // Legacy STEP projects saved components first and the substrate last.
  const meshes = components.concat(layers);
  if (!meshes.length) throw Error('KiCad preview contains no triangles');
  return {success:true, root:{name:'KiCad',meshes:meshes.map((_,i)=>i),children:[]},meshes};
}

function combine(faces, toCAD) {
  const positions = [], normals = [], indices = [], colors = [];
  for (const face of faces) {
    const g = face.geometry.clone().applyMatrix4(toCAD.clone().multiply(face.matrixWorld));
    if (!g.attributes.normal) g.computeVertexNormals();
    const offset = positions.length / 3;
    const {position, normal} = g.attributes;
    const rgb = face.material.color.toArray();
    if (!colors.length || rgb.some((c,i) => colors.at(-1)[i+1] !== c)) colors.push([offset,...rgb]);
    for (let i=0; i<position.count; i++) {
      positions.push(position.getX(i),position.getY(i),position.getZ(i));
      normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
    }
    for (let i=0; i<(g.index?.count ?? position.count); i++) indices.push(offset + (g.index ? g.index.getX(i) : i));
  }
  // Run-length encode the linear RGB per vertex to keep the local API small.
  return {
    attributes:{position:{array:positions},normal:{array:normals}}, index:{array:indices},
    ...(colors.length > 1 ? {color:[1,1,1], colorRuns:colors} : {color:colors[0].slice(1)})
  };
}

// Mesh order changes when a missing component model becomes available. Retain
// the slots used by project settings, group members and selection on refresh.
function boardSlots(meshes, previous) {
  const byKey = new Map(previous.filter(p=>p.boardKey).map(p=>[p.boardKey,p.index]));
  if (!byKey.size) return meshes.map((_,i)=>i);
  let next = previous.reduce((n,p)=>Math.max(n,p.index+1),0);
  return meshes.map(m=>byKey.get(m.boardKey) ?? next++);
}
module.exports = { readBoard, boardSlots };
