const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const STORE_FILE = path.join(app.getPath('userData'), 'byazen-store.json');

const DEFAULT_STORE = {
  bookmarks: [
    { id: 'bm-1', title: 'ByAzen', url: 'byazen://about' },
    { id: 'bm-2', title: 'Docs', url: 'https://developer.mozilla.org' },
    { id: 'bm-3', title: 'GitHub', url: 'https://github.com' },
  ],
  history: [],
  downloads: [],
  settings: {
    searchEngine: 'google',
    shieldEnabled: true,
    showGreeting: true,
    showQuote: true,
    showShortcuts: true,
    homeUrl: 'byazen://newtab',
    quote: 'Less noise.\nMore focus.',
  },
  shortcuts: [
    { id: 'sc-1', title: 'ByAzen', url: 'byazen://about', icon: 'globe' },
    { id: 'sc-2', title: 'Docs', url: 'https://developer.mozilla.org', icon: 'doc' },
    { id: 'sc-3', title: 'Watch', url: 'https://www.youtube.com', icon: 'play' },
    { id: 'sc-4', title: 'Discover', url: 'byazen://discover', icon: 'grid' },
  ],
};

function readStore() {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      return {
        ...DEFAULT_STORE,
        ...parsed,
        settings: { ...DEFAULT_STORE.settings, ...(parsed.settings || {}) },
      };
    }
  } catch (_err) {
    // fallback to default store
  }
  return structuredClone(DEFAULT_STORE);
}

function writeStore(data) {
  try {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (_err) {
    // ignore disk errors
  }
}

let store = null;
let mainWindow = null;
let shieldEnabled = true;
let blockedCount = 0;

const AD_HOSTS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'facebook.net',
  'scorecardresearch.com',
  'adservice.google.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'pubmatic.com',
  'rubiconproject.com',
  'amazon-adsystem.com',
];

function setupShield() {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (!shieldEnabled) return callback({ cancel: false });
    const url = details.url || '';
    if (url.startsWith('http://') || url.startsWith('https://')) {
      try {
        const host = new URL(url).hostname;
        if (AD_HOSTS.some((blocked) => host === blocked || host.endsWith('.' + blocked))) {
          blockedCount += 1;
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('shield:blocked', blockedCount);
          }
          return callback({ cancel: true });
        }
      } catch (_e) {
        // ignore invalid urls
      }
    }
    return callback({ cancel: false });
  });
}

function setupDownloads() {
  session.defaultSession.on('will-download', (_event, item) => {
    const id = 'dl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    const send = (state) => {
      const payload = {
        id,
        filename: item.getFilename(),
        url: item.getURL(),
        path: item.getSavePath(),
        received: item.getReceivedBytes(),
        total: item.getTotalBytes(),
        state,
        timestamp: Date.now(),
      };
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('download:update', payload);
      }
    };

    send('progressing');
    item.on('updated', (_e, state) => send(state));
    item.once('done', (_e, state) => {
      send(state);
      const entry = {
        id,
        filename: item.getFilename(),
        url: item.getURL(),
        path: item.getSavePath(),
        total: item.getTotalBytes(),
        state,
        timestamp: Date.now(),
      };
      store.downloads = [entry, ...(store.downloads || []).slice(0, 99)];
      writeStore(store);
    });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 920,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#070707',
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.on('maximize', () => mainWindow.webContents.send('window:state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('window:state', { maximized: false }));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  store = readStore();
  shieldEnabled = Boolean(store.settings.shieldEnabled);

  setupShield();
  setupDownloads();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.on('window:minimize', () => mainWindow && mainWindow.minimize());
ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow && mainWindow.close());
ipcMain.handle('window:isMaximized', () => (mainWindow ? mainWindow.isMaximized() : false));

ipcMain.handle('store:getAll', () => store);
ipcMain.handle('store:save', (_e, key, value) => {
  store[key] = value;
  if (key === 'settings' && value && typeof value.shieldEnabled === 'boolean') {
    shieldEnabled = value.shieldEnabled;
  }
  writeStore(store);
  return true;
});

ipcMain.on('shield:set', (_e, enabled) => {
  shieldEnabled = Boolean(enabled);
  store.settings.shieldEnabled = shieldEnabled;
  writeStore(store);
});

ipcMain.on('download:open', (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.openPath(filePath);
});

ipcMain.on('download:show', (_e, filePath) => {
  if (filePath) shell.showItemInFolder(filePath);
});

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.on('app:openExternal', (_e, url) => {
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    shell.openExternal(url);
  }
});
