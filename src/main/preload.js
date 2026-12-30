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
  isGuest: process.argv.includes('--byazen-guest'),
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
    guest: () => ipcRenderer.invoke('window:guest'),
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

  // Local AI: the model server is reached from the main process, so pages with a
  // strict CSP cannot block it and no CORS headers are needed.
  ai: {
    detect: (payload) => ipcRenderer.invoke('ai:detect', payload),
    models: (payload) => ipcRenderer.invoke('ai:models', payload),
    chat: (payload) => ipcRenderer.invoke('ai:chat', payload),
    transcribe: (payload) => ipcRenderer.invoke('ai:transcribe', payload),
    endpoints: () => ipcRenderer.invoke('ai:endpoints'),
  },

  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    open: (id) => ipcRenderer.invoke('downloads:open', id),
    reveal: (id) => ipcRenderer.invoke('downloads:reveal', id),
    remove: (id) => ipcRenderer.invoke('downloads:remove', id),
    clear: () => ipcRenderer.invoke('downloads:clear'),
    download: (url) => ipcRenderer.invoke('downloads:download', url),
    pause: (id) => ipcRenderer.invoke('downloads:pause', id),
    resume: (id) => ipcRenderer.invoke('downloads:resume', id),
    cancel: (id) => ipcRenderer.invoke('downloads:cancel', id),
    deleteFile: (id) => ipcRenderer.invoke('downloads:delete-file', id),
    onChanged: (callback) => subscribe('downloads:changed', callback),
  },

  ui: {
    onToast: (callback) => subscribe('ui:toast', callback),
  },

  // One host's refused/blocked requests — the evidence behind a site's own error page.
  net: {
    failures: (payload) => ipcRenderer.invoke('net:failures', payload),
  },

  page: {
    // Returns { blank, dominant, suspicious } — whether the guest composited anything at all.
    paintCheck: (contentsId) => ipcRenderer.invoke('page:paint-check', contentsId),
    // Tells the main process a page drew nothing, so it can offer a safer renderer.
    reportBlank: (url) => ipcRenderer.invoke('page:report-blank', url),
    // The UI's own frame rate and visibility — a 1 fps window is a diagnosis.
    reportUiHealth: (payload) => ipcRenderer.invoke('page:report-ui-health', payload),
  },

  render: {
    // Fired when the GPU process died: every guest lost its surface, so the UI
    // repairs the visible tab instead of leaving a black rectangle on screen.
    onRecover: (callback) => subscribe('render:recover', callback),
  },

  tabs: {
    onOpenUrl: (callback) => subscribe('tabs:open-url', callback),
    onSearch: (callback) => subscribe('tabs:search', callback),
    onShortcut: (callback) => subscribe('shortcuts:action', callback),
  },

  search: {
    web: (query) => ipcRenderer.invoke('search:web', query),
    images: (query) => ipcRenderer.invoke('search:images', query),
    suggest: (query) => ipcRenderer.invoke('search:suggest', query),
  },

  clipboard: {
    copyImage: (url) => ipcRenderer.invoke('clipboard:image', url),
  },

  links: {
    check: (urls) => ipcRenderer.invoke('links:check', urls),
  },

  permissions: {
    list: () => ipcRenderer.invoke('permissions:list'),
    clear: (origin) => ipcRenderer.invoke('permissions:clear', origin),
  },

  scripts: {
    openFolder: () => ipcRenderer.invoke('scripts:open-folder'),
  },

  extensions: {
    list: () => ipcRenderer.invoke('extensions:list'),
    load: () => ipcRenderer.invoke('extensions:load-dialog'),
    remove: (id) => ipcRenderer.invoke('extensions:remove', id),
    importFromChrome: () => ipcRenderer.invoke('extensions:import-from-chrome'),
    reload: (id) => ipcRenderer.invoke('extensions:reload', id),
    setEnabled: (id, enabled) => ipcRenderer.invoke('extensions:set-enabled', id, enabled),
    disableAll: () => ipcRenderer.invoke('extensions:disable-all'),
    onChanged: (callback) => subscribe('extensions:changed', callback),
  },

  app: {
    info: () => ipcRenderer.invoke('app:info'),
    quit: () => ipcRenderer.invoke('app:quit'),
    clearData: () => ipcRenderer.invoke('app:clear-data'),
    metrics: () => ipcRenderer.invoke('app:metrics'),
    killProcess: (pid) => ipcRenderer.invoke('app:kill-process', pid),
    storage: () => ipcRenderer.invoke('app:storage'),
    relaunch: (options) => ipcRenderer.invoke('app:relaunch', options),
    renderInfo: () => ipcRenderer.invoke('app:render-info'),
    diagnostics: () => ipcRenderer.invoke('app:diagnostics'),
    copyDiagnostics: () => ipcRenderer.invoke('app:copy-diagnostics'),
    diagnosticsFile: () => ipcRenderer.invoke('app:diagnostics-file'),
  },
});
