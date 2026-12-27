/**
 * DOM-smoke: запускает весь интерфейс ByAzen в jsdom с заглушкой fetch и
 * проверяет, что стартовая страница, вкладки, панели и навигация живут.
 * Это защита от «белого экрана» после рефакторингов.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CONFIG = JSON.parse(
  JSON.stringify({
    version: 'test',
    searchEngines: [
      { id: 'duckduckgo', label: 'DuckDuckGo', template: 'https://duckduckgo.com/?q={query}' },
      { id: 'bing', label: 'Bing', template: 'https://www.bing.com/search?q={query}' },
    ],
    wallpapers: [
      { id: 'manga-noir', label: 'Manga Noir', file: 'assets/wallpapers/manga-noir.jpg', kind: 'image' },
      { id: 'starfield', label: 'Starfield', file: null, kind: 'css' },
    ],
    themes: [{ id: 'midnight', label: 'Midnight' }, { id: 'paper', label: 'Paper' }],
    accents: [{ id: 'silver', label: 'Silver', value: '#e6e8ec' }],
    popular: [{ host: 'github.com', label: 'GitHub', icon: 'code' }],
    defaultTiles: [
      { id: 'video', label: 'Video', icon: 'video', url: 'https://www.youtube.com' },
      { id: 'code', label: 'Code', icon: 'code', url: 'https://github.com' },
    ],
    defaultSettings: {
      ui: { theme: 'midnight', accent: 'silver', density: 'comfortable', showClockSeconds: false, clock24: true, language: 'ru' },
      start: { wallpaper: 'manga-noir', customWallpaper: '', alignment: 'right', blur: 0, dim: 18, stars: true, starDensity: 1, showTiles: true, tileStyle: 'circle', showRecent: false, showNote: false, note: '', slogan: 'Search or enter address' },
      browser: { searchEngine: 'duckduckgo', homePage: 'byazen://newtab', engineMode: 'proxy', httpsFirst: true, stripTracking: true, doNotTrack: true, blockThirdPartyCookies: true, isolation: 'compat', userAgent: 'auto', images: true, searchSuggestions: false, allowLocal: false, zoom: 1 },
      privacy: { history: true, persistTabs: true, clearOnExit: false },
    },
    proxyPrefix: '/proxy/',
  }),
);

const STATE = {
  version: 'test',
  settings: CONFIG.defaultSettings,
  tiles: CONFIG.defaultTiles,
  tabs: [{ id: 'tab_boot', url: 'byazen://newtab', title: 'Новая вкладка', stack: ['byazen://newtab'], stackIndex: 0, createdAt: new Date().toISOString() }],
  activeTabId: 'tab_boot',
  bookmarks: [{ id: 'b1', url: 'https://github.com', title: 'GitHub', group: 'Закладки', ts: Date.now() }],
  downloads: [],
  history: [{ id: 'h1', url: 'https://github.com/about', title: 'About GitHub', ts: Date.now(), domain: 'github.com' }],
  historyCount: 1,
};

const calls = [];
let domRef = null;
const realSetInterval = globalThis.setInterval;
const realSetTimeout = globalThis.setTimeout;

/** Бесконечный интервал часов не должен удерживать процесс после теста. */
function unrefIntervals() {
  globalThis.setInterval = (fn, ms, ...a) => {
    const t = realSetInterval(fn, ms, ...a);
    t.unref?.();
    return t;
  };
}

function stubFetch() {
  globalThis.fetch = async (input, init = {}) => {
    const u = new URL(input, 'https://byazen.test');
    calls.push({ path: u.pathname, query: u.search, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    const json = (data) => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify(data),
      json: async () => data,
    });
    if (u.pathname === '/api/config') return json(CONFIG);
    if (u.pathname === '/api/state') return json(STATE);
    if (u.pathname === '/api/health') return json({ ok: true, version: 'test', cookies: 3, history: 1, bookmarks: 1, tabs: 1 });
    if (u.pathname === '/api/suggest') {
      const q = (u.searchParams.get('q') || '').toLowerCase();
      return json([
        { type: 'history', text: 'About GitHub', url: 'https://github.com/about', note: 'История', id: 'h1' },
        ...(q ? [{ type: 'search', text: q, url: `https://duckduckgo.com/?q=${q}`, note: 'Поиск' }] : []),
      ]);
    }
    if (u.pathname === '/api/meta') return json({ url: u.searchParams.get('url'), title: 'Заголовок со страницы', favicon: '/proxy/https://github.com/favicon.ico' });
    if (u.pathname === '/api/reader') return json({ url: u.searchParams.get('url'), title: 'Статья', blocks: [{ type: 'h', text: 'Загаловок' }, { type: 'p', text: 'Первый абзац текста статьи.' }], words: 8, minutes: 1, readable: true });
    if (u.pathname.startsWith('/proxy/')) return json({});
    return json({ ok: true });
  };
}

function installDom() {
  const dom = new JSDOM(HTML, { url: 'https://byazen.test/', pretendToBeVisual: true });
  const { window } = dom;
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {},addListener(){},removeListener(){} }));
  const noop = new Proxy({}, { get: (t, p) => (p === 'canvas' ? {} : () => undefined) });
  window.HTMLCanvasElement.prototype.getContext = () => noop;
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = window.HTMLElement.prototype.scrollIntoView || (() => {});
  window.URL.createObjectURL = () => 'blob:stub';
  window.URL.revokeObjectURL = () => {};

  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  define('window', window);
  define('document', window.document);
  define('navigator', window.navigator);
  define('localStorage', window.localStorage);
  define('location', window.location);
  for (const key of ['HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    define(key, window[key]);
  }
  stubFetch();
  unrefIntervals();
  domRef = dom;
  return { dom, window };
}

const tick = (ms = 30) => new Promise((r) => realSetTimeout(r, ms));

test('интерфейс загружается без ошибок и рисует стартовую', async () => {
  const { window } = installDom();
  const errors = [];
  window.addEventListener('error', (e) => errors.push(e.message));
  process.on('unhandledRejection', (e) => errors.push(String(e?.message || e)));

  await import('../public/js/app.js');
  await tick(120);

  const doc = window.document;
  assert.equal(errors.length, 0, `ошибок нет: ${errors.join(' | ')}`);

  // поверхность стартовойactive, хром скрыт
  assert.equal(doc.getElementById('app').dataset.surface, 'start');

  // часы идут
  assert.match(doc.getElementById('clockTime').textContent, /^\d{2}:\d{2}$/);
  assert.match(doc.getElementById('clockDate').textContent, /,/);

  // плитки отрисованы из конфига
  const tiles = doc.querySelectorAll('#tiles .tile');
  assert.equal(tiles.length, CONFIG.defaultTiles.length);
  assert.match(tiles[0].textContent, /Video/);

  // вкладка одна и активна
  assert.equal(doc.querySelectorAll('#tabstrip .tab').length, 1);
  assert.ok(doc.querySelector('#tabstrip .tab.active'));

  // обои проставлены слоем
  assert.match(doc.getElementById('startImg').style.backgroundImage || '', /manga-noir/);

  // кнопки старого вида подписаны
  assert.match(doc.getElementById('btnCustomize').textContent, /Customize/);
  assert.match(doc.getElementById('btnSettings').textContent, /Settings/);

  // подсказки в умной строке
  const input = doc.getElementById('omninput');
  input.dispatchEvent(new window.Event('focus'));
  await tick(80);
  assert.ok(doc.querySelectorAll('#suggest .suggestion').length > 0, 'есть подсказки');

  process.removeAllListeners('unhandledRejection');
});

test('навигация: ввод в умную строку создаёт iframe через прокси', async () => {
  const { window } = { window: globalThis.window };
  const doc = window.document;
  const input = doc.getElementById('omninput');
  input.focus();
  input.value = 'github.com';
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await tick(120);

  const { state } = await import('../public/js/state.js');
  const tab = state.tabs.find((t) => t.id === state.activeTabId);
  assert.equal(tab.url, 'https://github.com/');
  assert.equal(tab.stack.length >= 2, true, 'история назад/вперёд записана');
  assert.equal(doc.getElementById('app').dataset.surface, 'page');

  const frame = doc.querySelector('.frame');
  assert.ok(frame, 'iframe создан');
  assert.match(frame.getAttribute('src'), /^\/proxy\/https:\/\/github\.com/);
  assert.match(frame.getAttribute('sandbox'), /allow-scripts/);

  // заголовок подтянулся из /api/meta
  assert.equal(tab.title, 'Заголовок со страницы');

  // запись в историю уходит на сервер (debounce 1.2s)
  await tick(1600);
  assert.ok(calls.some((c) => c.path === '/api/history' && c.method === 'POST'), 'история отправлена на сервер');
  assert.ok(calls.some((c) => c.path === '/api/tabs' && c.method === 'PUT'), 'сессия вкладок сохранена');
});

test('вкладки: создание, переключение, закрытие, переходы назад/вперёд', async () => {
  const engine = await import('../public/js/engine.js');
  const { state, activeTab } = await import('../public/js/state.js');
  const doc = globalThis.window.document;

  const first = state.tabs.length;
  engine.addTab('https://news.ycombinator.com');
  assert.equal(state.tabs.length, first + 1);
  assert.equal(activeTab().url, 'https://news.ycombinator.com');

  engine.navigate(activeTab(), 'https://news.ycombinator.com/news');
  assert.equal(activeTab().stackIndex, 1);
  engine.goBack();
  assert.equal(activeTab().url, 'https://news.ycombinator.com');
  engine.goForward();
  assert.equal(activeTab().url, 'https://news.ycombinator.com/news');

  engine.activateTab(state.tabs[0].id);
  assert.equal(state.activeTabId, state.tabs[0].id);
  assert.equal(doc.querySelectorAll('.tab.active')[0].dataset.id, state.tabs[0].id);

  engine.closeTab(state.tabs[state.tabs.length - 1].id);
  assert.equal(state.tabs.length, first);
  assert.ok(state.tabs.length >= 1, 'вкладка всегда есть');
});

test('панели: drawer, закладки, меню настроек и персонализация', async () => {
  const panels = await import('../public/js/panels.js');
  const doc = globalThis.window.document;
  const { state } = await import('../public/js/state.js');

  panels.openDrawer('bookmarks');
  assert.ok(doc.getElementById('drawer').classList.contains('open'));
  assert.match(doc.getElementById('drawerBody').textContent, /GitHub/);

  const { toggleBookmark } = await import('../public/js/chrome.js');
  const before = state.bookmarks.length;
  toggleBookmark('https://wikipedia.org', 'Wikipedia');
  assert.equal(state.bookmarks.length, before + 1);
  toggleBookmark('https://wikipedia.org', 'Wikipedia');
  assert.equal(state.bookmarks.length, before);

  panels.openSettings();
  assert.ok(doc.querySelector('.modal .settings'), 'модалка настроек открыта');
  assert.ok(doc.querySelectorAll('.settings .pane').length >= 5);
  const enginePane = [...doc.querySelectorAll('.pane')].find((p) => p.dataset.sec === 'engine');
  assert.match(enginePane.textContent, /Движок просмотра/);
  doc.querySelector('.modal-x').dispatchEvent(new globalThis.window.MouseEvent('click', { bubbles: true }));

  panels.openCustomize();
  assert.ok(doc.querySelector('.customize .cz-walls'), 'панель персонализации собрана');
  assert.ok(doc.querySelectorAll('#czTiles .cz-tile').length >= 1);
  doc.querySelector('.modal-x')?.dispatchEvent(new globalThis.window.MouseEvent('click', { bubbles: true }));

  panels.openHelp();
  assert.match(doc.querySelector('.modal-body').textContent, /Горячие клавиши/);
});

test('движок: загрузки, масштаб, внешний режим, сообщения из фрейма', async () => {
  const engine = await import('../public/js/engine.js');
  const { state, setSetting, get } = await import('../public/js/state.js');
  const doc = globalThis.window.document;

  engine.startDownload('https://example.com/files/tool.zip');
  assert.match(state.downloads[0].filename, /tool.zip/);
  assert.ok(calls.some((c) => c.path === '/api/downloads' && c.method === 'POST'));

  setSetting('browser.zoom', 1.2);
  engine.setZoom(1.2);
  const zoomedFrame = doc.querySelector('.frame.active') || doc.querySelector('.frame');
  assert.equal(get('browser.zoom'), 1.2);
  assert.equal(zoomedFrame.style.zoom, '1.2');

  setSetting('browser.engineMode', 'direct');
  assert.equal(engine.engineMode(), 'direct');
  setSetting('browser.engineMode', 'proxy');

  // сообщение из фрейма проходит только от нашего iframe
  const liveFrame = doc.querySelector('.frame');
  globalThis.window.postMessage(
    { __byazen: 1, type: 'navigate', payload: 'https://news.ycombinator.com/item?id=1' },
    'https://byazen.test',
  );
  await tick(40);
  const tab = state.tabs.find((t) => t.id === state.activeTabId);
  assert.notEqual(tab.url, 'https://news.ycombinator.com/item?id=1', 'чужое сообщение проигнорировано');
  assert.ok(liveFrame);
});

test('горячие клавиши и внутренние адреса', async () => {
  const app = await import('../public/js/app.js');
  const { state } = await import('../public/js/state.js');
  const doc = globalThis.window.document;
  const before = state.tabs.length;
  doc.dispatchEvent(new globalThis.window.KeyboardEvent('keydown', { key: 't', ctrlKey: true, bubbles: true }));
  assert.equal(state.tabs.length, before + 1, 'Ctrl+T открывает вкладку');

  app.focusAddress();
  assert.ok(['omninput', 'startInput'].includes(doc.activeElement.id), 'фокус в строке');

  const engine = await import('../public/js/engine.js');
  const tab = state.tabs.find((t) => t.id === state.activeTabId);
  engine.navigate(tab, 'byazen://newtab');
  assert.equal(doc.getElementById('app').dataset.surface, 'start', 'byazen://newtab → стартовая');
});

test('завершение: окно закрывается без висящих таймеров', async () => {
  assert.doesNotThrow(() => domRef.window.close());
});
