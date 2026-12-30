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

const bridge = new Proxy({}, {
  get(_target, area) {
    if (area === 'isElectron') return true;
    if (area === 'platform') return 'win32';
    if (area === 'versions') return { electron: '45.0.0', chrome: '138.0.0', node: '22.0.0' };
    if (area === 'state') {
      return {
        read: async () => state,
        write: async () => true,
        onChanged: () => () => {},
      };
    }
    if (area === 'page') return { paintCheck: async () => ({ blank: false, dominant: 0.4 }) };
    if (area === 'render') return { onRecover: () => () => {} };
    if (area === 'app') {
      return {
        info: async () => ({ version: '2.4.4', electron: '45.0.0', chrome: '138.0.0' }),
        renderInfo: async () => ({ softwareRendering: false, hardwareAcceleration: true, chrome: '138.0.0', gpu: { gpu_compositing: 'enabled' } }),
        relaunch: async () => true,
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
  if (!window.document.querySelector('#setHwAccel')) throw new Error('no hardware acceleration switch');
  if (!window.document.querySelector('#restartApp')) throw new Error('no restart button');
  if (!window.document.querySelector('#renderHint')) throw new Error('no renderer status line');
});

check('renderer status filled in', () => {
  const hint = window.document.querySelector('#renderHint').textContent || '';
  if (!/Chromium/.test(hint)) throw new Error(`status line stayed empty: "${hint}"`);
});

check('hardware acceleration switch is on by default', () => {
  const sw = window.document.querySelector('#setHwAccel');
  if (!sw.classList.contains('on')) throw new Error('switch should start on');
});

check('switch toggles and shows the restart hint', () => {
  const sw = click('#setHwAccel');
  if (sw.classList.contains('on')) throw new Error('switch did not turn off');
});

check('restart button does not throw', () => {
  click('#restartApp');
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

await wait(120);

const failed = checks.filter((line) => line.startsWith('FAIL'));
console.log(checks.join('\n'));
if (errors.length) {
  console.log(`\n${errors.length} runtime problem(s):`);
  for (const error of errors) console.log(` - ${error}`);
}
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
process.exit(failed.length || errors.length ? 1 : 0);
