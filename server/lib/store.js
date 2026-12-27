import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, DEFAULT_TILES, mergeSettings } from './defaults.js';
import { id, nowIso } from './util.js';

const HISTORY_LIMIT = 2500;
const DOWNLOADS_LIMIT = 200;

function emptyState() {
  return {
    version: 1,
    settings: structuredClone(DEFAULT_SETTINGS),
    tabs: [{ id: id('tab'), url: 'byazen://newtab', title: 'Новая вкладка', stack: ['byazen://newtab'], stackIndex: 0, createdAt: nowIso() }],
    activeTab: null,
    bookmarks: [],
    history: [],
    downloads: [],
    tiles: structuredClone(DEFAULT_TILES),
    pinned: [],
    savedAt: nowIso(),
  };
}

/**
 * Простое JSON-хранилище состояния браузера (вкладки, история, закладки,
 * загрузки, настройки). Атомарная запись + дебаунс, чтобы не долбить диск.
 */
export function createStore(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let state = load();
  let timer = null;

  function load() {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      const base = emptyState();
      return {
        ...base,
        ...parsed,
        settings: mergeSettings(base.settings, parsed.settings || {}),
        tiles: Array.isArray(parsed.tiles) && parsed.tiles.length ? parsed.tiles : base.tiles,
      };
    } catch {
      return emptyState();
    }
  }

  function flush() {
    timer = null;
    const tmp = `${file}.tmp`;
    try {
      state.savedAt = nowIso();
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, file);
    } catch (err) {
      console.error('[store] запись не удалась:', err.message);
    }
  }

  function save() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 150);
  }

  const api = {
    all() {
      return state;
    },
    settings(patch) {
      if (patch === undefined) return state.settings;
      state.settings = mergeSettings(state.settings, patch);
      save();
      return state.settings;
    },
    setTabs(tabs, activeTab) {
      if (Array.isArray(tabs)) {
        state.tabs = tabs.slice(0, 80).map((t) => ({
          id: t.id || id('tab'),
          url: String(t.url || 'byazen://newtab').slice(0, 3000),
          title: String(t.title || 'ByAzen').slice(0, 300),
          stack: Array.isArray(t.stack) ? t.stack.slice(-60).map(String) : [String(t.url || 'byazen://newtab')],
          stackIndex: Number.isFinite(t.stackIndex) ? Math.max(0, Math.min(t.stackIndex, 59)) : 0,
          createdAt: t.createdAt || nowIso(),
        }));
      }
      if (activeTab) state.activeTab = activeTab;
      save();
      return { tabs: state.tabs, activeTab: state.activeTab };
    },
    setTiles(tiles) {
      if (Array.isArray(tiles)) state.tiles = tiles.slice(0, 24);
      save();
      return state.tiles;
    },
    addHistory(entry) {
      const url = String(entry.url || '').slice(0, 3000);
      if (!url || url.startsWith('byazen://')) return null;
      const title = String(entry.title || '').slice(0, 300) || url;
      const last = state.history[0];
      if (last && last.url === url && Date.now() - last.ts < 4000) {
        last.title = title;
        save();
        return last;
      }
      const item = { id: id('h'), url, title, ts: Date.now(), domain: domain(url) };
      state.history.unshift(item);
      state.history = dedupeByUrl(state.history).slice(0, HISTORY_LIMIT);
      save();
      return item;
    },
    searchHistory(q, limit = 200) {
      const needle = String(q || '').toLowerCase().trim();
      if (!needle) return state.history.slice(0, limit);
      return state.history
        .filter((h) => h.url.toLowerCase().includes(needle) || (h.title || '').toLowerCase().includes(needle))
        .slice(0, limit);
    },
    removeHistory(itemId) {
      state.history = state.history.filter((h) => h.id !== itemId);
      save();
      return state.history.length;
    },
    clearHistory() {
      state.history = [];
      save();
      return true;
    },
    addBookmark(entry) {
      const url = String(entry.url || '').slice(0, 3000);
      if (!url) throw new Error('url required');
      const existing = state.bookmarks.find((b) => b.url === url);
      if (existing) {
        existing.title = String(entry.title || existing.title).slice(0, 300);
        existing.group = entry.group || existing.group || 'Закладки';
        save();
        return existing;
      }
      const item = {
        id: id('b'),
        url,
        title: String(entry.title || url).slice(0, 300),
        group: entry.group || 'Закладки',
        favicon: entry.favicon || '',
        ts: Date.now(),
      };
      state.bookmarks.unshift(item);
      save();
      return item;
    },
    updateBookmark(bookmarkId, patch) {
      const b = state.bookmarks.find((x) => x.id === bookmarkId);
      if (!b) return null;
      Object.assign(b, patch, { id: b.id });
      save();
      return b;
    },
    removeBookmark(bookmarkId) {
      state.bookmarks = state.bookmarks.filter((b) => b.id !== bookmarkId);
      save();
      return state.bookmarks.length;
    },
    hasBookmark(url) {
      return Boolean(state.bookmarks.find((b) => b.url === url));
    },
    addDownload(entry) {
      const item = {
        id: id('d'),
        url: String(entry.url || '').slice(0, 3000),
        filename: String(entry.filename || 'download').slice(0, 200),
        bytes: Number(entry.bytes) || 0,
        mime: String(entry.mime || '').slice(0, 120),
        status: entry.status || 'done',
        ts: Date.now(),
      };
      state.downloads.unshift(item);
      state.downloads = state.downloads.slice(0, DOWNLOADS_LIMIT);
      save();
      return item;
    },
    removeDownload(dlId) {
      state.downloads = state.downloads.filter((d) => d.id !== dlId);
      save();
      return state.downloads.length;
    },
    clearDownloads() {
      state.downloads = [];
      save();
      return true;
    },
    wipe(what = 'all') {
      const keep = emptyState();
      if (what === 'all') {
        state = { ...keep, settings: state.settings, tiles: state.tiles };
      } else if (what === 'tabs') {
        state.tabs = keep.tabs;
        state.activeTab = null;
      } else if (what === 'bookmarks') {
        state.bookmarks = [];
      } else if (what === 'history') {
        state.history = [];
      } else if (what === 'downloads') {
        state.downloads = [];
      }
      save();
      return state;
    },
    flushNow() {
      if (timer) clearTimeout(timer);
      flush();
    },
  };

  return api;
}

function dedupeByUrl(list) {
  const seen = new Set();
  return list.filter((h) => {
    if (seen.has(h.url)) return false;
    seen.add(h.url);
    return true;
  });
}

function domain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}
