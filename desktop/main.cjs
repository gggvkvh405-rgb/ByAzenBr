/**
 * ByAzen · десктопная оболочка (НЕОБЯЗАТЕЛЬНЫЙ режим)
 * ---------------------------------------------------------------------
 * Веб-интерфейс — основной продукт: `npm start` и открыть в любом браузере.
 * Этот файл поднимает то же приложение в отдельном окне Electron со
 * своими кнопками «свернуть / развернуть / закрыть».
 *
 *   npm i -D electron        # ~100 МБ, скачивается с github.com
 *   npm run desktop
 *
 * В песочнице Arena этот режим не проверялся (нет дисплея) — веб-режим работает всегда.
 */
const { app, BrowserWindow, Menu, shell, session, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT || 3000);
const URL = `http://127.0.0.1:${PORT}`;
let server = null;
let win = null;

function startServer() {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', BYAZEN_QUIET: '1' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  server.on('exit', (code) => {
    if (!app.isQuitting) {
      console.error(`ByAzen: сервер завершился (code ${code}). Перезапустите приложение.`);
      app.quit();
    }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#05070a',
    title: 'ByAzen',
    icon: path.join(__dirname, '..', 'public', 'assets', 'icons', 'icon-256.png'),
    autoHideMenuBar: true,
    frame: process.platform === 'linux',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIsolation: true,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: 'ByAzen', submenu: [{ role: 'quit', label: 'Выход' }] },
      {
        label: 'Вкладки',
        submenu: [
          { label: 'Новая вкладка', accelerator: 'CmdOrCtrl+T', click: () => win.webContents.send('byazen:newtab') },
          { label: 'Закрыть вкладку', accelerator: 'CmdOrCtrl+W', click: () => win.webContents.send('byazen:closetab') },
          { label: 'Назад', accelerator: 'Alt+Left', click: () => win.webContents.send('byazen:back') },
          { label: 'Вперёд', accelerator: 'Alt+Right', click: () => win.webContents.send('byazen:forward') },
        ],
      },
      {
        label: 'Вид',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
        ],
      },
    ]),
  );

  win.loadURL(URL);
  win.on('closed', () => {
    win = null;
  });

  // внешние ссылки (кнопка «напрямую») — в системный браузер
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(URL)) shell.openExternal(url);
    return { action: 'allow' };
  });
}

app.whenReady().then(() => {
  startServer();
  createWindow();

  ipcMain.on('byazen:minimize', () => win?.minimize());
  ipcMain.on('byazen:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
  ipcMain.on('byazen:close', () => app.quit());

  // картинки и медиа из прокси должны сохраняться нормально
  session.defaultSession.on('will-download', (event, item) => {
    if (!item.getSavePath()) item.setSavePath(path.join(app.getPath('downloads'), item.getFilename()));
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.isQuitting = true;
  server?.kill('SIGTERM');
  app.quit();
});
