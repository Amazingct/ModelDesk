const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tabBar', {
  onChange: handler => ipcRenderer.on('tabs', (_, tabs) => handler(tabs)),
  action: (action, id) => ipcRenderer.invoke('tab-action', action, id),
});
