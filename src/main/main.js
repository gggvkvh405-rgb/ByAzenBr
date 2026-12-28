'use strict';

const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
  net,
} = require('electron');
const Store = require('./store');
const { webSearch, webImages } = require('./search');

const APP_ID = 'app.byazen.browser';
const RENDERER = path.join(__dirname, '..', 'renderer', 'index.html');
const PRELOAD = path.join(__dirname, 'preload.js');
const ICON = path.join(__dirname, '..', '..', 'assets', 'icon.png');
const isDev = process.argv.includes('--dev');
const isMac = process.platform === 'darwin';

app.setName('ByAzen');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

let store = null;
const downloads = new Map();
const windows = new Set();

/* --------------------------------------------------------------- downloads */

function downloadRecords() {
  return [...downloads.values()].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0)).slice(0, 300);
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

let downloadBroadcastTimer = null;
function emitDownloads(immediate = false) {
  const send = () => {
    downloadBroadcastTimer = null;
    broadcast('downloads:changed', downloadRecords());
    store.setDownloads(downloadRecords());
  };
  if (immediate) {
    if (downloadBroadcastTimer) clearTimeout(downloadBroadcastTimer);
    send();
    return;
  }
  if (downloadBroadcastTimer) return;
  downloadBroadcastTimer = setTimeout(send, 350);
}

function uniquePath(directory, filename) {
  // Safe file name: no path separators / Windows-illegal chars, no reserved names.
  let safe = String(filename || 'download')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .replace(/\.+$/, '');
  if (!safe) safe = 'download';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(safe)) safe = `_${safe}`;
  const extension = path.extname(safe);
  const base = path.basename(safe, extension);
  // Sequential numbering for duplicates: name.ext, name (1).ext, name (2).ext, ...
  let candidate = path.join(directory, safe);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${base} (${counter})${extension}`);
    counter += 1;
  }
  return candidate;
}

/** Download an image in memory and put it on the clipboard as pixels. */
async function copyImageToClipboard(url) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const response = await net.fetch(parsed.toString(), {
      headers: { 'User-Agent': session.defaultSession.getUserAgent() },
    });
    if (!response.ok) return false;
    const buffer = Buffer.from(await response.arrayBuffer());
    const image = nativeImage.createFromBuffer(buffer);
    if (!image || image.isEmpty()) return false;
    clipboard.writeImage(image);
    return true;
  } catch {
    return false;
  }
}

function setupDownloads(targetSession) {
  targetSession.on('will-download', (event, item) => {
    const id = `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let savePath = '';
    try {
      savePath = uniquePath(app.getPath('downloads'), item.getFilename());
      item.setSavePath(savePath);
    } catch {
      savePath = item.getSavePath();
    }

    const record = {
      id,
      filename: item.getFilename(),
      url: item.getURL(),
      savePath,
      state: 'progressing',
      received: 0,
      total: item.getTotalBytes(),
      startedAt: Date.now(),
    };
    downloads.set(id, record);
    emitDownloads(true);

    item.on('updated', (_event, state) => {
      if (state === 'interrupted') record.state = 'interrupted';
      else if (state === 'progressing') record.state = item.isPaused() ? 'paused' : 'progressing';
      record.received = item.getReceivedBytes();
      record.total = item.getTotalBytes() || record.total;
      emitDownloads();
    });

    item.once('done', (_event, state) => {
      record.state = state;
      record.received = item.getReceivedBytes();
      record.total = item.getTotalBytes() || record.total;
      record.savePath = item.getSavePath() || savePath;
      record.finishedAt = Date.now();
      emitDownloads(true);
    });
  });
}

/* ----------------------------------------------------------------- session */

function setupSession() {
  const defaultSession = session.defaultSession;

  // Present as a normal Chromium browser: some sites refuse the Electron token.
  const agent = defaultSession
    .getUserAgent()
    .replace(/\sElectron\/[\d.]+/i, '')
    .replace(/\sByAzen\/[\d.]+/i, '');
  defaultSession.setUserAgent(agent);

  defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = new Set([
      'fullscreen',
      'notifications',
      'clipboard-read',
      'clipboard-sanitized-write',
      'pointerLock',
      'media',
      'display-capture',
    ]);
    callback(allowed.has(permission));
  });

  try {
    defaultSession.setSpellCheckerLanguages(['en-US']);
  } catch {
    /* not critical */
  }

  setupDownloads(defaultSession);
}

/* ------------------------------------------------------------------ window */

function sendToWindow(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** First http(s) argument, so `byazen https://site` opens that site. */
function urlFromArgs(argv) {
  return (argv || []).find((argument) => /^https?:\/\/[^\s]+$/i.test(argument));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 940,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: '#08080a',
    title: 'ByAzen',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      spellcheck: true,
      // Throttle timers/rendering of hidden and background tabs so an idle
      // ByAzen window costs ~0 CPU instead of repainting every tab.
      backgroundThrottling: true,
    },
  });

  windows.add(win);
  win.on('closed', () => windows.delete(win));

  win.once('ready-to-show', () => {
    win.show();
    if (isDev) win.webContents.openDevTools({ mode: 'detach' });
  });

  win.on('maximize', () => sendToWindow(win, 'win:state', { maximized: true }));
  win.on('unmaximize', () => sendToWindow(win, 'win:state', { maximized: false }));
  win.on('enter-full-screen', () => sendToWindow(win, 'win:state', { maximized: true }));
  win.on('leave-full-screen', () => sendToWindow(win, 'win:state', { maximized: false }));

  win.webContents.on('will-attach-webview', (_event, webPreferences) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
  });

  win.loadFile(RENDERER);
  return win;
}

/* ---------------------------------------------------------------- shortcuts */

const SHORTCUTS = [
  { key: 't', mod: true, action: 'tab:new' },
  { key: 't', mod: true, shift: true, action: 'tab:reopen' },
  { key: 'n', mod: true, action: 'window:new' },
  { key: 'w', mod: true, action: 'tab:close' },
  { key: 'l', mod: true, action: 'focus:address' },
  { key: 'r', mod: true, action: 'nav:reload' },
  { key: 'd', mod: true, action: 'bookmark:add' },
  { key: 'h', mod: true, action: 'page:history' },
  { key: 'j', mod: true, action: 'page:downloads' },
  { key: ',', mod: true, action: 'page:settings' },
  { key: 'Tab', ctrl: true, action: 'tab:next' },
  { key: 'Tab', ctrl: true, shift: true, action: 'tab:prev' },
  { key: 'ArrowLeft', alt: true, action: 'nav:back' },
  { key: 'ArrowRight', alt: true, action: 'nav:forward' },
  { key: 'F5', action: 'nav:reload' },
  { key: 'b', mod: true, shift: true, action: 'bookmarks-bar:toggle' },
  ...Array.from({ length: 9 }, (_unused, index) => ({
    key: String(index + 1),
    mod: true,
    action: `tab:index:${index}`,
  })),
];

function matchShortcut(input) {
  const lowered = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  const commandKey = isMac ? input.meta : input.control;
  return SHORTCUTS.find((shortcut) => {
    if (String(shortcut.key).toLowerCase() !== String(lowered).toLowerCase()) return false;
    if (Boolean(shortcut.shift) !== Boolean(input.shift)) return false;
    if (Boolean(shortcut.alt) !== Boolean(input.alt)) return false;

    const wantsMod = Boolean(shortcut.mod);
    const wantsCtrl = Boolean(shortcut.ctrl);
    if (wantsMod && !commandKey) return false;
    if (wantsCtrl && !input.control) return false;
    if (!wantsMod && !wantsCtrl && (input.control || input.meta)) return false;
    return true;
  });
}

function attachContentHooks(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) || /^byazen:\/\//i.test(url)) {
      const host = contents.hostWebContents;
      const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
      if (owner) sendToWindow(owner, 'tabs:open-url', url);
    }
    return { action: 'deny' };
  });

  // Only pages inside webviews need the main process to translate shortcuts;
  // the ByAzen UI handles its own keyboard events in the renderer.
  if (contents.getType() !== 'webview') return;

  contents.on('context-menu', (_event, params) => {
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
    const navigation = contents.navigationHistory;
    const template = [];

    if (params.linkURL) {
      template.push(
        { label: tr('openLink'), click: () => owner && sendToWindow(owner, 'tabs:open-url', params.linkURL) },
        { label: tr('copyLink'), click: () => clipboard.writeText(params.linkURL) },
        { label: tr('downloadLink'), click: () => contents.downloadURL(params.linkURL) },
        { type: 'separator' },
      );
    }
    if (params.mediaType === 'image' && params.srcURL) {
      template.push(
        { label: tr('openImage'), click: () => owner && sendToWindow(owner, 'tabs:open-url', params.srcURL) },
        { label: tr('copyImage'), click: () => { copyImageToClipboard(params.srcURL); } },
        { label: tr('downloadImage'), click: () => contents.downloadURL(params.srcURL) },
        { type: 'separator' },
      );
    }
    if (params.isEditable) {
      template.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' });
    } else if (params.selectionText) {
      template.push({ role: 'copy' }, { label: tr('searchSelection'), click: () => owner && sendToWindow(owner, 'tabs:search', params.selectionText) }, { type: 'separator' });
    }
    if (navigation) {
      template.push(
        { label: tr('back'), enabled: navigation.canGoBack(), click: () => navigation.goBack() },
        { label: tr('forward'), enabled: navigation.canGoForward(), click: () => navigation.goForward() },
        { label: tr('reload'), click: () => contents.reload() },
        { label: tr('copyPageUrl'), click: () => clipboard.writeText(contents.getURL()) },
        { type: 'separator' },
      );
    }
    template.push(
      { label: tr('find'), click: () => owner && sendToWindow(owner, 'shortcuts:action', 'find:open') },
      { label: tr('external'), click: () => shell.openExternal(contents.getURL()) },
    );

    Menu.buildFromTemplate(template).popup({ window: owner });
  });

  contents.on('enter-html-full-screen', () => {
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : null;
    if (owner) owner.setFullScreen(true);
  });
  contents.on('leave-html-full-screen', () => {
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : null;
    if (owner) owner.setFullScreen(false);
  });

  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' && isDev) {
      contents.toggleDevTools();
      event.preventDefault();
      return;
    }
    if (input.key === 'Escape') {
      const host = contents.hostWebContents;
      const owner = host ? BrowserWindow.fromWebContents(host) : null;
      if (owner) sendToWindow(owner, 'shortcuts:action', 'overlay:close');
      return;
    }
    const shortcut = matchShortcut(input);
    if (!shortcut) return;
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
    if (!owner) return;
    event.preventDefault();
    sendToWindow(owner, 'shortcuts:action', shortcut.action);
  });
}


/* --------------------------------------------------- localised native menus */

const MENU_TEXT = {
  en: {
    openLink: 'Open link in new tab',
    copyLink: 'Copy link address',
    openImage: 'Open image in new tab',
    saveImage: 'Save image as…',
    copyImage: 'Copy image',
    downloadImage: 'Download image',
    downloadLink: 'Download linked file',
    copyPageUrl: 'Copy page URL',
    searchSelection: 'Search for selection',
    back: 'Back',
    forward: 'Forward',
    reload: 'Reload',
    find: 'Find in page',
    external: 'Open in default browser',
  },
  ru: {
    openLink: 'Открыть ссылку в новой вкладке',
    copyLink: 'Копировать адрес ссылки',
    openImage: 'Открыть изображение в новой вкладке',
    saveImage: 'Сохранить изображение как…',
    copyImage: 'Копировать изображение',
    downloadImage: 'Скачать изображение',
    downloadLink: 'Скачать файл по ссылке',
    copyPageUrl: 'Копировать URL страницы',
    searchSelection: 'Найти выделенное',
    back: 'Назад',
    forward: 'Вперёд',
    reload: 'Обновить',
    find: 'Найти на странице',
    external: 'Открыть в браузере по умолчанию',
  },
};

function uiLanguage() {
  const setting = (store && store.state && store.state.settings && store.state.settings.language) || 'auto';
  if (setting === 'ru' || setting === 'en') return setting;
  try {
    return String(app.getLocale() || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';
  } catch {
    return 'en';
  }
}

const tr = (key) => (MENU_TEXT[uiLanguage()] || MENU_TEXT.en)[key] || MENU_TEXT.en[key] || key;

/* -------------------------------------------------------------------- menu */

function buildMenu() {
  if (!isMac) {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    {
      label: 'ByAzen',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* --------------------------------------------------------------------- IPC */

/* --------------------------------------------------------------- extensions */

const loadedExtensions = new Map(); // id -> { id, name, version, path }

function persistExtensionPaths() {
  if (!store) return;
  try {
    store.data.extensions = [...loadedExtensions.values()].map((e) => e.path);
    store.persist(200);
  } catch {
    /* ignore */
  }
}

async function loadExtensionPath(extensionPath) {
  const ext = await session.defaultSession.loadExtension(extensionPath, { allowFileAccess: true });
  loadedExtensions.set(ext.id, {
    id: ext.id,
    name: ext.name || ext.id,
    version: ext.version || '',
    path: extensionPath,
  });
  persistExtensionPaths();
  return ext;
}

function registerIpc() {
  ipcMain.handle('state:read', () => store.state);

  ipcMain.handle('state:write', (event, state) => {
    store.setState(state);
    const sender = event.sender;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents !== sender) {
        win.webContents.send('state:changed', store.state);
      }
    }
    return true;
  });

  ipcMain.handle('win:action', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    switch (action) {
      case 'minimize':
        win.minimize();
        return true;
      case 'maximize':
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
        return true;
      case 'close':
        win.close();
        return true;
      case 'isMaximized':
        return win.isMaximized();
      default:
        return null;
    }
  });

  ipcMain.handle('win:new', () => {
    const win = createWindow();
    return win.id;
  });

  ipcMain.handle('search:web', async (_event, query) => {
    const cleaned = String(query == null ? '' : query).trim().slice(0, 400);
    if (!cleaned) return { ok: true, results: [] };
    try {
      const results = await webSearch(cleaned, uiLanguage());
      return { ok: true, results, engine: 'ByAzen Search' };
    } catch (error) {
      return { ok: false, results: [], error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('search:images', async (_event, query) => {
    const cleaned = String(query == null ? '' : query).trim().slice(0, 400);
    if (!cleaned) return { ok: true, results: [] };
    try {
      const results = await webImages(cleaned, uiLanguage());
      return { ok: true, results, engine: 'ByAzen Images' };
    } catch (error) {
      return { ok: false, results: [], error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  }));

  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });

  ipcMain.handle('app:clear-data', async () => {
    const target = session.defaultSession;
    await target.clearStorageData();
    await target.clearCache();
    await target.clearAuthCache();
    return true;
  });

  ipcMain.handle('shell:external', (_event, url) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
        shell.openExternal(parsed.toString());
        return true;
      }
    } catch {
      /* ignore malformed URLs */
    }
    return false;
  });

  ipcMain.handle('downloads:list', () => downloadRecords());

  ipcMain.handle('downloads:open', async (_event, id) => {
    const record = downloads.get(id);
    if (!record || !record.savePath) return false;
    const error = await shell.openPath(record.savePath);
    return !error;
  });

  ipcMain.handle('downloads:reveal', (_event, id) => {
    const record = downloads.get(id);
    if (!record || !record.savePath) return false;
    shell.showItemInFolder(record.savePath);
    return true;
  });

  ipcMain.handle('downloads:remove', (_event, id) => {
    downloads.delete(id);
    emitDownloads(true);
    return true;
  });

  ipcMain.handle('downloads:clear', () => {
    for (const [id, record] of downloads) {
      if (record.state === 'completed' || record.state === 'cancelled' || record.state === 'interrupted') downloads.delete(id);
    }
    emitDownloads(true);
    return true;
  });

  ipcMain.handle('downloads:download', (_event, url) => {
    try {
      const parsed = new URL(String(url || ''));
      if (!['http:', 'https:'].includes(parsed.protocol)) return false;
      // will-download handler assigns a unique name in the system Downloads
      // folder (name.ext, name (1).ext, ...) — no folder dialog ever appears.
      session.defaultSession.downloadURL(parsed.toString());
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('clipboard:image', async (_event, url) => copyImageToClipboard(String(url || '')));

  /* Chrome extensions: load an unpacked folder or a .crx file; the list of
     paths is persisted so extensions come back after a restart. */
  ipcMain.handle('extensions:list', () => [...loadedExtensions.values()]);

  ipcMain.handle('extensions:load-dialog', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const options = {
      title: 'Load Chrome extension (folder or .crx)',
      properties: ['openDirectory', 'openFile'],
      filters: [
        { name: 'Chrome extension', extensions: ['crx'] },
        { name: 'All files', extensions: ['*'] },
      ],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    try {
      const ext = await loadExtensionPath(result.filePaths[0]);
      return { ok: true, extension: loadedExtensions.get(ext.id) };
    } catch (error) {
      return { ok: false, error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('extensions:remove', async (_event, id) => {
    try {
      await session.defaultSession.removeExtension(String(id || ''));
      loadedExtensions.delete(String(id || ''));
      persistExtensionPaths();
      return true;
    } catch {
      return false;
    }
  });
}

/* ------------------------------------------------------------------ startup */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const [win] = BrowserWindow.getAllWindows();
    const url = urlFromArgs(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      if (url) sendToWindow(win, 'tabs:open-url', url);
    } else {
      createWindow();
    }
  });

  app.whenReady().then(async () => {
    store = new Store(path.join(app.getPath('userData'), 'byazen-state.json'));
    for (const record of store.downloads) {
      if (record.state === 'progressing' || record.state === 'started') record.state = 'interrupted';
      downloads.set(record.id, record);
    }

    setupSession();
    registerIpc();
    buildMenu();

    app.on('web-contents-created', (_event, contents) => attachContentHooks(contents));

    const savedExtensions = store && Array.isArray(store.data.extensions) ? store.data.extensions : [];
    for (const extPath of savedExtensions) {
      try { await loadExtensionPath(extPath); } catch { /* extension moved or broken — skip */ }
    }

    const win = createWindow();
    const launchUrl = urlFromArgs(process.argv.slice(1));
    if (launchUrl) {
      win.webContents.once('did-finish-load', () => sendToWindow(win, 'tabs:open-url', launchUrl));
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });

  app.on('before-quit', () => {
    if (store) store.persistNow();
  });
}
