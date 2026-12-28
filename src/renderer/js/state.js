/* ByAzen — persistent application state (settings, shortcuts, bookmarks, history). */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});

  BZ.SEARCH_ENGINES = {
    byazen: {
      name: 'ByAzen',
      home: 'byazen://search',
      search: 'byazen://search?q=%s',
      internal: true,
    },
    duckduckgo: {
      name: 'DuckDuckGo',
      home: 'https://duckduckgo.com',
      search: 'https://duckduckgo.com/?q=%s',
    },
    google: {
      name: 'Google',
      home: 'https://www.google.com',
      search: 'https://www.google.com/search?q=%s',
    },
    bing: {
      name: 'Bing',
      home: 'https://www.bing.com',
      search: 'https://www.bing.com/search?q=%s',
    },
    yandex: {
      name: 'Yandex',
      home: 'https://yandex.com',
      search: 'https://yandex.com/search/?text=%s',
    },
    brave: {
      name: 'Brave',
      home: 'https://search.brave.com',
      search: 'https://search.brave.com/search?q=%s',
    },
    startpage: {
      name: 'Startpage',
      home: 'https://www.startpage.com',
      search: 'https://www.startpage.com/sp/search?query=%s',
    },
  };

  BZ.INTERNAL_PAGES = {
    newtab: { title: 'New tab', url: 'byazen://newtab' },
    settings: { title: 'Settings', url: 'byazen://settings' },
    history: { title: 'History', url: 'byazen://history' },
    bookmarks: { title: 'Bookmarks', url: 'byazen://bookmarks' },
    downloads: { title: 'Downloads', url: 'byazen://downloads' },
    search: { title: 'Search', url: 'byazen://search' },
  };

  BZ.DEFAULT_SHORTCUTS = [
    { id: 'sc-video', name: 'Video', url: 'https://www.youtube.com', icon: 'video' },
    { id: 'sc-messenger', name: 'Messenger', url: 'https://web.telegram.org', icon: 'messenger' },
    { id: 'sc-social', name: 'Social', url: 'https://www.instagram.com', icon: 'globe' },
    { id: 'sc-code', name: 'Code', url: 'https://github.com', icon: 'code' },
    { id: 'sc-cloud', name: 'Cloud', url: 'https://drive.google.com', icon: 'cloud' },
  ];

  const DEFAULT_SETTINGS = {
    searchEngine: 'byazen',
    homepage: 'byazen://newtab',
    restoreSession: true,
    openSearchInNewTab: false,
    wallpaper: 'default',
    wallpaperImage: '',
    wallpaperDim: 32,
    stars: true,
    showClock: true,
    clock24h: true,
    showShortcuts: true,
    bookmarksBar: false,
    animations: true,
    girl: true,
    snow: true,
    snowIntensity: 1,
    language: 'auto',
  };

  const listeners = new Set();
  let saveTimer = null;

  const clone = (value) => JSON.parse(JSON.stringify(value));

  const state = {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    shortcuts: clone(BZ.DEFAULT_SHORTCUTS),
    bookmarks: [],
    history: [],
    session: { tabs: [], activeIndex: 0 },
  };

  const isPlainObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

  function hydrate(loaded) {
    if (!isPlainObject(loaded)) return;
    if (isPlainObject(loaded.settings)) {
      for (const [key, value] of Object.entries(loaded.settings)) {
        if (key in DEFAULT_SETTINGS) state.settings[key] = value;
      }
    }
    if (Array.isArray(loaded.shortcuts)) state.shortcuts = loaded.shortcuts.filter((s) => s && s.name);
    if (Array.isArray(loaded.bookmarks)) state.bookmarks = loaded.bookmarks.filter((b) => b && b.url);
    if (Array.isArray(loaded.history)) state.history = loaded.history.filter((h) => h && h.url);
    if (isPlainObject(loaded.session) && Array.isArray(loaded.session.tabs)) {
      state.session = {
        tabs: loaded.session.tabs.filter((t) => t && t.url).slice(0, 40),
        activeIndex: Number(loaded.session.activeIndex) || 0,
      };
    }
  }

  function emit(kind) {
    for (const listener of listeners) {
      try {
        listener(kind, state);
      } catch (error) {
        console.error('ByAzen: state listener failed', error);
      }
    }
  }

  function serialize() {
    return {
      version: 1,
      settings: state.settings,
      shortcuts: state.shortcuts,
      bookmarks: state.bookmarks,
      history: state.history,
      session: state.session,
    };
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      BZ.platform.writeState(serialize());
    }, 240);
  }

  function saveNow() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    return BZ.platform.writeState(serialize());
  }

  const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const store = {
    state,
    DEFAULT_SETTINGS,
    uid,

    async init() {
      hydrate(await BZ.platform.readState());
      BZ.platform.onExternalState((incoming) => {
        hydrate(incoming);
        emit('external');
      });
    },

    settings: () => state.settings,
    setSetting(key, value) {
      if (!(key in state.settings)) return;
      state.settings[key] = value;
      scheduleSave();
      emit('settings');
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    save: scheduleSave,
    saveNow,

    /* ------------------------------------------------------ shortcuts */
    setShortcuts(shortcuts) {
      state.shortcuts = shortcuts.slice(0, 12);
      scheduleSave();
      emit('shortcuts');
    },
    addShortcut(shortcut) {
      state.shortcuts.push({ id: uid('sc'), ...shortcut });
      scheduleSave();
      emit('shortcuts');
    },
    updateShortcut(id, patch) {
      const target = state.shortcuts.find((s) => s.id === id);
      if (!target) return;
      Object.assign(target, patch);
      scheduleSave();
      emit('shortcuts');
    },
    removeShortcut(id) {
      state.shortcuts = state.shortcuts.filter((s) => s.id !== id);
      scheduleSave();
      emit('shortcuts');
    },

    /* ------------------------------------------------------ bookmarks */
    isBookmarked(url) {
      const clean = url ? url.replace(/#.*$/, '') : '';
      return state.bookmarks.some((b) => b.url.replace(/#.*$/, '') === clean);
    },
    addBookmark({ url, title, favicon }) {
      if (!url || this.isBookmarked(url)) return null;
      const bookmark = {
        id: uid('bm'),
        url,
        title: title || url,
        favicon: favicon || '',
        addedAt: Date.now(),
      };
      state.bookmarks.unshift(bookmark);
      state.bookmarks = state.bookmarks.slice(0, 500);
      scheduleSave();
      emit('bookmarks');
      return bookmark;
    },
    removeBookmark(id) {
      state.bookmarks = state.bookmarks.filter((b) => b.id !== id);
      scheduleSave();
      emit('bookmarks');
    },
    removeBookmarkByUrl(url) {
      const clean = url ? url.replace(/#.*$/, '') : '';
      state.bookmarks = state.bookmarks.filter((b) => b.url.replace(/#.*$/, '') !== clean);
      scheduleSave();
      emit('bookmarks');
    },

    /* -------------------------------------------------------- history */
    addHistory({ url, title, favicon }) {
      if (!url || /^byazen:\/\//.test(url)) return;
      const newest = state.history[0];
      if (newest && newest.url === url && Date.now() - newest.visitedAt < 20000) {
        newest.title = title || newest.title;
        newest.visitedAt = Date.now();
        scheduleSave();
        return;
      }
      state.history.unshift({
        id: uid('h'),
        url,
        title: title || url,
        favicon: favicon || '',
        visitedAt: Date.now(),
      });
      state.history = state.history.slice(0, 2000);
      scheduleSave();
      emit('history');
    },
    removeHistory(id) {
      state.history = state.history.filter((h) => h.id !== id);
      scheduleSave();
      emit('history');
    },
    clearHistory() {
      state.history = [];
      scheduleSave();
      emit('history');
    },

    /* -------------------------------------------------------- session */
    saveSession(tabs, activeIndex) {
      state.session = {
        tabs: tabs.map((tab) => ({ url: tab.url, title: tab.title })).slice(0, 40),
        activeIndex,
      };
      scheduleSave();
    },

    resetSettings() {
      state.settings = { ...DEFAULT_SETTINGS };
      scheduleSave();
      emit('settings');
    },
  };

  BZ.store = store;
})();
