const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('byazen', {
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onStateChange: (cb) => ipcRenderer.on('window:state', (_e, state) => cb(state)),
  },
  store: {
    getAll: () => ipcRenderer.invoke('store:getAll'),
    save: (key, value) => ipcRenderer.invoke('store:save', key, value),
  },
  shield: {
    setEnabled: (enabled) => ipcRenderer.send('shield:set', enabled),
    onBlocked: (cb) => ipcRenderer.on('shield:blocked', (_e, count) => cb(count)),
  },
  downloads: {
    onUpdate: (cb) => ipcRenderer.on('download:update', (_e, item) => cb(item)),
    open: (filePath) => ipcRenderer.send('download:open', filePath),
    showInFolder: (filePath) => ipcRenderer.send('download:show', filePath),
  },
  app: {
    getVersion: () => ipcRenderer.invoke('app:version'),
    openExternal: (url) => ipcRenderer.send('app:openExternal', url),
  },
});
