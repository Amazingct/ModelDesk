// Workspace presentation stays separate from model state and the agent API.
const $ = id => document.getElementById(id);
const api = (route, body) => window.modeldesk.api(route, body);
const report = error => { $('status').textContent = error.message; };
const click = (id, fn) => $(id).addEventListener('click', () => Promise.resolve().then(fn).catch(report));
let focusRestore = null;

function syncPanels() {
  const assembly = !document.body.classList.contains('assemblyCollapsed');
  const inspector = !document.body.classList.contains('inspectorCollapsed');
  for (const [id, shown] of [['toggleAssembly', assembly], ['toggleInspector', inspector]]) {
    $(id).setAttribute('aria-pressed', String(shown));
    $(id).classList.toggle('active', shown);
  }
  const focused = !assembly && !inspector;
  $('focusMode').setAttribute('aria-pressed', String(focused));
  $('focusMode').classList.toggle('active', focused);
}
function showInspector() {
  document.body.classList.remove('inspectorCollapsed');
  syncPanels();
}
function tabs(kind, name) {
  for (const button of document.querySelectorAll(`[data-${kind}-tab]`)) {
    const active = button.dataset[`${kind}Tab`] === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  }
  for (const panel of document.querySelectorAll(`[data-${kind}-panel]`)) panel.hidden = panel.dataset[`${kind}Panel`] !== name;
}
for (const kind of ['browser', 'inspector']) {
  const buttons = [...document.querySelectorAll(`[data-${kind}-tab]`)];
  for (const button of buttons) {
    button.addEventListener('click', () => tabs(kind, button.dataset[`${kind}Tab`]));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let index = buttons.indexOf(button);
      index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[index].click(); buttons[index].focus();
    });
  }
}
click('addModels', () => $('open').click());
click('emptyFolder', () => $('folder').click());
click('toggleAssembly', () => { document.body.classList.toggle('assemblyCollapsed'); syncPanels(); });
click('toggleInspector', () => {
  document.body.classList.toggle('inspectorCollapsed'); syncPanels();
});
click('focusMode', () => {
  const alreadyFocused = document.body.classList.contains('assemblyCollapsed') && document.body.classList.contains('inspectorCollapsed');
  if (alreadyFocused) {
    document.body.classList.toggle('assemblyCollapsed', focusRestore?.assembly ?? false);
    document.body.classList.toggle('inspectorCollapsed', focusRestore?.inspector ?? false);
    focusRestore = null;
  } else {
    focusRestore = { assembly: document.body.classList.contains('assemblyCollapsed'), inspector: document.body.classList.contains('inspectorCollapsed') };
    document.body.classList.add('assemblyCollapsed', 'inspectorCollapsed');
  }
  syncPanels();
});
$('measure').addEventListener('click', () => { showInspector(); tabs('inspector', 'measure'); });
click('startMeasure', () => api('controls', { measurementMode: !window.modeldesk.state.controls.measurementMode, measurement: null }));
click('clearMeasure', () => api('controls', { measurementMode: false, measurement: null }));
click('exportSelected', async () => {
  const result = await api('print-part', { id: window.modeldesk.state.selection });
  $('status').textContent = `Opened ${result.part} in Creality Print for slicing`;
});
click('shortcutsToggle', () => $('shortcutsDialog').showModal());
for (const menu of document.querySelectorAll('.project-menu, .view-menu, .display-menu')) {
  menu.addEventListener('click', event => { if (event.target.closest('button')) menu.open = false; });
  window.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) menu.open = false; });
  menu.addEventListener('toggle', () => { if (menu.open) for (const other of document.querySelectorAll('.project-menu, .view-menu, .display-menu')) if (other !== menu) other.open = false; });
}
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    for (const menu of document.querySelectorAll('.project-menu[open], .view-menu[open], .display-menu[open]')) { menu.open = false; menu.querySelector('summary').focus(); }
  }
  if (document.body.classList.contains('drawing-mode')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.target.isContentEditable || document.querySelector('dialog[open]') || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '/') { event.preventDefault(); document.body.classList.remove('assemblyCollapsed'); tabs('browser', 'parts'); syncPanels(); $('search').focus(); }
  if (event.key === 'F' && event.shiftKey) { event.preventDefault(); $('focusMode').click(); }
  if (event.key === '?') { event.preventDefault(); $('shortcutsToggle').click(); }
});
$('displayExplode').addEventListener('input', () => { $('explode').value = $('displayExplode').value; $('explode').dispatchEvent(new Event('input')); });
$('explode').addEventListener('input', () => { $('explodeValue').value = $('explode').value; });
window.addEventListener('modeldesk:state', event => {
  const state = event.detail;
  const parts = state.parts.filter(part => !part.removed);
  $('visibleCount').textContent = parts.length ? `${parts.filter(part => part.visible).length} / ${parts.length} visible` : '';
  $('projectSummary').textContent = state.sources.length ? `${state.sources.length} source ${state.sources.length === 1 ? 'file' : 'files'} · live updates` : 'Your models, in one place';
  $('liveStatus').dataset.state = state.lastError ? 'error' : state.busy.length ? 'busy' : 'ready';
  $('liveStatus').lastElementChild.textContent = state.lastError ? 'Needs attention' : state.busy.length ? 'Importing' : state.sources.length ? 'Live sync' : 'Ready';
  $('selectionKind').textContent = state.selectionIds?.length > 1 ? 'MULTIPLE PARTS' : state.selection ? 'SELECTED PART' : 'ASSEMBLY';
  $('explodeValue').value = state.controls.explode; $('displayExplode').value = state.controls.explode;
  $('startMeasure').textContent = state.controls.measurementMode ? 'Stop measuring' : 'Start measuring';
  $('sectionTab').classList.toggle('has-indicator', state.controls.section.enabled);
  $('viewCaption').textContent = ({ iso: 'ISOMETRIC', fit: 'FITTED VIEW' })[state.controls.view] || state.controls.view.toUpperCase();
  for (const button of document.querySelectorAll('[data-view]')) {
    const active = button.dataset.view === state.controls.view;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  }
});
syncPanels();
