/**
 * Smoke test for the ByAzen main process without a real Electron binary.
 *
 * Intercepts require('electron') with a tiny in-memory stub (no files touched),
 * loads src/main/main.js, runs the startup sequence and then exercises the
 * "did this page actually paint anything?" check with synthetic frames.
 *
 *   node tools/smoke-main.mjs
 */
import path from 'node:path';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import Module, { createRequire } from 'node:module';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);

// The state file the app reads before the GPU process starts. Written here with
// hardware acceleration switched off, so the boot path can be verified.
const userData = path.join(os.tmpdir(), 'byazen-smoke-profile');
fs.rmSync(userData, { recursive: true, force: true });
fs.mkdirSync(userData, { recursive: true });
fs.writeFileSync(
  path.join(userData, 'byazen-state.json'),
  JSON.stringify({ state: { settings: { hardwareAcceleration: false } } }),
);

/* ------------------------------------------------------------ electron stub */
const state = { handlers: new Map(), windows: [], gpu: {} };

class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.id = ++FakeWebContents.lastId;
    this.hostWebContents = null;
    this.session = fakeSession;
    this.navigationHistory = { canGoBack: () => false, canGoForward: () => false };
  }
  getType() { return 'window'; }
  getURL() { return 'file:///byazen/src/renderer/index.html'; }
  send() {}
  once(event, cb) { super.once(event, cb); return this; }
  setWindowOpenHandler() {}
  openDevTools() {}
  toggleDevTools() {}
  isDestroyed() { return false; }
  async capturePage() {
    const frame = fakeFrame();
    return {
      isEmpty: () => false,
      getSize: () => ({ width: frame.width, height: frame.height }),
      toBitmap: () => Buffer.from(frame.bitmap),
    };
  }
  reload() {}
  executeJavaScript() { return Promise.resolve(null); }
}
FakeWebContents.lastId = 100;

class FakeBrowserWindow extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.webContents = new FakeWebContents();
    this.id = state.windows.length + 1;
    this.shown = false;
    state.windows.push(this);
  }
  static getAllWindows() { return state.windows; }
  static getFocusedWindow() { return state.windows[0] || null; }
  static fromWebContents() { return state.windows[0] || null; }
  loadFile() { return Promise.resolve(); }
  loadURL() { return Promise.resolve(); }
  show() { this.shown = true; }
  isVisible() { return this.shown; }
  isMinimized() { return false; }
  isDestroyed() { return false; }
  setFullScreen() {}
  maximize() {}
  unmaximize() {}
  isMaximized() { return false; }
  minimize() {}
  restore() {}
  focus() {}
  close() {}
}

const fakeSession = {
  setUserAgent() {},
  getUserAgent() { return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Electron/45.0.0'; },
  setPermissionRequestHandler() {},
  setSpellCheckerLanguages() {},
  on() {},
  clearStorageData: async () => {},
  clearCache: async () => {},
  clearAuthCache: async () => {},
  getCacheSize: async () => 0,
  webRequest: { onBeforeRequest() {}, onBeforeSendHeaders() {} },
};

/* A frame the paint check should classify: uniform (blank) or varied (painted). */
// 'uniform' — a dead surface; 'lecture' — mostly white with a little text;
// 'varied' — a normal painted page.
let currentFrame = { width: 200, height: 120, kind: 'uniform' };
function fakeFrame() {
  const { width, height, kind } = currentFrame;
  const bitmap = Buffer.alloc(width * height * 4);
  const textPixels = Math.round(width * height * 0.004); // ~0.4% of the frame
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const i = index * 4;
      let value = 8;
      if (kind === 'varied') value = (x * 7 + y * 13) % 256;
      else if (kind === 'lecture') value = index < textPixels ? 240 : 252;
      bitmap[i] = value; bitmap[i + 1] = value; bitmap[i + 2] = value; bitmap[i + 3] = 255;
    }
  }
  return { width, height, bitmap };
}

const electron = {
  app: Object.assign(new EventEmitter(), {
    setName() {},
    setAppUserModelId() {},
    getPath: (name) => (name === 'downloads' ? os.tmpdir() : userData),
    getVersion: () => '2.4.4',
    getLocale: () => 'ru',
    getGPUFeatureStatus: () => state.gpu,
    getAppMetrics: () => [],
    isPackaged: false,
    requestSingleInstanceLock: () => true,
    disableHardwareAcceleration() { state.softwareRendering = true; },
    relaunch() {},
    exit() {},
    quit() {},
    whenReady: () => Promise.resolve(),
    commandLine: { appendSwitch() {} },
  }),
  BrowserWindow: FakeBrowserWindow,
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({ popup() {} }) },
  clipboard: { writeText() {}, write() {}, writeImage() {}, readImage: () => null },
  dialog: { showMessageBox: async () => ({ response: 1 }), showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
  ipcMain: {
    handle(channel, fn) { state.handlers.set(channel, fn); },
    on() {},
  },
  nativeImage: {
    createFromPath: () => ({ isEmpty: () => true }),
    createFromBuffer: () => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }), toBitmap: () => Buffer.alloc(0) }),
  },
  session: { defaultSession: fakeSession, fromPartition: () => fakeSession },
  shell: { openExternal() {} },
  net: { request: () => ({ on() {}, end() {} }) },
  webContents: { fromId: (id) => (id === 4242 ? { id, hostWebContents: null, isDestroyed: () => false, capturePage: async () => {
    const frame = fakeFrame();
    return { isEmpty: () => false, getSize: () => ({ width: frame.width, height: frame.height }), toBitmap: () => Buffer.from(frame.bitmap) };
  } } : null) },
};

// Serve the stub instead of the real package — nothing is written to disk.
const originalLoad = Module._load;
Module._load = function load(request, ...rest) {
  if (request === 'electron') return electron;
  return originalLoad.call(this, request, ...rest);
};

/* ------------------------------------------------------------------- tests */
const results = [];
const check = (name, fn) => {
  try {
    const value = fn();
    results.push(`ok   ${name}`);
    return value;
  } catch (error) {
    results.push(`FAIL ${name}: ${error.message}`);
    return null;
  }
};

check('main.js loads and starts up', () => {
  require(path.join(root, 'src/main/main.js'));
});

await new Promise((resolve) => setTimeout(resolve, 60));

const paintCheck = state.handlers.get('page:paint-check');
check('page:paint-check handler registered', () => {
  if (typeof paintCheck !== 'function') throw new Error('handler missing');
});

if (paintCheck) {
  currentFrame = { width: 200, height: 120, kind: 'uniform' };
  const blank = await paintCheck({}, 4242);
  check('uniform frame is reported blank', () => {
    if (!blank || blank.blank !== true) throw new Error(`expected blank, got ${JSON.stringify(blank)}`);
  });
  results.push(`     uniform frame → ${JSON.stringify(blank)}`);

  currentFrame = { width: 200, height: 120, kind: 'varied' };
  const painted = await paintCheck({}, 4242);
  check('varied frame is not reported blank', () => {
    if (!painted || painted.blank !== false) throw new Error(`expected painted, got ${JSON.stringify(painted)}`);
  });
  results.push(`     varied frame → ${JSON.stringify(painted)}`);

  currentFrame = { width: 200, height: 120, kind: 'lecture' };
  const sparse = await paintCheck({}, 4242);
  check('a page with a little text is not called blank', () => {
    if (!sparse || sparse.blank !== false) throw new Error(`false positive: ${JSON.stringify(sparse)}`);
  });
  results.push(`     mostly-white text frame → ${JSON.stringify(sparse)}`);

  const missing = await paintCheck({}, 99999);
  check('unknown contents id returns null', () => {
    if (missing !== null) throw new Error(`expected null, got ${JSON.stringify(missing)}`);
  });
}

const renderInfo = state.handlers.get('app:render-info');
check('app:render-info handler registered', () => {
  if (typeof renderInfo !== 'function') throw new Error('handler missing');
});
if (renderInfo) {
  const info = renderInfo({});
  check('render info reports the renderer mode', () => {
    if (!info || typeof info.softwareRendering !== 'boolean') throw new Error(`bad info ${JSON.stringify(info)}`);
    if (!('chrome' in info)) throw new Error('no chrome version field');
  });
}

const relaunch = state.handlers.get('app:relaunch');
check('app:relaunch handler registered', () => {
  if (typeof relaunch !== 'function') throw new Error('handler missing');
});

check('software rendering is honoured at boot', () => {
  if (state.softwareRendering !== true) throw new Error('disableHardwareAcceleration() was never called');
  const info = renderInfo ? renderInfo({}) : null;
  if (!info || info.softwareRendering !== true) throw new Error(`render info disagrees: ${JSON.stringify(info)}`);
});

const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(results.join('\n'));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
