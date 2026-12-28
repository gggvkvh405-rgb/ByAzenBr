'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/** Subscribe helper that returns an unsubscribe function. */
function subscribe(channel, callback) {
  const handler = (_event, ...args) => {
    try {
      callback(...args);
    } catch (error) {
      console.error(`ByAzen: listener for ${channel} failed`, error);
    }
  };
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('byazen', {
  isElectron: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },

  window: {
    minimize: () => ipcRenderer.invoke('win:action', 'minimize'),
    maximize: () => ipcRenderer.invoke('win:action', 'maximize'),
    close: () => ipcRenderer.invoke('win:action', 'close'),
    newWindow: () => ipcRenderer.invoke('win:new'),
    isMaximized: () => ipcRenderer.invoke('win:action', 'isMaximized'),
    onStateChange: (callback) => subscribe('win:state', callback),
  },

  state: {
    read: () => ipcRenderer.invoke('state:read'),
    write: (state) => ipcRenderer.invoke('state:write', state),
    onChanged: (callback) => subscribe('state:changed', callback),
  },

  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:external', url),
  },

  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    open: (id) => ipcRenderer.invoke('downloads:open', id),
    reveal: (id) => ipcRenderer.invoke('downloads:reveal', id),
    remove: (id) => ipcRenderer.invoke('downloads:remove', id),
    clear: () => ipcRenderer.invoke('downloads:clear'),
    onChanged: (callback) => subscribe('downloads:changed', callback),
  },

  tabs: {
    onOpenUrl: (callback) => subscribe('tabs:open-url', callback),
    onSearch: (callback) => subscribe('tabs:search', callback),
    onShortcut: (callback) => subscribe('shortcuts:action', callback),
  },

  search: {
    web: (query) => ipcRenderer.invoke('search:web', query),
    images: (query) => ipcRenderer.invoke('search:images', query),
  },

  app: {
    info: () => ipcRenderer.invoke('app:info'),
    quit: () => ipcRenderer.invoke('app:quit'),
    clearData: () => ipcRenderer.invoke('app:clear-data'),
  },
});
