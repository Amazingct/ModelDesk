const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const run = promisify(require('node:child_process').execFile);
const { locate, cliEnvironment } = require('./kicad-cli.cjs');
const extensions = /\.kicad_(pro|pcb|sch)$/i;
let executable;
function project(file, restoring = false) {
  const source = path.resolve(file);
  if (!extensions.test(source) || (!restoring && !fs.statSync(source).isFile())) throw Error('Choose a KiCad project, board or schematic');
  return source;
}
function discover(folder) {
  const files = fs.readdirSync(folder).filter(f => extensions.test(f) && !/^[.~]/.test(f));
  const priority = ['pro','pcb','sch'];
  for (const ext of priority) {
    const matches = files.filter(file => file.endsWith('.kicad_' + ext));
    if (matches.length > 1) return null;
    if (matches.length) return path.join(folder,matches[0]);
  }
  return null;
}
// A project-local STEP referenced by a footprint is already placed by KiCad.
// Don't also load the loose library model at the mechanical assembly origin.
function modelFiles(source) {
  const files = new Set();
  if (!source) return files;
  const pcb = source.replace(extensions, '.kicad_pcb');
  if (!fs.existsSync(pcb)) return files;
  const dir = path.dirname(pcb);
  for (const [,file] of fs.readFileSync(pcb,'utf8').matchAll(/\(model\s+"([^"]+)"/g)) {
    files.add(path.resolve(dir, file.replace('${KIPRJMOD}',dir)));
  }
  return files;
}
function stamp(file) {
  try { const s = fs.statSync(file); return s.mtimeMs + ':' + s.size; } catch { return '-'; }
}
function issues(data) {
  const entries = [
    ...(data.violations || []), ...(data.unconnected_items || []), ...(data.schematic_parity || []),
    ...(data.sheets || []).flatMap(sheet => sheet.violations || []),
  ];
  return entries.filter(v => !v.excluded).map(({type,severity,description,items}) => ({type,severity,description,items}));
}

function createProject({ source, folder, origin, id, restoring, onChange, onBoard }) {
  const base = project(source,restoring).replace(extensions, '');
  const board = base + '.kicad_pcb', schematic = base + '.kicad_sch';
  // Preserve the original single-board STEP path for older project settings.
  const out = path.join(folder,'_modeldesk','KiCad',id && id !== 'pcb-1' ? id : '');
  const step = path.join(out, path.basename(base) + '.step');
  const controller = new AbortController();
  const state = { source, name:path.basename(base), board:null, schematic:null, step:null,
    renderMode:null, view:source.endsWith('.kicad_pcb') ? 'layout' : 'schematic',
    origin:Array.isArray(origin) && origin.length===2 && origin.every(Number.isFinite) ? origin : [0,0],
    sheets:[], layers:[], revision:0, syncing:false, checking:false, checks:null, errors:[], warnings:[] };
  let lastReports = {};
  let drawings = { schematic:[], layout:[] };
  let applied, observed, lastBoard, lastSheets, timer, closed = false;
  const notify = () => { if (!closed) onChange(); };
  const signature = () => {
    const sheets = new Set([schematic]);
    // Also follow sibling sub-sheets in hierarchical designs.
    try {
      for (const name of fs.readdirSync(path.dirname(base))) {
        if (name.endsWith('.kicad_sch') && !name.startsWith('~')) sheets.add(path.join(path.dirname(base),name));
      }
    } catch {}
    const shared = [stamp(base + '.kicad_pro'), stamp(base + '.kicad_dru')];
    return JSON.stringify({
      pcb: JSON.stringify([shared,stamp(board),state.origin]),
      sch: JSON.stringify([shared,[...sheets].sort().map(f => [f,stamp(f)])]),
    });
  };
  let cliUnavailable = false;
  async function invoke(args) {
    if (!cliUnavailable) executable ||= await locate();
    cliUnavailable = !executable;
    if (!executable) throw Error('KiCad 10+ is required. Run bash install.sh.');
    state.version = executable.version;
    try {
      return await run(executable.file, args, { env:cliEnvironment(), cwd:path.dirname(base), timeout:180000, signal:controller.signal, maxBuffer:16*1024*1024 });
    } catch (error) {
      throw Error((error.stderr || error.stdout || error.message).trim().slice(-1500));
    }
  }
  async function refresh(automatic = false) {
    if (state.syncing || state.checking) throw Error('KiCad is busy');
    cliUnavailable = false;
    const generation = signature();
    const { pcb, sch } = JSON.parse(generation);
    // A schematic-only save should not rebuild or retessellate a large assembly.
    // Explicit refreshes always include referenced library and 3D model changes.
    const updateBoard = !automatic || pcb !== lastBoard || !!state.errors.length;
    const updateSheets = !automatic || sch !== lastSheets || !!state.errors.length;
    state.syncing = true;
    state.errors = []; state.checks = null;
    if (updateBoard) state.warnings = [];
    state.board = fs.existsSync(board) ? board : null;
    state.schematic = fs.existsSync(schematic) ? schematic : null;
    if (!state.schematic && state.view === 'schematic') state.view = 'layout';
    if (!state.board && state.view === 'layout') state.view = 'schematic';
    notify();
    let tmp;
    async function attempt(label, action) {
      if (closed) return;
      try { await action(); }
      catch (error) { state.errors.push(label + ': ' + error.message); }
      notify();
    }
    try {
      fs.mkdirSync(out,{recursive:true});
      tmp = fs.mkdtempSync(path.join(out,'.sync-'));
      if (!state.board && !state.schematic) state.errors.push('No matching .kicad_pcb or .kicad_sch file yet');
      if (!state.schematic) { state.sheets = []; drawings.schematic = []; }
      if (!state.board) {
        state.layers = []; drawings.layout = [];
        if (state.step) state.errors.push('PCB file missing. The last 3D export is still visible.');
      }
      if (state.schematic && updateSheets) await attempt('Schematic', async () => {
        const dir = path.join(tmp,'sheets');
        await invoke(['sch','export','svg','-o',dir + path.sep,schematic]);
        const sheets = fs.readdirSync(dir).filter(f => f.endsWith('.svg')).sort();
        if (!sheets.length) throw Error('KiCad produced no sheets');
        drawings.schematic = sheets.map(f => fs.readFileSync(path.join(dir,f),'utf8'));
        state.sheets = sheets.map(f => path.basename(f,'.svg'));
        state.revision++;
      });
      if (state.board && updateBoard) {
        await attempt('Layout', async () => {
          const result = [];
          for (const side of ['F','B']) {
            const svg = path.join(tmp,side + '.svg');
            await invoke(['pcb','export','svg','--mode-single','--layers',side + '.Cu,' + side + '.Silkscreen,Edge.Cuts',
              '--page-size-mode','2','--exclude-drawing-sheet','-o',svg,board]);
            result.push(fs.readFileSync(svg,'utf8'));
          }
          drawings.layout = result;
          state.layers = ['Front','Back'];
          state.revision++;
        });
        await attempt('3D model', async () => {
          const file = path.join(tmp,'board.step');
          const preview = path.join(tmp,'board.glb');
          const shared = ['--subst-models','--user-origin',state.origin.join('x') + 'mm'];
          const logWarnings = ({stdout,stderr}) => {
            const warnings = (stdout + '\n' + stderr).split(/\r?\n/).filter(line =>
              /could not add|file not found|missing model|warning:|self-interference check failed/i.test(line));
            state.warnings = [...new Set([...state.warnings,...warnings])];
          };
          logWarnings(await invoke(['pcb','export','step',...shared,'-o',file,board]));
          if (closed) return;
          fs.renameSync(file,step);
          // Keep the mechanical STEP independent of the detailed display mesh.
          try {
            logWarnings(await invoke(['pcb','export','glb',...shared,
              '--include-tracks','--include-pads','--include-zones','--cut-vias-in-body',
              '--include-silkscreen','--include-soldermask','-o',preview,board]));
            if (closed) return;
            await onBoard(step,preview);
            state.renderMode = 'detailed';
          } catch (error) {
            if (closed) return;
            state.warnings.push('Using basic STEP preview. Detailed KiCad export failed: ' + error.message);
            await onBoard(step);
            state.renderMode = 'step';
          }
          state.step = step;
        });
      }
      state.updatedAt = Date.now();
      lastBoard = pcb;
      lastSheets = sch;
    } finally {
      if (tmp) fs.rmSync(tmp,{recursive:true,force:true});
      applied = observed = generation;
      state.syncing = false;
      notify();
    }
  }
  async function check(kind = 'all') {
    if (state.syncing || state.checking) throw Error('KiCad is busy');
    if (!['erc','drc','all'].includes(kind)) throw Error('Use erc, drc or all');
    const jobs = [['erc',state.schematic,'sch'],['drc',state.board,'pcb']].filter(([name,file]) => file && (kind === 'all' || kind === name));
    if (!jobs.length) throw Error('No matching KiCad source for this check');
    const before = signature();
    state.checking = true; state.checks = null; notify();
    let tmp;
    try {
      tmp = fs.mkdtempSync(path.join(out,'.checks-'));
      const reports = {};
      for (const [name,file,type] of jobs) {
        const output = path.join(tmp,name + '.json');
        await invoke([type,name,'--format','json','-o',output,file]);
        const data = JSON.parse(fs.readFileSync(output,'utf8'));
        reports[name] = issues(data);
      }
      if (before !== signature()) throw Error('Design changed during checks. Rerun on the saved version.');
      lastReports = reports;
      const all = Object.values(reports).flat();
      state.checks = { ran:Object.keys(reports), errors:all.filter(x => x.severity === 'error').length,
        warnings:all.filter(x => x.severity === 'warning').length, total:all.length, updatedAt:Date.now() };
      return { ...state.checks, reports };
    } finally {
      if (tmp) fs.rmSync(tmp,{recursive:true,force:true});
      state.checking = false; notify();
    }
  }
  timer = setInterval(() => {
    if (state.syncing || state.checking || closed) return;
    const now = signature();
    if (now !== applied && now === observed) refresh(true).catch(e => { state.errors = [e.message]; notify(); });
    observed = now;
  }, 1000);
  timer.unref();
  return {
    state, refresh, check,
    reports: () => state.checks ? lastReports : {},
    drawing(view,index) {
      if (!['schematic','layout'].includes(view) || !drawings[view][index]) throw Error('Drawing not ready');
      return { svg:drawings[view][index] };
    },
    view(name) {
      if (!['schematic','layout','3d'].includes(name)) throw Error('Use schematic, layout or 3d');
      if (name === 'schematic' && !state.schematic || name === 'layout' && !state.board) throw Error('Source file unavailable');
      state.view = name; notify();
    },
    origin(x,y) {
      if (![x,y].every(Number.isFinite)) throw Error('Supply X and Y in mm');
      if (state.syncing || state.checking) throw Error('KiCad is busy');
      state.origin = [x,y]; return refresh();
    },
    close() { closed = true; clearInterval(timer); controller.abort(); drawings = {}; },
  };
}
module.exports = { project, discover, modelFiles, createProject };
