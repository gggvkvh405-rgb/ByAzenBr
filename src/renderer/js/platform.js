/* ByAzen — platform abstraction.
 *
 * The exact same UI runs in three places:
 *   • Electron  (window.byazen bridge from src/main/preload.js) — full browser
 *   • static web preview (no bridge) — everything except real window controls
 *
 * Every environment difference lives in this file.
 */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const bridge = window.byazen;
  const isElectron = Boolean(bridge && bridge.isElectron);
  const STORAGE_KEY = 'byazen.state.v1';

  const noop = () => {};
  const unsubscribe = () => {};

  const safeOpen = (url) => {
    if (!url) return;
    try {
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return;
      if (bridge && bridge.shell) bridge.shell.openExternal(parsed.toString());
      else window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
    } catch {
      /* ignore malformed URLs */
    }
  };

  BZ.platform = {
    isElectron,
    os: (bridge && bridge.platform) || 'web',

    /* ----------------------------------------------------------- state */
    async readState() {
      if (isElectron) {
        try {
          return await bridge.state.read();
        } catch (error) {
          console.warn('ByAzen: could not read state', error);
          return null;
        }
      }
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        console.warn('ByAzen: could not read local state', error);
        return null;
      }
    },

    async writeState(state) {
      if (isElectron) {
        try {
          await bridge.state.write(state);
        } catch (error) {
          console.warn('ByAzen: could not save state', error);
        }
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (error) {
        console.warn('ByAzen: local storage full', error);
      }
    },

    /** Changes made by another window (Electron only). */
    onExternalState(callback) {
      if (!isElectron) return unsubscribe;
      return bridge.state.onChanged(callback);
    },

    /* ---------------------------------------------------------- window */
    window: {
      minimize: () => (isElectron ? bridge.window.minimize() : noop()),
      maximize: () => (isElectron ? bridge.window.maximize() : noop()),
      close: () => (isElectron ? bridge.window.close() : noop()),
      newWindow: (url) => (isElectron ? bridge.window.newWindow(url) : window.open(url || 'about:blank', '_blank')),
      isMaximized: () => (isElectron ? bridge.window.isMaximized() : Promise.resolve(false)),
      onStateChange: (callback) => (isElectron ? bridge.window.onStateChange(callback) : unsubscribe),
    },

    openExternal: safeOpen,

    /* ------------------------------------------------------- downloads */
    downloads: {
      async list() {
        if (!isElectron) return [];
        try {
          return await bridge.downloads.list();
        } catch {
          return [];
        }
      },
      open: (id) => (isElectron ? bridge.downloads.open(id) : noop()),
      reveal: (id) => (isElectron ? bridge.downloads.reveal(id) : noop()),
      remove: (id) => (isElectron ? bridge.downloads.remove(id) : noop()),
      clear: () => (isElectron ? bridge.downloads.clear() : noop()),
      onChanged: (callback) => (isElectron ? bridge.downloads.onChanged(callback) : unsubscribe),
    },

    /* ------------------------------------------------------ web search */
    /**
     * ByAzen Search asks the main process for results (no CORS, no tracking
     * pixels). The static preview has no bridge, so it reports "unavailable"
     * and the page falls back to searching this device only.
     */
    async webSearch(query) {
      if (!isElectron || !bridge.search) return { ok: false, results: [], reason: 'preview' };
      try {
        return await bridge.search.web(query);
      } catch (error) {
        console.warn('ByAzen: search failed', error);
        return { ok: false, results: [], reason: 'network' };
      }
    },

    /* ------------------------------------------------------- app events */
    onOpenUrl: (callback) => (isElectron ? bridge.tabs.onOpenUrl(callback) : unsubscribe),
    onSearch: (callback) => (isElectron ? bridge.tabs.onSearch(callback) : unsubscribe),
    onShortcut: (callback) => (isElectron ? bridge.tabs.onShortcut(callback) : unsubscribe),

    async clearBrowsingData() {
      if (isElectron) {
        try {
          await bridge.app.clearData();
        } catch (error) {
          console.warn('ByAzen: clear data failed', error);
        }
      }
    },

    async info() {
      if (isElectron) {
        try {
          return await bridge.app.info();
        } catch {
          /* fall through */
        }
      }
      return { version: '1.1.0', platform: 'web', packaged: false };
    },

    quit: () => (isElectron ? bridge.app.quit() : noop()),
  };
})();
