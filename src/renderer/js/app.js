/* ByAzen — application shell: chrome, toolbar, menu, keyboard, startup. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, icon, toast, prettyUrl, favicon } = BZ.util;
  const isElectron = BZ.platform.isElectron;
  const isMac = /mac/i.test(BZ.platform.os);
  const t = (key, vars) => BZ.t(key, vars);

  const byId = (id) => document.getElementById(id);
  let peeked = false;
  let menuOpen = false;
  let lastDownloads = [];
  let knownDownloadStates = new Map();

  /* ------------------------------------------------------------- chrome */

  function chromeEl() {
    return byId('chrome');
  }

  function updateChrome() {
    const tab = BZ.nav.active();
    const hideable = BZ.tabs.count <= 1 && tab && tab.page === 'newtab';
    document.body.classList.toggle('chrome-hidden', Boolean(hideable) && !peeked);
    document.body.classList.toggle('chrome-peek', Boolean(hideable) && peeked);
    document.body.classList.toggle('has-bookmarks-bar', Boolean(BZ.store.settings().bookmarksBar));
  }

  function setPeek(value) {
    if (peeked === value) return;
    peeked = value;
    updateChrome();
  }

  function chromeContainsFocus() {
    const chrome = chromeEl();
    return Boolean(chrome && chrome.contains(document.activeElement));
  }

  function onTabsChanged() {
    updateChrome();
    syncToolbar();
    if (!findState.open) return;
    const tab = BZ.nav.active();
    if (!tab || tab.id !== findState.tabId || !tab.webview) closeFind();
  }

  /* ----------------------------------------------------------- toolbar */

  function syncAddressState(tab) {
    const state = byId('omniState');
    const star = byId('omniStar');
    if (!state || !star) return;

    if (!tab) {
      state.innerHTML = icon('search');
      star.disabled = true;
      star.innerHTML = icon('star');
      star.classList.remove('is-active');
      return;
    }

    if (tab.kind === 'internal') state.innerHTML = icon('sparkle');
    else if (/^https:/i.test(tab.url)) state.innerHTML = icon('lock');
    else state.innerHTML = icon('globe');

    const saved = tab.kind === 'web' && BZ.store.isBookmarked(tab.url);
    star.disabled = tab.kind !== 'web';
    star.innerHTML = icon(saved ? 'star-fill' : 'star');
    star.classList.toggle('is-active', saved);
    star.title = t(saved ? 'omni.bookmark.remove' : 'omni.bookmark.add');
  }

  function syncToolbar() {
    const tab = BZ.nav.active();
    const back = byId('navBack');
    const forward = byId('navForward');
    const reloadButton = byId('navReload');
    if (!back) return;

    back.disabled = !BZ.nav.canGoBack(tab);
    forward.disabled = !BZ.nav.canGoForward(tab);
    const loading = Boolean(tab && tab.loading);
    reloadButton.innerHTML = icon(loading ? 'stop' : 'reload');
    reloadButton.title = t(loading ? 'nav.stop.title' : 'nav.reload.title');

    if (tab && document.activeElement !== byId('omniInput')) {
      byId('omniInput').value = tab.page === 'newtab' ? '' : BZ.omnibox.displayUrl(tab);
    }
    syncAddressState(tab);
    updateChrome();
  }

  /* -------------------------------------------------------- bookmarks bar */

  function renderBookmarksBar() {
    const bar = byId('bookmarksBar');
    if (!bar) return;
    const show = Boolean(BZ.store.settings().bookmarksBar);
    bar.hidden = !show;
    document.body.classList.toggle('has-bookmarks-bar', show);
    if (!show) return;

    const bookmarks = BZ.store.state.bookmarks.slice(0, 24);
    bar.innerHTML = bookmarks.length
      ? bookmarks
          .map(
            (bookmark) => `<button class="bm-item" data-bm-url="${escapeHtml(bookmark.url)}" title="${escapeHtml(bookmark.title || bookmark.url)}">
              ${favicon(bookmark, 14)}
              <span class="bm-label">${escapeHtml(bookmark.title || prettyUrl(bookmark.url))}</span>
            </button>`,
          )
          .join('')
      : `<span class="bm-empty">${escapeHtml(t('bookmarksbar.empty', { mod: isMac ? '⌘' : 'Ctrl' }))}</span>`;

    bar.onclick = (event) => {
      const item = event.target.closest('[data-bm-url]');
      if (!item) return;
      BZ.nav.open(item.dataset.bmUrl, { newTab: event.metaKey || event.ctrlKey });
    };
  }

  function toggleBookmark() {
    const tab = BZ.nav.active();
    if (!tab || tab.kind !== 'web') {
      toast(t('toast.bookmark.needPage'), { icon: 'bookmark' });
      return;
    }
    if (BZ.store.isBookmarked(tab.url)) {
      BZ.store.removeBookmarkByUrl(tab.url);
      toast(t('toast.bookmark.removed'), { icon: 'trash' });
    } else {
      BZ.store.addBookmark({ url: tab.url, title: tab.title, favicon: tab.favicon });
      toast(t('toast.bookmark.added'), { icon: 'star' });
    }
    syncToolbar();
  }

  /* ------------------------------------------------------------- menu */

  const MENU_ITEMS = [
    { cmd: 'new-tab', label: 'menu.newtab', icon: 'plus', keys: isMac ? '⌘ T' : 'Ctrl+T' },
    { cmd: 'new-window', label: 'menu.newwindow', icon: 'external', keys: isMac ? '⌘ N' : 'Ctrl+N' },
    { sep: true },
    { cmd: 'history', label: 'menu.history', icon: 'history', keys: isMac ? '⌘ Y' : 'Ctrl+H' },
    { cmd: 'bookmarks', label: 'menu.bookmarks', icon: 'bookmark' },
    { cmd: 'downloads', label: 'menu.downloads', icon: 'download', keys: isMac ? '⌘ J' : 'Ctrl+J' },
    { sep: true },
    { cmd: 'toggle-bookmarks-bar', label: 'menu.bookmarksbar', icon: 'sliders', toggle: 'bookmarksBar' },
    { cmd: 'customize', label: 'menu.customize', icon: 'pencil' },
    { cmd: 'settings', label: 'menu.settings', icon: 'gear', keys: isMac ? '⌘ ,' : 'Ctrl+,' },
    { sep: true },
    { cmd: 'about', label: 'menu.about', icon: 'info' },
    ...(isElectron ? [{ sep: true }, { cmd: 'quit', label: 'menu.quit', icon: 'close' }] : []),
  ];

  function renderMenu() {
    const menu = byId('menu');
    const settings = BZ.store.settings();
    menu.innerHTML = MENU_ITEMS.map((item) => {
      if (item.sep) return '<div class="menu-sep"></div>';
      const checked = item.toggle && settings[item.toggle];
      return `<button class="menu-item" data-cmd="${item.cmd}" role="menuitem">
        <span class="menu-icon">${icon(item.icon)}</span>
        <span class="menu-label">${escapeHtml(t(item.label))}</span>
        ${checked ? `<span class="menu-check">${icon('check')}</span>` : ''}
        ${item.keys ? `<span class="menu-keys">${escapeHtml(item.keys)}</span>` : ''}
      </button>`;
    }).join('');
  }

  function positionMenu(anchor) {
    const menu = byId('menu');
    const rect = anchor.getBoundingClientRect();
    const width = 264;
    const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
    menu.style.width = `${width}px`;
    menu.style.left = `${left}px`;
    menu.style.top = `${Math.min(rect.bottom + 10, window.innerHeight - 420)}px`;
  }

  function toggleMenu(anchor) {
    const menu = byId('menu');
    menuOpen = !menuOpen;
    if (!menuOpen) {
      menu.hidden = true;
      return;
    }
    renderMenu();
    menu.hidden = false;
    const fallback =
      document.body.classList.contains('chrome-hidden') && byId('ntMenu') ? byId('ntMenu') : byId('btnMenu');
    positionMenu(anchor || fallback);
    menu.classList.add('is-open');
  }

  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    const menu = byId('menu');
    menu.classList.remove('is-open');
    menu.hidden = true;
  }

  const commands = {
    'new-tab': () => BZ.nav.create('byazen://newtab', { activate: true }),
    'new-window': () => BZ.platform.window.newWindow(),
    history: () => BZ.nav.open('byazen://history', { newTab: true }),
    bookmarks: () => BZ.nav.open('byazen://bookmarks', { newTab: true }),
    downloads: () => BZ.nav.open('byazen://downloads', { newTab: true }),
    settings: () => BZ.nav.open('byazen://settings', { newTab: true }),
    customize: () => BZ.customize.open(),
    about: () => {
      BZ.nav.open('byazen://settings', { newTab: true });
      toast(t('toast.about'), { icon: 'info' });
    },
    'toggle-bookmarks-bar': () => {
      const next = !BZ.store.settings().bookmarksBar;
      BZ.store.setSetting('bookmarksBar', next);
      renderBookmarksBar();
      toast(t(next ? 'toast.bar.shown' : 'toast.bar.hidden'), { icon: 'sliders' });
    },
    quit: () => BZ.platform.quit(),
  };

  function runCommand(name) {
    if (commands[name]) commands[name]();
    else if (name === 'tab-close') BZ.nav.closeActive();
    else if (name === 'tab-reopen') BZ.nav.reopenClosed();
    else if (name === 'tab-next') BZ.nav.next(1);
    else if (name === 'tab-prev') BZ.nav.next(-1);
    else if (name === 'nav-back') BZ.nav.back();
    else if (name === 'nav-forward') BZ.nav.forward();
    else if (name === 'nav-reload') BZ.nav.reload();
    else if (name === 'focus-address') BZ.omnibox.focus();
    else if (name === 'bookmark-toggle') toggleBookmark();
  }

  /* --------------------------------------------------------- window chrome */

  function renderWindowControls() {
    document.querySelectorAll('[data-win-controls]').forEach((host) => {
      host.innerHTML = `
        <button class="win-btn" data-win="minimize" aria-label="${escapeHtml(t('win.minimize'))}" title="${escapeHtml(t('win.minimize'))}">${icon('min')}</button>
        <button class="win-btn" data-win="maximize" aria-label="${escapeHtml(t('win.maximize'))}" title="${escapeHtml(t('win.maximize'))}">${icon('max')}</button>
        <button class="win-btn win-btn--close" data-win="close" aria-label="${escapeHtml(t('win.close'))}" title="${escapeHtml(t('win.close'))}">${icon('close')}</button>`;
      host.hidden = !isElectron;
    });
  }

  let maximized = false;
  function applyMaximized(value) {
    maximized = value;
    document.body.classList.toggle('is-maximized', value);
    document.querySelectorAll('[data-win="maximize"]').forEach((button) => {
      button.innerHTML = icon(value ? 'restore' : 'max');
      button.title = t(value ? 'win.restore' : 'win.maximize');
    });
  }

  function wireWindowControls() {
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-win]');
      if (!button) return;
      const action = button.dataset.win;
      if (action === 'minimize') BZ.platform.window.minimize();
      else if (action === 'maximize') {
        BZ.platform.window.maximize();
        if (!isElectron) applyMaximized(!maximized);
      } else if (action === 'close') BZ.platform.window.close();
    });

    document.querySelectorAll('[data-drag]').forEach((node) => {
      node.addEventListener('dblclick', (event) => {
        if (event.target.closest('button, input, a, select')) return;
        BZ.platform.window.maximize();
        if (!isElectron) applyMaximized(!maximized);
      });
    });

    BZ.platform.window.onStateChange((state) => applyMaximized(Boolean(state && state.maximized)));
    BZ.platform.window.isMaximized().then((value) => applyMaximized(Boolean(value)));
  }

  /* --------------------------------------------------------------- wiring */

  function refreshLanguage() {
    BZ.i18n.applyDom(document);
    renderWindowControls();
    renderBookmarksBar();
    syncToolbar();
  }

  function bindToolbar() {
    byId('navBack').innerHTML = icon('back');
    byId('navForward').innerHTML = icon('forward');
    byId('navReload').innerHTML = icon('reload');
    byId('navHome').innerHTML = icon('home');
    byId('omniState').innerHTML = icon('search');
    byId('omniStar').innerHTML = icon('star');
    byId('btnDownloads').innerHTML = icon('download');
    byId('btnMenu').innerHTML = icon('menu');
    byId('tabNew').innerHTML = icon('plus');
    byId('drawerClose').innerHTML = icon('close');

    byId('navBack').addEventListener('click', () => BZ.nav.back());
    byId('navForward').addEventListener('click', () => BZ.nav.forward());
    byId('navReload').addEventListener('click', () => {
      const tab = BZ.nav.active();
      if (tab && tab.loading) BZ.nav.stop();
      else BZ.nav.reload();
    });
    byId('navHome').addEventListener('click', () => BZ.nav.home());
    byId('omniStar').addEventListener('click', toggleBookmark);
    byId('tabNew').addEventListener('click', () => {
      BZ.nav.create('byazen://newtab', { activate: true });
      setTimeout(() => BZ.omnibox.focus(), 60);
    });
    byId('btnDownloads').addEventListener('click', () => BZ.nav.open('byazen://downloads', { newTab: true }));
    byId('btnMenu').addEventListener('click', (event) => {
      event.stopPropagation();
      toggleMenu(byId('btnMenu'));
    });

    byId('menu').addEventListener('click', (event) => {
      const item = event.target.closest('[data-cmd]');
      if (!item) return;
      closeMenu();
      runCommand(item.dataset.cmd);
    });

    document.addEventListener('click', (event) => {
      if (!menuOpen) return;
      if (event.target.closest('#menu') || event.target.closest('#btnMenu') || event.target.closest('#ntMenu')) return;
      closeMenu();
    });

    BZ.omnibox.attach(byId('omniInput'), byId('omniForm'));
    BZ.omnibox.attach(byId('ntInput'), byId('ntForm'));

    byId('omniInput').addEventListener('focus', () => setPeek(true));
    byId('omniInput').addEventListener('blur', () => {
      if (BZ.omnibox.suggest.node) BZ.omnibox.suggest.close();
      BZ.omnibox.syncFromActive();
    });
  }

  function bindPeek() {
    if (!isElectron && window.innerWidth < 720) return;
    document.addEventListener('mousemove', (event) => {
      const chrome = chromeEl();
      if (!chrome) return;
      if (!peeked) {
        if (event.clientY <= 10) setPeek(true);
        return;
      }
      if (chromeContainsFocus()) return;
      if (menuOpen || BZ.customize.isOpen()) return;
      const rect = chrome.getBoundingClientRect();
      if (event.clientY > rect.bottom + 26) setPeek(false);
    });

    chromeEl().addEventListener('mouseleave', () => {
      if (menuOpen || BZ.customize.isOpen() || chromeContainsFocus()) return;
      setTimeout(() => {
        if (!chromeContainsFocus() && !menuOpen) setPeek(false);
      }, 320);
    });

    chromeEl().addEventListener('focusin', () => setPeek(true));
  }

  function bindKeyboard() {
    document.addEventListener('keydown', (event) => {
      const mod = isMac ? event.metaKey : event.ctrlKey;
      const key = event.key.toLowerCase();
      const typingInField = event.target.matches('input, textarea, select, [contenteditable="true"]');

      if (event.key === 'Escape') {
        if (findState.open) {
          closeFind();
          return;
        }
        if (menuOpen) {
          closeMenu();
          return;
        }
        if (BZ.customize.isOpen()) {
          BZ.customize.close();
          return;
        }
        const suggest = BZ.omnibox.suggest;
        if (suggest.node && !suggest.node.hidden) suggest.close();
        return;
      }

      if (mod && event.shiftKey && key === 't') {
        event.preventDefault();
        BZ.nav.reopenClosed();
        return;
      }
      if (mod && key === 't') {
        event.preventDefault();
        BZ.nav.create('byazen://newtab', { activate: true });
        setTimeout(() => BZ.omnibox.focus(), 60);
        return;
      }
      if (mod && key === 'n' && !event.shiftKey) {
        event.preventDefault();
        runCommand('new-window');
        return;
      }
      if (mod && key === 'w') {
        event.preventDefault();
        BZ.nav.closeActive();
        return;
      }
      if (mod && key === 'l') {
        event.preventDefault();
        BZ.omnibox.focus();
        return;
      }
      if (mod && key === 'd') {
        event.preventDefault();
        toggleBookmark();
        return;
      }
      if (mod && key === 'r') {
        event.preventDefault();
        BZ.nav.reload();
        return;
      }
      if (mod && key === 'h') {
        event.preventDefault();
        BZ.nav.open('byazen://history', { newTab: true });
        return;
      }
      if (mod && key === 'j') {
        event.preventDefault();
        BZ.nav.open('byazen://downloads', { newTab: true });
        return;
      }
      if (mod && key === ',') {
        event.preventDefault();
        BZ.nav.open('byazen://settings', { newTab: true });
        return;
      }
      if (mod && event.shiftKey && key === 'b') {
        event.preventDefault();
        runCommand('toggle-bookmarks-bar');
        return;
      }
      if (event.ctrlKey && event.key === 'Tab') {
        event.preventDefault();
        BZ.nav.next(event.shiftKey ? -1 : 1);
        return;
      }
      if (mod && /^[1-9]$/.test(key)) {
        event.preventDefault();
        BZ.nav.activateIndex(Number(key) - 1);
        return;
      }
      if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        BZ.nav.back();
        return;
      }
      if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault();
        BZ.nav.forward();
        return;
      }
      if (event.key === 'F5') {
        event.preventDefault();
        BZ.nav.reload();
        return;
      }
      if (mod && key === 'f') {
        event.preventDefault();
        openFind();
        return;
      }
      if (event.key === 'F3') {
        event.preventDefault();
        runFind(!event.shiftKey, true);
        return;
      }
      if (!typingInField && event.key === 'F6') {
        event.preventDefault();
        BZ.omnibox.focus();
      }
    });
  }

  /* ----------------------------------------------------------- find in page */

  const findState = { open: false, bound: new WeakSet() };

  const findBar = () => byId('findbar');

  function ensureFindListener(webview) {
    if (!webview || findState.bound.has(webview)) return;
    findState.bound.add(webview);
    webview.addEventListener('found-in-page', (event) => {
      const result = event.result || {};
      const count = byId('findCount');
      if (!count) return;
      if (!result.matches) count.textContent = '0/0';
      else count.textContent = `${result.activeMatchOrdinal || 0}/${result.matches}`;
    });
  }

  function openFind() {
    const tab = BZ.nav.active();
    if (!tab || tab.kind !== 'web' || !tab.webview) {
      toast(t(BZ.platform.isElectron ? 'toast.find.needPage' : 'toast.find.preview'), { icon: 'search' });
      return;
    }
    ensureFindListener(tab.webview);
    findState.open = true;
    findState.tabId = tab.id;
    findBar().hidden = false;
    const input = byId('findInput');
    input.focus();
    input.select();
  }

  function closeFind() {
    const tab = BZ.nav.active();
    if (tab && tab.webview) {
      try {
        tab.webview.stopFindInPage('clearSelection');
      } catch {
        /* ignore */
      }
    }
    findState.open = false;
    findBar().hidden = true;
    const count = byId('findCount');
    if (count) count.textContent = '';
  }

  function runFind(forward = true, findNext = false) {
    const tab = BZ.nav.active();
    const query = byId('findInput').value;
    if (!tab || !tab.webview || !query) return;
    ensureFindListener(tab.webview);
    try {
      tab.webview.findInPage(query, { forward, findNext });
    } catch {
      /* not ready yet */
    }
  }

  function bindFind() {
    byId('findIcon').innerHTML = icon('search');
    byId('findPrev').innerHTML = icon('chevron-up');
    byId('findNext').innerHTML = icon('chevron-down');
    byId('findClose').innerHTML = icon('close');

    const input = byId('findInput');
    input.addEventListener('input', () => runFind(true, false));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        runFind(!event.shiftKey, true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeFind();
      }
    });
    byId('findNext').addEventListener('click', () => runFind(true, true));
    byId('findPrev').addEventListener('click', () => runFind(false, true));
    byId('findClose').addEventListener('click', closeFind);
  }

  /* ------------------------------------------------------------- downloads */

  function updateDownloads(list) {
    lastDownloads = list;
    const button = byId('btnDownloads');
    if (!button) return;
    const active = list.filter((item) => item.state === 'progressing' || item.state === 'started');
    button.classList.toggle('has-badge', active.length > 0);
    button.title = active.length ? BZ.tn('downloads.progress', active.length) : t('downloads.title');

    for (const item of list) {
      const previous = knownDownloadStates.get(item.id);
      if (previous && previous !== 'completed' && item.state === 'completed') {
        toast(t('toast.downloaded', { name: item.filename }), {
          icon: 'download',
          action: { label: t('toast.show'), onClick: () => BZ.platform.downloads.reveal(item.id) },
        });
      }
      knownDownloadStates.set(item.id, item.state);
    }
  }

  /* --------------------------------------------------------------- startup */

  function restoreSession() {
    const settings = BZ.store.settings();
    const session = BZ.store.state.session;
    const tabs = session && Array.isArray(session.tabs) ? session.tabs : [];
    const worthwhile = tabs.length > 0 && !(tabs.length === 1 && tabs[0].url === 'byazen://newtab');

    if (settings.restoreSession && worthwhile) {
      tabs.forEach((entry) => BZ.nav.create(entry.url, { activate: false }));
      const index = Math.min(Math.max(0, Number(session.activeIndex) || 0), BZ.tabs.count - 1);
      BZ.nav.activate(BZ.tabs.list()[index].id);
      return;
    }
    BZ.nav.create('byazen://newtab', { activate: true });
  }

  async function init() {
    BZ.mountSprite();
    BZ.refreshMarks(document);
    document.body.classList.add(isElectron ? 'is-electron' : 'is-web');
    if (isMac) document.body.classList.add('is-mac');

    await BZ.store.init();

    renderWindowControls();
    bindToolbar();
    bindPeek();
    bindKeyboard();
    bindFind();
    wireWindowControls();

    BZ.newtab.init();
    refreshLanguage();
    BZ.store.subscribe((kind) => {
      if (kind === 'bookmarks' || kind === 'external') {
        renderBookmarksBar();
        syncAddressState(BZ.nav.active());
      }
      if (kind === 'settings' || kind === 'external') {
        refreshLanguage();
        if (menuOpen) renderMenu();
      }
    });

    BZ.tabs.onChange(() => {
      onTabsChanged();
    });

    restoreSession();
    renderBookmarksBar();
    syncToolbar();

    updateDownloads((await BZ.platform.downloads.list()) || []);
    BZ.platform.downloads.onChanged((list) => updateDownloads(list));

    BZ.platform.onOpenUrl((url) => {
      if (url) BZ.nav.open(url, { newTab: true });
    });

    BZ.platform.onSearch((text) => {
      if (text) BZ.nav.open(text, { newTab: true });
    });

    BZ.platform.onShortcut((action) => {
      const map = {
        'tab:new': () => BZ.nav.create('byazen://newtab', { activate: true }),
        'tab:close': () => BZ.nav.closeActive(),
        'tab:reopen': () => BZ.nav.reopenClosed(),
        'tab:next': () => BZ.nav.next(1),
        'tab:prev': () => BZ.nav.next(-1),
        'nav:back': () => BZ.nav.back(),
        'nav:forward': () => BZ.nav.forward(),
        'nav:reload': () => BZ.nav.reload(),
        'focus:address': () => BZ.omnibox.focus(),
        'bookmark:add': () => toggleBookmark(),
        'page:history': () => BZ.nav.open('byazen://history', { newTab: true }),
        'page:downloads': () => BZ.nav.open('byazen://downloads', { newTab: true }),
        'page:settings': () => BZ.nav.open('byazen://settings', { newTab: true }),
        'bookmarks-bar:toggle': () => runCommand('toggle-bookmarks-bar'),
        'window:new': () => BZ.platform.window.newWindow(),
        'find:open': () => openFind(),
        'overlay:close': () => {
          closeMenu();
          BZ.customize.close();
        },
      };
      if (action && action.startsWith('tab:index:')) {
        BZ.nav.activateIndex(Number(action.split(':')[2]));
        return;
      }
      if (map[action]) map[action]();
    });

    window.addEventListener('beforeunload', () => {
      BZ.store.saveNow();
    });

    // Clicking the empty new tab area drops focus from the address bar.
    byId('newtab').addEventListener('mousedown', (event) => {
      if (event.target.closest('button, input, a, form, .clock')) return;
      const active = document.activeElement;
      if (active && active.tagName === 'INPUT') active.blur();
      BZ.omnibox.suggest.close();
    });

    setTimeout(() => BZ.omnibox.focus(true), 120);
  }

  BZ.app = {
    init,
    runCommand,
    onTabsChanged,
    syncToolbar,
    syncAddressState,
    renderBookmarksBar,
    toggleMenu,
    closeMenu,
    setPeek,
    peekChrome: (value) => setPeek(value !== false),
    get maximized() {
      return maximized;
    },
    get downloads() {
      return lastDownloads;
    },
  };

  window.addEventListener('DOMContentLoaded', () => {
    init().catch((error) => {
      console.error('ByAzen failed to start', error);
      document.body.innerHTML = `<div class="fatal">ByAzen could not start.<pre>${escapeHtml(String(error && error.message ? error.message : error))}</pre></div>`;
    });
  });
})();
