const { contextBridge, ipcRenderer } = require('electron');

/**
 * Мост «оболочка окна ↔ веб-интерфейс». В браузере (не Electron)
 * window.byazenDesktop просто отсутствует, и кнопки работают через
 * CSS/Fullscreen API — см. public/js/app.js.
 */
contextBridge.exposeInMainWorld('byazenDesktop', {
  minimize: () => ipcRenderer.send('byazen:minimize'),
  maximize: () => ipcRenderer.send('byazen:maximize'),
  close: () => ipcRenderer.send('byazen:close'),
  platform: process.platform,
  on: (channel, handler) => ipcRenderer.on(`byazen:${channel}`, (_e) => handler()),
});
