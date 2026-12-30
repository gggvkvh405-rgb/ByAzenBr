/**
 * Smoke test for the ByAzen main process without a real Electron binary.
 *
 * Intercepts require('electron') with a tiny in-memory stub (no files touched),
 * loads src/main/main.js once per graphics mode and checks the boot switches,
 * the IPC surface and the "did this page actually paint anything?" logic.
 *
 *   node tools/smoke-main.mjs            # runs all three graphics modes
 *   node tools/smoke-main.mjs --child --render=compat   # internal
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import Module, { createRequire } from 'node:module';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const isChild = process.argv.includes('--child');
const renderArg = (process.argv.find((arg) => arg.startsWith('--render=')) || '--render=auto').split('=')[1];

/* ------------------------------------------------ parent: run every graphics mode */
if (!isChild) {
  let failures = 0;
  for (const mode of ['auto', 'compat', 'software']) {
    const result = await new Promise((resolve) => {
      const child = spawn(process.execPath, [import.meta.filename, '--child', `--render=${mode}`], { stdio: 'inherit' });
      child.on('exit', (code) => resolve(code === 0));
    });
    if (!result) failures += 1;
    console.log(`— ${mode}: ${result ? 'ok' : 'FAILED'}\n`);
  }
  console.log(failures ? `✗ ${failures} graphics mode(s) failed` : '✓ all graphics modes passed');
  process.exit(failures ? 1 : 0);
}

/* ------------------------------------------------------------------- electron stub */
const state = { net: {}, handlers: new Map(), switches: [], disabled: false, softwareRendering: false, windows: [] };

const fakeSession = {
  // Mirrors Electron's own default: app token + Electron token + Chrome.
  setUserAgent(ua) { state.sessionUserAgent = ua; },
  getUserAgent: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ByAzen/2.5.2 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36',
  setPermissionRequestHandler() {},
  setSpellCheckerLanguages() {},
  on() {},
  clearStorageData: async () => {},
  clearCache: async () => {},
  clearAuthCache: async () => {},
  getCacheSize: async () => 0,
  // Electron accepts both (handler) and (filter, handler).
  webRequest: {
    onBeforeRequest(...args) { state.net.beforeRequest = args.pop(); },
    onBeforeSendHeaders(...args) { state.net.beforeSendHeaders = args.pop(); },
    onCompleted(...args) { state.net.completed = args.pop(); },
    onErrorOccurred(...args) { state.net.errorOccurred = args.pop(); },
  },
};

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

class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.id = ++FakeWebContents.lastId;
    this.hostWebContents = null;
    this.session = fakeSession;
    this.navigationHistory = { canGoBack: () => false, canGoForward: () => false };
    this.url = 'file:///byazen/src/renderer/index.html';
  }
  getType() { return 'window'; }
  getURL() { return this.url; }
  send() {}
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

const electron = {
  app: Object.assign(new EventEmitter(), {
    setName() {},
    setAppUserModelId() {},
    getPath: (name) => (name === 'downloads' ? os.tmpdir() : userData),
    getVersion: () => '2.4.5',
    getLocale: () => 'ru',
    getGPUFeatureStatus: () => ({ gpu_compositing: mode === 'auto' ? 'enabled' : 'disabled_software', webgl: 'enabled' }),
    getAppMetrics: () => [],
    isPackaged: false,
    requestSingleInstanceLock: () => true,
    disableHardwareAcceleration() { state.softwareRendering = true; state.disabled = true; },
    relaunch() {},
    exit() {},
    quit() {},
    whenReady: () => Promise.resolve(),
    commandLine: { appendSwitch: (name, value) => state.switches.push([name, value]) },
  }),
  BrowserWindow: FakeBrowserWindow,
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({ popup() {} }) },
  clipboard: { writeText: (text) => { state.clipboard = text; }, write() {}, writeImage() {}, readImage: () => null },
  dialog: { showMessageBox: async () => ({ response: 1 }), showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
  ipcMain: { handle(channel, fn) { state.handlers.set(channel, fn); }, on() {} },
  nativeImage: {
    createFromPath: () => ({ isEmpty: () => true }),
    createFromBuffer: () => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }), toBitmap: () => Buffer.alloc(0) }),
  },
  session: { defaultSession: fakeSession, fromPartition: () => fakeSession },
  shell: { openExternal() {} },
  net: { request: () => ({ on() {}, end() {} }) },
  webContents: {
    fromId: (id) => (id === 5252 ? {
      id,
      hostWebContents: null,
      isDestroyed: () => false,
      getURL: () => 'https://hang.example/',
      capturePage: () => new Promise(() => {}), // never answers
    } : id === 4242 ? {
      id,
      hostWebContents: null,
      isDestroyed: () => false,
      getURL: () => 'https://paint.example/',
      capturePage: async () => {
        const frame = fakeFrame();
        return { isEmpty: () => false, getSize: () => ({ width: frame.width, height: frame.height }), toBitmap: () => Buffer.from(frame.bitmap) };
      },
    } : null),
  },
};

// Serve the stub instead of the real package — nothing is written to disk.
const originalLoad = Module._load;
Module._load = function load(request, ...rest) {
  if (request === 'electron') return electron;
  return originalLoad.call(this, request, ...rest);
};

/* ------------------------------------------------------------------ test state */
const userData = path.join(os.tmpdir(), `byazen-smoke-${renderArg}`);
fs.rmSync(userData, { recursive: true, force: true });
fs.mkdirSync(userData, { recursive: true });
fs.writeFileSync(
  path.join(userData, 'byazen-state.json'),
  JSON.stringify({ state: { settings: { renderMode: renderArg } } }),
);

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

/* --------------------------------------------------------------------- checks */
const switchNames = state.switches.map(([name]) => name);
const featureSwitch = state.switches.find(([name]) => name === 'disable-features');

if (process.platform === 'win32') {
  check('windows occlusion tracker is disabled', () => {
    const value = featureSwitch ? String(featureSwitch[1]) : '';
    if (!value.includes('CalculateNativeWinOcclusion')) throw new Error(`disable-features = ${value || '(none)'}`);
  });
}

if (renderArg === 'software') {
  check('software mode disables hardware acceleration', () => {
    if (!state.disabled) throw new Error('disableHardwareAcceleration() was never called');
  });
  check('software mode adds no compositing switches', () => {
    if (switchNames.includes('disable-gpu-compositing')) throw new Error('unexpected GPU switch');
  });
} else if (renderArg === 'compat') {
  check('compat mode keeps the GPU but composites on the CPU', () => {
    for (const name of ['disable-gpu-compositing', 'disable-direct-composition']) {
      if (!switchNames.includes(name)) throw new Error(`missing --${name}`);
    }
  });
  check('compat mode does not disable hardware acceleration', () => {
    if (state.disabled) throw new Error('disableHardwareAcceleration() must not be called');
  });
  check('compat mode drops DirectComposition video overlays', () => {
    const value = featureSwitch ? String(featureSwitch[1]) : '';
    if (!value.includes('DirectCompositionVideoOverlays')) throw new Error(`disable-features = ${value || '(none)'}`);
  });
} else {
  check('auto mode leaves the graphics path alone', () => {
    if (state.disabled) throw new Error('hardware acceleration was disabled');
    if (switchNames.includes('disable-gpu-compositing')) throw new Error('unexpected GPU switch');
  });
}

check('google sign-in gets an honest Chromium user agent', () => {
  const chrome = String(state.sessionUserAgent || '');
  if (!chrome) throw new Error('session user agent was never set');
  if (/Electron\/|ByAzen\//i.test(chrome)) throw new Error(`chrome identity still advertises the app: ${chrome}`);
  if (!/Chrome\/\d+/.test(chrome)) throw new Error(`not Chrome shaped: ${chrome}`);
  const diagnostics = state.handlers.get('app:diagnostics');
  if (typeof diagnostics !== 'function') throw new Error('no diagnostics handler');
  const report = String(diagnostics({}) || '');
  const line = report.split('\n').find((l) => l.startsWith('user agent:')) || '';
  const google = (line.split('google sign-in:')[1] || '').trim();
  if (!google) throw new Error(`no google identity in the report: ${line || '(no line)'}`);
  if (!/Electron\//.test(google)) throw new Error(`google identity is not Electron's own: ${google}`);
  if (/ByAzen\//.test(google)) throw new Error(`google identity still carries the app token: ${google}`);
});

check('the browser window is never background-throttled', () => {
  for (const name of ['disable-backgrounding-occluded-windows', 'disable-renderer-backgrounding', 'disable-background-timer-throttling']) {
    if (!switchNames.includes(name)) throw new Error(`missing --${name}`);
  }
  const win = state.windows.find((w) => w.options && w.options.webPreferences && w.options.webPreferences.preload);
  if (!win) throw new Error('no main window was created');
  if (win.options.webPreferences.backgroundThrottling !== false) {
    throw new Error(`backgroundThrottling = ${win.options.webPreferences.backgroundThrottling}`);
  }
});

const uiHealth = state.handlers.get('page:report-ui-health');
check('the UI can report its own frame rate', () => {
  if (typeof uiHealth !== 'function') throw new Error('handler missing');
});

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

  currentFrame = { width: 200, height: 120, kind: 'varied' };
  const painted = await paintCheck({}, 4242);
  check('varied frame is not reported blank', () => {
    if (!painted || painted.blank !== false) throw new Error(`expected painted, got ${JSON.stringify(painted)}`);
  });

  check('the captured surface size is reported (cut-off diagnosis)', () => {
    if (!painted || !painted.size) throw new Error('paint check returned no size');
    if (painted.size.width !== 200 || painted.size.height !== 120) throw new Error(`size ${JSON.stringify(painted.size)}`);
  });

  currentFrame = { width: 200, height: 120, kind: 'lecture' };
  const sparse = await paintCheck({}, 4242);
  check('a page with a little text is not called blank', () => {
    if (!sparse || sparse.blank !== false) throw new Error(`false positive: ${JSON.stringify(sparse)}`);
  });

  const missing = await paintCheck({}, 99999);
  check('an unknown contents id is reported, not guessed', () => {
    if (!missing || missing.error !== 'gone') throw new Error(`expected {error:'gone'}, got ${JSON.stringify(missing)}`);
  });
}

const renderInfo = state.handlers.get('app:render-info');
check('app:render-info reports the graphics mode', () => {
  if (typeof renderInfo !== 'function') throw new Error('handler missing');
  const info = renderInfo({});
  if (info.renderMode !== renderArg) throw new Error(`renderMode = ${info.renderMode}, expected ${renderArg}`);
  if (typeof info.safeMode !== 'boolean') throw new Error('no safeMode flag');
  if (!('chrome' in info)) throw new Error('no chrome version field');
});

check('every graphics IPC channel is registered', () => {
  for (const channel of ['app:relaunch', 'page:report-blank', 'page:paint-check', 'app:diagnostics', 'app:copy-diagnostics', 'app:render-info', 'extensions:disable-all', 'net:failures', 'ai:detect']) {
    if (typeof state.handlers.get(channel) !== 'function') throw new Error(`missing ${channel}`);
  }
});

if (renderArg === 'auto' && paintCheck) {
  const hung = await paintCheck({}, 5252);
  check('a page that never answers is reported as a timeout', () => {
    if (!hung || hung.error !== 'timeout') throw new Error(`expected a timeout, got ${JSON.stringify(hung)}`);
  });
}


const diagnostics = state.handlers.get('app:diagnostics');
if (diagnostics) {
  check('diagnostics report mentions the graphics mode', () => {
    const report = diagnostics({});
    if (!report.includes(`renderMode: ${renderArg}`)) throw new Error(report.split('\n')[3] || report);
    if (!report.includes('recent page issues:')) throw new Error('no issues section');
    if (!report.includes('processes:')) throw new Error('no process metrics');
    if (!report.includes('extensions (')) throw new Error('no extension list');
    if (!report.includes('tab engine:')) throw new Error('no tab engine line');
    if (!report.includes('pages:')) throw new Error('no page sandbox line');
    if (!report.includes('identity:')) throw new Error('no identity line');
    if (!report.includes('ad blocking:')) throw new Error('no ad blocking line');
    if (!report.includes('refused or blocked requests')) throw new Error('no request failures line');
  });

  check('YouTube requests carry the honest Electron UA', () => {
    const handler = state.net.beforeSendHeaders;
    if (typeof handler !== 'function') throw new Error('no header filter registered');
    let headers = null;
    handler({ url: 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', requestHeaders: {} }, (value) => { headers = value.requestHeaders; });
    const agent = headers && headers['User-Agent'];
    if (!agent) throw new Error('no user agent set for youtube');
    if (!/Electron\//.test(agent)) throw new Error(`not Electron's own: ${agent}`);
    if (/ByAzen\//.test(agent)) throw new Error(`still carries the app token: ${agent}`);
  });

  check('ordinary sites keep the Chrome UA', () => {
    let headers = null;
    state.net.beforeSendHeaders({ url: 'https://example.test/page', requestHeaders: {} }, (value) => { headers = value.requestHeaders; });
    const agent = headers && headers['User-Agent'];
    if (agent && /Electron\//.test(agent)) throw new Error(`Electron UA leaked to a normal site: ${agent}`);
  });

  check('a known ad host is dropped', () => {
    const handler = state.net.beforeRequest;
    if (typeof handler !== 'function') throw new Error('no request filter registered');
    let result = null;
    handler({ url: 'https://ad.doubleclick.net/pixel.js', resourceType: 'script', webContentsId: 1 }, (value) => { result = value; });
    if (!result || result.cancel !== true) throw new Error(JSON.stringify(result));
  });

  check('ordinary requests are not touched', () => {
    let result = null;
    state.net.beforeRequest({ url: 'https://www.youtube.com/watch?v=1', resourceType: 'mainFrame', webContentsId: 1 }, (value) => { result = value; });
    if (!result || result.cancel === true) throw new Error(JSON.stringify(result));
  });

  check('an exception lets the page keep its own requests', () => {
    const write = state.handlers.get('state:write');
    if (typeof write !== 'function') throw new Error('no state:write handler');
    const event = { sender: { session: fakeSession } }; // the app's own session, not a guest
    write(event, { settings: { blockAds: true, adBlockExceptions: ['youtube.com'] } });
    let result = null;
    state.net.beforeRequest(
      { url: 'https://ad.doubleclick.net/pixel.js', resourceType: 'script', referrer: 'https://www.youtube.com/watch?v=1' },
      (value) => { result = value; },
    );
    if (!result || result.cancel === true) throw new Error(`still blocked: ${JSON.stringify(result)}`);
    write(event, { settings: { blockAds: true, adBlockExceptions: [] } });
  });

  check('a page without an exception is still filtered', () => {
    let result = null;
    state.net.beforeRequest(
      { url: 'https://ad.doubleclick.net/pixel.js', resourceType: 'script', referrer: 'https://example.test/' },
      (value) => { result = value; },
    );
    if (!result || result.cancel !== true) throw new Error(JSON.stringify(result));
  });

  if (uiHealth) {
    check('a throttled UI is written into the report', () => {
      // Throttling counts only while the window is really on screen.
      for (const win of state.windows) win.show();
      uiHealth({}, { fps: 1, visibility: 'visible', engine: 'webview', windowVisible: true });
      const report = diagnostics({});
      if (!report.includes('UI 1 fps')) throw new Error(report.split('\n').find((l) => l.startsWith('tab engine:')) || report);
      if (!report.includes('UI throttled')) throw new Error('the throttled UI was not recorded as an issue');
    });
  }
  const reportBlank = state.handlers.get('page:report-blank');
  if (reportBlank) {
    reportBlank({}, 'https://blank-one.example/');
    reportBlank({}, 'https://blank-two.example/');
    reportBlank({}, 'https://blank-three.example/');
    check('blank pages are counted per site', () => {
      const report = diagnostics({});
      for (const host of ['blank-one.example', 'blank-two.example', 'blank-three.example']) {
        if (!report.includes(host)) throw new Error(`${host} missing from the report`);
      }
    });
  }

  check('diagnostics can be copied to the clipboard', () => {
    const ok = state.handlers.get('app:copy-diagnostics')({});
    if (!ok || !String(state.clipboard || '').includes('ByAzen')) throw new Error('clipboard is empty');
  });
}

const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`[${renderArg}]\n${results.join('\n')}`);
console.log(`${results.length - failed.length}/${results.length} checks passed\n`);
process.exit(failed.length ? 1 : 0);
