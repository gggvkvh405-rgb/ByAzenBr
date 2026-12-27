/** Центральный стейт ByAzen: настройки, вкладки, закладки, история, загрузки. */
import { api, mirror } from './api.js';

export const state = {
  ready: false,
  serverOnline: true,
  config: null,
  settings: {},
  tabs: [],
  activeTabId: null,
  bookmarks: [],
  history: [],
  downloads: [],
  tiles: [],
  surface: 'start', // start | page
};

const subs = new Set();

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export function emit(scope = 'all', detail) {
  for (const fn of subs) {
    try {
      fn(scope, detail, state);
    } catch (err) {
      console.error('[byazen] subscriber', err);
    }
  }
}

/** Мини-merge (глубина 2) — серверная логика продублирована намеренно, чтобы UI обновлялся мгновенно. */
export function deepMerge(base, patch) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function get(path, fallback) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), state.settings) ?? fallback;
}

let settingsTimer = null;
export function setSetting(path, value, { persist = true } = {}) {
  const [group, key] = path.split('.');
  if (!state.settings[group]) state.settings[group] = {};
  state.settings[group][key] = value;
  mirror.write({ settings: state.settings, tiles: state.tiles });
  emit('settings', path);
  if (!persist) return;
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => {
    api.saveSettings(state.settings).catch(() => {
      state.serverOnline = false;
    });
  }, 220);
}

let tabsTimer = null;
export function persistTabs(immediate = false) {
  mirror.write({ settings: state.settings, tiles: state.tiles });
  const run = () => {
    if (state.settings.privacy?.persistTabs === false) return;
    api.saveTabs(
      state.tabs.map((t) => ({
        id: t.id,
        url: t.url,
        title: t.title,
        stack: t.stack,
        stackIndex: t.stackIndex,
        createdAt: t.createdAt,
      })),
      state.activeTabId,
    ).catch(() => {});
  };
  if (immediate) return run();
  clearTimeout(tabsTimer);
  tabsTimer = setTimeout(run, 600);
}

export function activeTab() {
  return state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0] || null;
}

/** Загрузка: серверный стор → localStorage-зеркало → дефолты. */
export async function bootstrap() {
  const [config, serverState] = await Promise.all([
    api.config().catch(() => null),
    api.state().catch(() => null),
  ]);
  state.serverOnline = Boolean(serverState);
  state.config = config || fallbackConfig();

  const cached = mirror.read() || {};
  state.settings = deepMerge(config?.defaultSettings || {}, deepMerge(cached.settings || {}, serverState?.settings || {}));
  state.tiles = (serverState?.tiles && serverState.tiles.length ? serverState.tiles : null) || cached.tiles || config?.defaultTiles || [];

  if (serverState) {
    state.bookmarks = serverState.bookmarks || [];
    state.history = serverState.history || [];
    state.downloads = serverState.downloads || [];
    state.tabs = (serverState.tabs || []).map((t) => hydrateTab(t));
    state.activeTabId = serverState.activeTabId || state.tabs[0]?.id || null;
  }
  if (!state.tabs.length) state.tabs = [newTabObject()];
  if (!state.activeTabId) state.activeTabId = state.tabs[0].id;

  state.ready = true;
  emit('boot');
  return state;
}

export function newTabObject(patch = {}) {
  return {
    id: patch.id || `tab_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    url: 'byazen://newtab',
    title: 'Новая вкладка',
    favicon: '',
    stack: ['byazen://newtab'],
    stackIndex: 0,
    loading: false,
    createdAt: Date.now(),
    mode: 'proxy',
    ...patch,
  };
}

function hydrateTab(t) {
  return newTabObject({
    ...t,
    createdAt: Date.parse(t.createdAt) || Date.now(),
    stack: Array.isArray(t.stack) && t.stack.length ? t.stack : [t.url || 'byazen://newtab'],
    stackIndex: Number.isFinite(t.stackIndex) ? t.stackIndex : 0,
  });
}

function fallbackConfig() {
  return {
    searchEngines: [{ id: 'duckduckgo', label: 'DuckDuckGo', template: 'https://duckduckgo.com/?q={query}' }],
    wallpapers: [],
    themes: [{ id: 'midnight', label: 'Midnight' }],
    accents: [{ id: 'silver', label: 'Silver', value: '#e6e8ec' }],
    popular: [],
    defaultTiles: [],
    proxyPrefix: '/proxy/',
  };
}

export function engineFor(id) {
  return (state.config?.searchEngines || []).find((e) => e.id === id) || state.config?.searchEngines?.[0] || { template: 'https://duckduckgo.com/?q={query}' };
}
