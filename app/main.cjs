const { app, BrowserWindow, WebContentsView, ipcMain, dialog, Menu, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { startServer } = require('./server.cjs');
const { activateRuntime } = require('./runtime.cjs');

const tabs = new Map();
const barHeight = 44;
let host, active, serial = 0, quitting = false;
const prefs = preload => ({
  preload: path.join(__dirname, preload), contextIsolation: true, nodeIntegration: false, sandbox: true,
});
function describe(tab) {
  const state = tab.backend.getState();
  const project = state.folder || state.sources.length || state.projectFile;
  return {
    id: tab.id, label: tab.label, title: project ? state.name : tab.label || 'New tab',
    kind: state.kicad ? 'kicad' : 'cad', folder: state.folder, active: tab === active, dirty: state.dirty, busy: !!(state.busy.length || state.kicadBoards.some(b => b.syncing || b.checking)),
  };
}
function getTab(id) {
  const tab = tabs.get(id);
  if (!tab) throw Error('Tab is no longer open');
  return tab;
}
function renderTabs() {
  if (!host || host.isDestroyed() || !active) return;
  host.setTitle(describe(active).title + ' — ModelDesk');
  host.webContents.send('tabs', [...tabs.values()].map(describe));
}
function layout() {
  const [width, height] = host.getContentSize();
  for (const tab of tabs.values()) tab.view.setBounds({ x: 0, y: barHeight, width, height: Math.max(1, height - barHeight) });
}
function selectTab(id) {
  const next = getTab(id);
  if (active && active !== next) active.view.setVisible(false);
  active = next;
  activateRuntime(id);
  next.view.setVisible(true);
  next.view.webContents.focus();
  renderTabs();
  return describe(next);
}
function stepTab(direction) {
  const ids = [...tabs.keys()];
  if (ids.length) selectTab(ids[(ids.indexOf(active?.id) + direction + ids.length) % ids.length]);
}
function dispose(tab) {
  tabs.delete(tab.id);
  if (active === tab) active = null;
  if (host && !host.isDestroyed()) host.contentView.removeChildView(tab.view);
  tab.backend.close();
  if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
}
async function closeTab(id) {
  const tab = getTab(id);
  const index = [...tabs.keys()].indexOf(id);
  // Leave a blank workspace when the last project is closed.
  if (tabs.size === 1) await createTab();
  if (!tabs.has(id)) return;
  dispose(tab);
  if (!active && tabs.size) selectTab([...tabs.keys()][Math.min(index, tabs.size - 1)]);
  else renderTabs();
}
function report(error) {
  if (host && !host.isDestroyed()) dialog.showErrorBox('ModelDesk', error.message);
}
async function createTab({ label, background = false } = {}) {
  if (label !== undefined && (typeof label !== 'string' || label.length > 80)) throw Error('Tab name must be at most 80 characters');
  const parent = host;
  const id = 'tab-' + (++serial);
  const tab = { id, label: label?.trim() || '', projectKey: null };
  tab.backend = await startServer({ tabId: id, tabManager: {
    list: () => [...tabs.values()].map(describe),
    create: createTab,
    focus: selectTab,
    close: target => {
      getTab(target);
      // Let the caller receive its response before closing its own server.
      setImmediate(() => { if (tabs.has(target)) closeTab(target).catch(report); });
      return { closing: target };
    },
    claim: key => {
      const owner = key && [...tabs.values()].find(t => t !== tab && t.projectKey === key);
      if (owner) throw Error('This project is already open in ' + owner.id + '.');
      tab.projectKey = key;
    },
    update: renderTabs,
  }});
  if (parent !== host || parent.isDestroyed()) { tab.backend.close(); throw Error('Viewer closed'); }
  const view = tab.view = new WebContentsView({
    webPreferences: { ...prefs('preload.cjs'), backgroundThrottling: false },
  });
  view.setBackgroundColor('#121418');
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', e => e.preventDefault());
  try {
    parent.contentView.addChildView(view);
    tabs.set(id, tab);
    layout();
    if (!background || !active) selectTab(id);
    else { view.setVisible(false); renderTabs(); }
    await view.webContents.loadURL(tab.backend.url + '/#' + tab.backend.token);
    if (active === tab) view.webContents.focus();
    return describe(tab);
  } catch (error) {
    if (!tabs.has(id)) return;
    dispose(tab);
    if (!active && tabs.size) selectTab(tabs.keys().next().value);
    throw error;
  }
}
async function choose(event, kind) {
  const tab = [...tabs.values()].find(t => t.view.webContents === event.sender);
  if (!tab || tab !== active || new URL(event.senderFrame.url).origin !== tab.backend.url) throw Error('Inactive or untrusted tab');
  if (kind === 'save') {
    const result = await dialog.showSaveDialog(host, { defaultPath: 'project.modeldesk.json', filters: [{ name: 'ModelDesk project', extensions: ['json'] }] });
    return result.canceled ? null : result.filePath;
  }
  const { canceled, filePaths } = await dialog.showOpenDialog(host, {
    properties: kind === 'folder' ? ['openDirectory'] : ['openFile', ...(kind === 'model' ? ['multiSelections'] : [])],
    filters: kind === 'folder' ? [] : [{ name: kind, extensions: kind === 'model' ? ['step','stp','stl'] : kind === 'gcode' ? ['gcode'] : ['kicad','link'].includes(kind) ? ['kicad_pcb','kicad_sch','kicad_pro'] : ['json'] }],
  });
  if (canceled || !tabs.has(tab.id)) return null;
  if (kind === 'folder' || kind === 'project' || kind === 'kicad') {
    const file = filePaths[0];
    const key = fs.realpathSync(kind === 'kicad' ? path.dirname(file) : kind === 'project' && path.basename(path.dirname(file)) === '_modeldesk' ? path.dirname(path.dirname(file)) : file);
    const owner = [...tabs.values()].find(t => t.projectKey === key || t.backend.getState().projectFile === file);
    if (owner) { selectTab(owner.id); return null; }
    const state = tab.backend.getState();
    if (state.projectFile || state.sources.length || state.busy.length) {
      const next = getTab((await createTab()).id);
      try {
        const response = await fetch(next.backend.url + '/api/' + (kind === 'kicad' ? 'kicad/open' : kind), {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + next.backend.token },
          body: JSON.stringify({ path: file }),
        });
        if (!response.ok) throw Error((await response.json()).error);
        await response.body.cancel();
      } catch (error) {
        if (tabs.has(next.id)) await closeTab(next.id);
        report(error);
      }
      return null;
    }
  }
  return filePaths;
}
async function openHost() {
  if (host && !host.isDestroyed()) {
    if (host.isMinimized()) host.restore();
    host.show(); host.focus(); return;
  }
  host = new BrowserWindow({
    width: 1440, height: 940, minWidth: 980, minHeight: 650, title: 'ModelDesk', show: false,
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 },
    backgroundColor: '#121418', webPreferences: prefs('tab-preload.cjs'),
  });
  const win = host;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('did-finish-load', renderTabs);
  win.on('resize', layout);
  win.on('closed', () => {
    for (const tab of tabs.values()) dispose(tab);
    host = null;
  });
  await win.loadFile(path.join(__dirname, 'tabs.html'));
  await createTab();
  if (!win.isDestroyed()) win.show();
}
function installMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'ModelDesk', submenu: [{ role: 'about' }, { role: 'quit' }] },
    { label: 'File', submenu: [
      { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => (host ? createTab() : openHost()).catch(report) },
      { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => active && closeTab(active.id).catch(report) },
    ] },
    { label: 'Edit', submenu: [{role:'undo'},{role:'redo'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}] },
    { label: 'View', submenu: [
      { label: 'Reload Tab', accelerator: 'CmdOrCtrl+R', click: () => active?.view.webContents.reload() },
      { label: 'Developer Tools', accelerator: 'Alt+CmdOrCtrl+I', click: () => active?.view.webContents.toggleDevTools() },
      { role: 'togglefullscreen' },
    ] },
    { label: 'Window', submenu: [
      { role: 'minimize' }, { role: 'zoom' }, { type: 'separator' },
      { label: 'Next Tab', accelerator: 'Ctrl+Tab', click: () => stepTab(1) },
      { label: 'Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: () => stepTab(-1) },
    ] },
  ]));
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => app.whenReady().then(openHost).catch(report));
  app.on('activate', () => { if (!quitting && app.isReady()) openHost().catch(report); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(async () => {
    const cameraAllowed = (origin, permission, details) =>
      [...tabs.values()].some(t => t.backend.url === origin) && permission === 'media' && !(details.mediaTypes || []).includes('audio');
    session.defaultSession.setPermissionCheckHandler((wc,permission,origin,details) => cameraAllowed(origin,permission,details));
    session.defaultSession.setPermissionRequestHandler((wc,permission,callback,details) => callback(cameraAllowed(new URL(wc.getURL()).origin,permission,details)));
    ipcMain.handle('choose', choose);
    ipcMain.handle('tab-action', (event, action, id) => {
      if (event.sender !== host?.webContents || event.senderFrame !== host.webContents.mainFrame) throw Error('Untrusted tab action');
      if (action === 'new') return createTab();
      if (action === 'focus') return selectTab(id);
      if (action === 'close') return closeTab(id);
      throw Error('Unknown tab action');
    });
    installMenu();
    await openHost();
  }).catch(report);
}
