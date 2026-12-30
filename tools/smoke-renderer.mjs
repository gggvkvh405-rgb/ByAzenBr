/**
 * Smoke test for the ByAzen UI without Electron.
 *
 * Loads src/renderer/index.html + app.js in jsdom with a fake preload bridge,
 * then opens every internal page and clicks the new rendering controls, so a
 * typo or a broken reference fails here instead of in the packaged browser.
 *
 *   node tools/smoke-renderer.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const root = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');

const errors = [];
process.on('unhandledRejection', (reason) => errors.push(`unhandled rejection: ${reason && reason.message ? reason.message : reason}`));
process.on('uncaughtException', (error) => errors.push(`uncaught: ${error && error.message ? error.message : error}`));
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => errors.push(`jsdomError: ${error.message}`));
virtualConsole.on('error', (...args) => errors.push(`console.error: ${args.join(' ')}`));

const state = { settings: {}, bookmarks: [], history: [], tabs: [], reading: [], searchHistory: [] };
const relaunches = [];
let copies = 0;
let disabledAll = 0;
state.extensions = Array.from({ length: 19 }, (_unused, index) => ({ id: `ext-${index}`, name: `Extension ${index}`, enabled: true }));

const bridge = new Proxy({}, {
  get(_target, area) {
    if (area === 'isElectron') return true;
    if (area === 'isGuest') return false; // must not be truthy: save() would skip persistence
    if (area === 'platform') return 'win32';
    if (area === 'versions') return { electron: '45.0.0', chrome: '138.0.0', node: '22.0.0' };
    if (area === 'state') {
      return {
        read: async () => state,
        write: async (next) => { if (next && next.settings) state.settings = next.settings; return true; },
        onChanged: () => () => {},
      };
    }
    if (area === 'page') return { paintCheck: async () => ({ blank: false, dominant: 0.4 }), reportBlank: async () => true };
    if (area === 'extensions') {
      return {
        list: async () => (disabledAll ? state.extensions.map((ext) => ({ ...ext, enabled: false })) : state.extensions),
        disableAll: async () => { disabledAll += 1; state.extensions = state.extensions.map((ext) => ({ ...ext, enabled: false })); return { ok: true, count: 19 }; },
        onChanged: () => () => {},
        setEnabled: async () => ({ ok: true }),
      };
    }
    if (area === 'render') return { onRecover: () => () => {} };
    if (area === 'app') {
      return {
        info: async () => ({ version: '2.4.4', electron: '45.0.0', chrome: '138.0.0' }),
        renderInfo: async () => ({ renderMode: 'auto', safeMode: false, softwareRendering: false, hardwareAcceleration: true, chrome: '138.0.0', gpu: { gpu_compositing: 'enabled' } }),
        relaunch: async (options) => { relaunches.push(options); return true; },
        copyDiagnostics: async () => { copies += 1; return true; },
        quit: async () => true,
        metrics: async () => [],
        storage: async () => ({ total: 0, cache: 0 }),
        clearData: async () => true,
        killProcess: async () => true,
      };
    }
    // Everything else (downloads, permissions, extensions, links, search, ...)
    // resolves to a harmless value; list-like calls get an empty array.
    return new Proxy(() => {}, {
      get: (_t, name) => async () => (String(name).includes('list') ? [] : null),
      apply: () => async () => null,
    });
  },
});

const dom = new JSDOM(html, {
  url: 'file:///byazen/src/renderer/index.html',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole,
});
const { window } = dom;
window.byazen = bridge;
// Electron is not here, so there is no <webview> to wait for at boot.
window.__byazenNoWebviewWait = true;
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
window.ResizeObserver = window.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
window.requestAnimationFrame = window.requestAnimationFrame || ((fn) => setTimeout(() => fn(Date.now()), 0));

const script = window.document.createElement('script');
script.textContent = appJs;
window.document.body.appendChild(script);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const click = (selector) => {
  const el = window.document.querySelector(selector);
  if (!el) throw new Error(`missing element ${selector}`);
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return el;
};

const checks = [];
const check = (name, fn) => {
  try {
    fn();
    checks.push(`ok   ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    errors.push(`${name}: ${error.message}`);
  }
};

await wait(150);

check('start page rendered', () => {
  if (!window.document.querySelector('.newtab')) throw new Error('no .newtab');
});

click('#sideSettings');
await wait(120);

check('settings page rendered', () => {
  if (!window.document.querySelector('#setRenderMode')) throw new Error('no graphics mode select');
  if (!window.document.querySelector('#setSafeMode')) throw new Error('no safe mode switch');
  if (!window.document.querySelector('#restartApp')) throw new Error('no restart button');
  if (!window.document.querySelector('#copyReport')) throw new Error('no copy diagnostics button');
  if (!window.document.querySelector('#renderHint')) throw new Error('no renderer status line');
});

check('renderer status filled in', () => {
  const hint = window.document.querySelector('#renderHint').textContent || '';
  if (!/Chromium/.test(hint)) throw new Error(`status line stayed empty: "${hint}"`);
  if (!/auto/.test(hint)) throw new Error(`graphics mode missing from status line: "${hint}"`);
});

check('graphics mode defaults to auto', () => {
  const select = window.document.querySelector('#setRenderMode');
  if (select.value !== 'auto') throw new Error(`default is ${select.value}`);
  if (select.options.length !== 3) throw new Error(`expected 3 modes, got ${select.options.length}`);
});

const renderSelect = window.document.querySelector('#setRenderMode');
renderSelect.value = 'compat';
renderSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
await wait(400); // state writes are debounced by 250 ms
check('graphics mode can be switched to compatibility', () => {
  if (state.settings.renderMode !== 'compat') throw new Error(`saved ${JSON.stringify(state.settings.renderMode)}`);
});

check('safe mode switch toggles', () => {
  const sw = click('#setSafeMode');
  if (!sw.classList.contains('on')) throw new Error('switch did not turn on');
});

check('restart button asks the main process for the chosen modes', () => {
  click('#restartApp');
  const last = relaunches[relaunches.length - 1];
  if (!last || last.renderMode !== 'compat' || last.safeMode !== true) {
    throw new Error(`relaunch got ${JSON.stringify(last)}`);
  }
});

check('settings show which surface draws pages and how fast the UI runs', async () => {
  await wait(80);
  const live = window.document.querySelector('#renderLive');
  if (!live) throw new Error('no live surface line');
  const text = live.textContent || '';
  if (!/fps/i.test(text)) throw new Error(`no frame rate in "${text}"`);
  if (!/webview|iframe|browser/i.test(text)) throw new Error(`no page surface in "${text}"`);
});

check('pages can be restarted without the Chromium sandbox', () => {
  click('#toggleGuestSandbox');
  const last = relaunches[relaunches.length - 1];
  if (!last || last.guestSandbox !== false) throw new Error(`relaunch got ${JSON.stringify(last)}`);
});

check('diagnostics can be copied from settings', async () => {
  click('#copyReport');
});

check('a profile full of extensions raises a warning', () => {
  const row = window.document.querySelector('#extWarningRow');
  if (!row) throw new Error('no extension warning row');
  if (row.hidden) throw new Error('warning row is hidden with 19 extensions');
  const hint = window.document.querySelector('#extWarningHint').textContent || '';
  if (!hint.includes('19')) throw new Error(`count missing from hint: "${hint}"`);
});

await (async () => {
  click('#disableAllExt');
  await wait(250);
})();

check('one click turns every extension off', () => {
  if (disabledAll < 1) throw new Error('disableAll was never called');
  const row = window.document.querySelector('#extWarningRow');
  if (!row.hidden) throw new Error('warning row should disappear once everything is off');
});

const otherPages = ['#sideBookmarks', '#sideHistory', '#sideDownloads'];
for (const selector of otherPages) {
  const before = errors.length;
  check(`page ${selector} opens`, () => {
    click(selector);
  });
  await wait(60);
  if (errors.length > before) checks.push(`FAIL page ${selector} produced errors`);
}

await wait(150);

check('copy diagnostics reached the main process', () => {
  if (copies < 1) throw new Error('copyDiagnostics was never called');
});

/* ---------------------------------------------- the white-page root cause */
// A tab opened before Electron defines <webview> used to stay an <iframe> for
// the whole session, which cannot show Steam/YouTube at all. It must upgrade
// itself as soon as the element appears.
check('a site tab starts as a frame when <webview> is missing', () => {
  window.navigateInput('https://example.com/');
  const frame = window.document.querySelector('.web-frame');
  if (!frame) throw new Error('no frame fallback for a site tab');
});

check('the same tab upgrades to <webview> once Electron defines it', async () => {
  window.customElements.define('webview', class extends window.HTMLElement {
    loadURL() {}
    reload() {}
    getContentsId() { return 1; }
    getWebContentsId() { return 1; }
  });
  await wait(400); // the probe polls every 40 ms
  const wv = window.document.querySelector('webview.webview');
  if (!wv) throw new Error('the frame was not replaced by a webview');
  if (window.document.querySelector('.web-frame')) throw new Error('the old frame is still in the DOM');
});

const failed = checks.filter((line) => line.startsWith('FAIL'));
console.log(checks.join('\n'));
if (errors.length) {
  console.log(`\n${errors.length} runtime problem(s):`);
  for (const error of errors) console.log(` - ${error}`);
}
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
process.exit(failed.length || errors.length ? 1 : 0);
