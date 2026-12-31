const $ = id => document.getElementById(id);
const call = (route, body) => window.modeldesk.api('kicad/' + route, body);
const paper = $('paper'), image = $('drawing');
let board, key, previous, selected = 0, zoom = 1, x = 0, y = 0, drag, reportId;
const text = (tag, value, cls = '') => {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = cls;
  return node;
};
function action(element, fn) {
  element.onclick = async () => {
    try { await fn(); }
    catch (error) {
      $('status').textContent = error.message;
      if (!$('boardPanel').hidden) $('boardNotice').textContent = error.message;
      if (!$('boardReport').hidden) $('ruleSummary').textContent = error.message;
    }
  };
}
async function pick(link) {
  const kind = link ? 'link' : 'kicad';
  const files = await window.desktop?.choose(kind);
  if (files?.length) await call(link ? 'link' : 'open', {path:files[0]});
}
for (const id of ['emptyBoard','openBoard']) action($(id), () => pick(false));
action($('linkBoard'), () => pick(true));
action($('boardRefresh'), () => call('refresh', {id:board.id}));
action($('boardHealth'), () => { $('boardReport').hidden = !$('boardReport').hidden; });
action($('hideReport'), () => { $('boardReport').hidden = true; });
action($('runChecks'), () => call('check', { kind:'all', id:board.id }));
for (const el of document.querySelectorAll('[data-mode]')) action(el, () => call('view',{view:el.dataset.mode}));

const panel = $('boardPanel');
const fields = [];
let placementKey, listKey, unlinkId;
for (const [kind, unit] of [['Position','mm'],['Rotation','°']]) {
  const row = text('div','','placement-row');
  row.append(text('span',kind+' ('+unit+')'));
  for (const axis of ['X','Y','Z']) {
    const label = text('label',axis);
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.required = true;
    input.setAttribute('aria-label',kind+' '+axis);
    fields.push(input);
    label.append(input);
    row.append(label);
  }
  $('placementFields').append(row);
}
function resetUnlink() {
  unlinkId = null;
  $('unlinkBoard').textContent = 'Unlink…';
  $('boardNotice').textContent = '';
}
function showPanel(open) {
  resetUnlink();
  panel.hidden = !open;
  $('boardPicker').setAttribute('aria-expanded',String(open));
  if (open) {
    $('boardReport').hidden = true;
    fields.forEach((input,i) => input.value = [...board.position,...board.rotation][i]);
  }
}
action($('boardPicker'), () => showPanel(panel.hidden));
action($('anotherBoard'), () => pick(true));
action($('refreshSelected'), () => call('refresh',{id:board.id}));
action($('fitBoards'), () => window.modeldesk.api('view',{view:'fit'}));
action($('zeroPlacement'), () => fields.forEach(input => input.value = 0));
action($('unlinkBoard'), async () => {
  if (unlinkId !== board.id) {
    unlinkId = board.id;
    $('unlinkBoard').textContent = 'Confirm unlink';
    $('boardNotice').textContent = 'Remove this board from the assembly? Its KiCad files will stay on disk.';
    return;
  }
  await call('unlink',{id:board.id});
  resetUnlink();
});
$('boardPlacement').onsubmit = async event => {
  event.preventDefault();
  resetUnlink();
  const values = fields.map(el => el.valueAsNumber);
  try {
    await call('place',{id:board.id,position:values.slice(0,3),rotation:values.slice(3)});
    await call('view',{view:'3d'});
    await window.modeldesk.api('view',{view:'fit'});
  } catch (e) { $('boardNotice').textContent = e.message; }
};
window.addEventListener('pointerdown',e => {
  if (!panel.hidden && !panel.contains(e.target) && !$('boardPicker').contains(e.target)) showPanel(false);
});
window.addEventListener('keydown',e => {
  if (e.key === 'Escape' && !panel.hidden) { showPanel(false); $('boardPicker').focus(); }
});
function renderBoards({kicadBoards:boards}) {
  const picker = $('boardPicker');
  picker.hidden = !board;
  if (!board) { showPanel(false); placementKey = listKey = null; return; }
  picker.textContent = 'Boards · '+boards.length+' ▾';
  picker.setAttribute('aria-label','Linked boards, '+boards.length+'. Active '+board.name+' '+board.id);
  picker.title = 'Active board · '+board.name+' ('+board.id+')';
  picker.classList.toggle('sync-error',boards.some(b => b.errors.length));
  $('anotherBoard').disabled = $('linkBoard').disabled;
  $('refreshSelected').disabled = $('unlinkBoard').disabled = board.syncing || board.checking;
  $('applyPlacement').disabled = board.syncing;
  const next = JSON.stringify([board.id,board.source,board.position,board.rotation,board.origin]);
  if (placementKey !== next) {
    placementKey = next;
    resetUnlink();
    fields.forEach((input,i) => input.value = [...board.position,...board.rotation][i]);
    $('placementOrigin').textContent = 'Rotate about the KiCad export origin ('+board.origin.join(', ')+' mm), then translate.';
  }
  const rows = boards.map(b => [b.id,b.name,b.source,b.syncing,b.errors.length,b.warnings.length,b.checking,b.id === board.id]);
  const nextList = JSON.stringify(rows);
  if (nextList === listKey) return;
  listKey = nextList;
  $('linkedBoards').replaceChildren(...boards.map(b => {
    const row = text('button','','board-choice');
    row.title = b.source;
    const status = b.syncing ? 'Syncing…' : b.checking ? 'Checking…' : b.errors.length ? 'Sync error' :
      b.warnings.length ? 'Warnings' : 'Synced';
    row.dataset.health = b.errors.length ? 'error' : b.warnings.length ? 'warning' : 'ok';
    row.setAttribute('aria-pressed',String(b.id === board.id));
    row.append(text('strong',b.name), text('small',b.id+' · '+status));
    action(row, () => call('select',{id:b.id}));
    return row;
  }));
}

function position() {
  image.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')';
  $('zoomValue').textContent = Math.round(zoom * 100) + '%';
}
function fit() { zoom = 1; x = y = 0; position(); }
function scale(factor, cx = 0, cy = 0) {
  const next = Math.min(32, Math.max(0.25, zoom * factor));
  x = cx - (cx - x) * next / zoom;
  y = cy - (cy - y) * next / zoom;
  zoom = next;
  position();
}
paper.addEventListener('wheel', e => {
  e.preventDefault();
  const r = paper.getBoundingClientRect();
  scale(Math.exp(-e.deltaY * .002), e.clientX - r.left - r.width/2, e.clientY - r.top - r.height/2);
}, {passive:false});
paper.onpointerdown = e => {
  if (e.target.closest('#paperZoom')) return;
  paper.setPointerCapture(e.pointerId);
  drag = {x:e.clientX - x, y:e.clientY - y};
};
paper.onpointermove = e => {
  if (drag) { x = e.clientX - drag.x; y = e.clientY - drag.y; position(); }
};
paper.onlostpointercapture = () => { drag = null; };
paper.ondblclick = e => { if (!e.target.closest('#paperZoom')) fit(); };
$('zoomIn').onclick = () => scale(1.25);
$('zoomOut').onclick = () => scale(.8);
$('fitPaper').onclick = fit;
window.addEventListener('keydown', e => {
  if (!$('boardDesk').hidden && e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey) fit();
  if (e.key === 'Escape') $('boardReport').hidden = true;
});

function confirmDrawing(status) {
  window.drawingStatus = {...status,boardId:board.id};
  window.modeldesk.api('feedback', window.modeldesk.feedback()).catch(() => {});
}
async function draw(view, index, request) {
  const label = (view === 'layout' ? board.layers : board.sheets)[index];
  let url;
  try {
    const {svg} = await call('drawing/' + view + '/' + index + '?id=' + encodeURIComponent(board.id));
    if (key !== request) return;
    // Keep file content in an image document, never inject project SVG into the UI.
    url = URL.createObjectURL(new Blob([svg], { type:'image/svg+xml' }));
    image.src = url;
    await image.decode();
    if (key !== request) return;
    image.alt = label;
    image.hidden = false;
    $('drawingMessage').hidden = true;
    confirmDrawing({ view, index, label, ready:true, revision:board.revision });
  } catch (error) {
    if (key !== request) return;
    $('drawingMessage').hidden = false;
    $('drawingMessage').textContent = error.message;
    confirmDrawing({ view, index, ready:false, error:error.message });
  } finally { if (url) URL.revokeObjectURL(url); }
}
function renderDrawing() {
  const view = board.view;
  const options = view === 'layout' ? board.layers : board.sheets;
  if (selected >= options.length) selected = 0;
  const next = JSON.stringify([board.source,view,selected,board.revision,options.length]);
  if (key === next) return;
  key = next;
  image.hidden = true;
  window.drawingStatus = null;
  if (view === '3d') return;
  paper.dataset.view = view;
  $('drawingMessage').hidden = false;
  $('drawingMessage').textContent = board.syncing ? 'Preparing drawing…' : 'Drawing unavailable. See Checks.';
  $('drawingKind').textContent = view === 'layout' ? 'Board sides' : 'Schematic sheets';
  $('drawings').replaceChildren(...options.map((label, i) => {
    const item = text('button', '', i === selected ? 'chosen' : '');
    item.append(text('span',view === 'layout' ? (i ? 'B' : 'F') : String(i+1).padStart(2,'0')), text('strong',label));
    item.title = label;
    item.onclick = () => { selected = i; fit(); renderDrawing(); };
    return item;
  }));
  if (options.length) draw(view,selected,key);
}
async function showReport() {
  const checks = board.checks;
  const id = JSON.stringify([board.source, checks?.updatedAt, board.errors, board.warnings, board.checking]);
  if (id === reportId) return;
  reportId = id;
  const issues = $('ruleIssues');
  issues.replaceChildren();
  $('ruleSummary').textContent = board.checking ? 'Running KiCad checks…' : checks
    ? checks.ran.join(' + ').toUpperCase() + ' · ' + checks.errors + ' errors · ' + checks.warnings + ' warnings'
    : 'Run checks on the saved design files.';
  for (const error of board.errors) issues.append(text('p',error,'sync-warning'));
  if (board.warnings.length) {
    const warnings = text('details','');
    warnings.append(text('summary','3D export warnings (' + board.warnings.length + ')'));
    warnings.open = !checks;
    for (const warning of board.warnings) warnings.append(text('p',warning,'sync-warning'));
    issues.append(warnings);
  }
  if (!checks) return;
  const reports = await call('reports?id=' + encodeURIComponent(board.id));
  if (id !== reportId) return;
  for (const [type, items] of Object.entries(reports)) {
    issues.append(text('h3',type.toUpperCase() + ' · ' + items.length));
    for (const issue of items) {
      const row = text('div','','issue ' + issue.severity);
      row.append(text('b',issue.severity),text('p',issue.description));
      for (const item of issue.items || []) row.append(text('small',item.description));
      issues.append(row);
    }
  }
}
function render(state) {
  board = state.kicad;
  const drawing = !!board && board.view !== '3d';
  $('linkBoard').disabled = !state.folder || state.kicadBoards.some(b => b.syncing || b.checking);
  renderBoards(state);
  $('boardDesk').hidden = !drawing;
  document.body.classList.toggle('drawing-mode',drawing);
  document.querySelector('main').inert = drawing || document.body.classList.contains('welcome');
  $('boardModes').hidden = $('boardHealth').hidden = !board;
  if (!board) {
    image.removeAttribute('src');
    $('boardReport').hidden = true;
    previous = key = reportId = null;
    window.drawingStatus = null;
    return;
  }
  const viewKey = board.source + ':' + board.view;
  if (viewKey !== previous) { selected = 0; fit(); previous = viewKey; }
  for (const mode of document.querySelectorAll('[data-mode]')) {
    const type = mode.dataset.mode;
    mode.setAttribute('aria-pressed', String(type === board.view));
    mode.disabled = type === 'schematic' && !board.schematic || type === 'layout' && !board.board;
  }
  $('boardType').textContent = 'KICAD ' + (board.version || '');
  $('boardTitle').textContent = state.kicadBoards.length > 1 ? board.name+' · '+board.id : board.name;
  $('checkHeading').textContent = state.kicadBoards.length > 1 ? board.name + ' · ' + board.id : 'Design checks';
  $('boardFile').textContent = (board.view === 'layout' ? board.board : board.schematic)?.split('/').pop() || '';
  $('boardRefresh').disabled = $('runChecks').disabled = board.syncing || board.checking;
  $('runChecks').textContent = board.checking ? 'Checking…' : 'Run ' + [board.schematic && 'ERC',board.board && 'DRC'].filter(Boolean).join(' and ');
  const count = board.checks?.total ?? (board.errors.length + board.warnings.length);
  $('boardHealth').textContent = count ? 'Checks · ' + count : 'Checks';
  $('boardHealth').classList.toggle('attention',count > 0);
  const message = board.syncing ? 'Syncing KiCad…' : board.errors.length ? 'Sync failed · See Checks' :
    board.warnings.length ? 'Model warnings · See Checks' : 'Synced locally';
  $('syncState').textContent = message;
  $('liveStatus').dataset.state = board.syncing ? 'busy' : board.errors.length ? 'error' : 'ready';
  $('liveStatus').lastElementChild.textContent = message;
  if (drawing) $('status').textContent = board.errors[0] || (board.syncing ? 'Generating views…' : 'Drag to pan · Scroll to zoom · F to fit');
  renderDrawing();
  if (drawing && !board.syncing && !image.src && board.errors.length) $('drawingMessage').textContent = 'Drawing unavailable. See Checks.';
  showReport().catch(error => { $('ruleSummary').textContent = error.message; });
}
window.addEventListener('modeldesk:state',event => render(event.detail));
if (window.modeldesk?.state) render(window.modeldesk.state);
