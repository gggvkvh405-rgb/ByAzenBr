/* ByAzen — tab model, views (webview / iframe) and navigation. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, prettyUrl, favicon, toast, hostOf } = BZ.util;
  const icon = (...args) => BZ.icon(...args);
  const isElectron = BZ.platform.isElectron;
  const t = (key, vars) => BZ.t(key, vars);
  const PAGE_TITLES = {
    newtab: 'tab.untitled',
    settings: 'page.settings.title',
    history: 'page.history.title',
    bookmarks: 'page.bookmarks.title',
    downloads: 'page.downloads.title',
    search: 'search.title',
  };

  const tabs = [];
  let activeId = null;
  let counter = 0;
  const closedStack = [];
  const listeners = new Set();

  const viewsEl = () => document.getElementById('views');
  const tabsEl = () => document.getElementById('tabs');

  const active = () => tabs.find((tab) => tab.id === activeId) || null;
  const find = (id) => tabs.find((tab) => tab.id === id) || null;

  const notify = () => listeners.forEach((listener) => listener());
  const saveSession = BZ.util.debounce(() => {
    BZ.store.saveSession(tabs, Math.max(0, tabs.findIndex((tab) => tab.id === activeId)));
  }, 500);

  function pageTitle(page) {
    const key = PAGE_TITLES[page];
    if (key) return t(key);
    return (BZ.INTERNAL_PAGES[page] && BZ.INTERNAL_PAGES[page].title) || 'ByAzen';
  }

  /* ------------------------------------------------------------ web content */

  function attachWebviewEvents(tab, webview) {
    const setLoading = (loading) => {
      if (tab.loading === loading) return;
      tab.loading = loading;
      render();
      if (loading) {
        clearTimeout(tab.loadTimer);
        tab.loadTimer = setTimeout(() => {
          tab.loading = false;
          render();
        }, 25000);
      } else {
        clearTimeout(tab.loadTimer);
      }
    };

    webview.addEventListener('did-start-loading', () => {
      setLoading(true);
      clearError(tab);
    });
    webview.addEventListener('did-stop-loading', () => {
      setLoading(false);
      if (tab.url && !tab.failed) {
        BZ.store.addHistory({ url: tab.url, title: tab.title, favicon: tab.favicon });
      }
    });
    webview.addEventListener('did-start-navigation', (event) => {
      if (event.isMainFrame && !event.isSameDocument) tab.failed = false;
    });
    webview.addEventListener('did-navigate', (event) => {
      tab.url = event.url;
      tab.failed = false;
      if (tab.id === activeId) {
        BZ.omnibox.syncFromActive();
        BZ.app.syncToolbar();
      }
    });
    webview.addEventListener('did-navigate-in-page', (event) => {
      if (!event.isMainFrame) return;
      tab.url = event.url;
      if (tab.id === activeId) BZ.omnibox.syncFromActive();
    });
    webview.addEventListener('page-title-updated', (event) => {
      tab.title = event.title || prettyUrl(tab.url);
      render();
    });
    webview.addEventListener('page-favicon-updated', (event) => {
      if (event.favicons && event.favicons.length) {
        tab.favicon = event.favicons[0];
        render();
      }
    });
    webview.addEventListener('did-fail-load', (event) => {
      if (event.errorCode === -3) return; // user aborted
      tab.failed = true;
      setLoading(false);
      showError(tab, event.errorCode, event.errorDescription, event.validatedURL || tab.url);
    });
    webview.addEventListener('render-process-gone', () => {
      showError(tab, 0, t('error.crashed'), tab.url);
    });
    webview.addEventListener('dom-ready', () => {
      try {
        webview.setZoomFactor(1);
      } catch {
        /* ignore */
      }
    });
  }

  function showError(tab, code, description, url) {
    clearError(tab);
    const overlay = document.createElement('div');
    overlay.className = 'error-page';
    overlay.innerHTML = `
      <div class="error-card">
        <div class="error-mark">${BZ.mark('')}</div>
        <h2>${escapeHtml(t('error.title'))}</h2>
        <p>${escapeHtml(description || t('error.body'))}</p>
        <p class="error-url">${escapeHtml(url || '')}</p>
        <div class="error-actions">
          <button class="btn btn--primary" data-retry>${icon('reload')} ${escapeHtml(t('error.retry'))}</button>
          <button class="btn btn--ghost" data-home>${icon('home')} ${escapeHtml(t('error.home'))}</button>
        </div>
        ${code ? `<div class="error-code">${escapeHtml(t('error.code', { code }))}</div>` : ''}
      </div>`;
    overlay.querySelector('[data-retry]').addEventListener('click', () => reload(tab));
    overlay.querySelector('[data-home]').addEventListener('click', () => open('byazen://newtab', { newTab: true }));
    tab.view.appendChild(overlay);
    tab.errorOverlay = overlay;
    render();
  }

  function clearError(tab) {
    if (tab.errorOverlay) {
      tab.errorOverlay.remove();
      tab.errorOverlay = null;
    }
  }

  function syncWebviewSize(tab = active()) {
    const webview = tab && tab.webview;
    if (!webview || !tab.view) return;
    const width = tab.view.clientWidth;
    const height = tab.view.clientHeight;
    if (width > 0 && height > 0) {
      webview.style.width = `${width}px`;
      webview.style.height = `${height}px`;
    }
  }

  function observeWebviewSize(tab) {
    if (tab.resizeObserver) tab.resizeObserver.disconnect();
    if (typeof ResizeObserver === 'undefined') return;
    tab.resizeObserver = new ResizeObserver(() => syncWebviewSize(tab));
    tab.resizeObserver.observe(tab.view);
  }

  function createWebContent(tab, url) {
    if (tab.resizeObserver) {
      tab.resizeObserver.disconnect();
      tab.resizeObserver = null;
    }
    if (isElectron) {
      const webview = document.createElement('webview');
      webview.className = 'webview';
      webview.setAttribute('allowpopups', '');
      webview.setAttribute('src', url);
      tab.webview = webview;
      tab.view.appendChild(webview);
      attachWebviewEvents(tab, webview);
      observeWebviewSize(tab);
      syncWebviewSize(tab);
      return;
    }

    // Browser preview: embed the page in an iframe and be honest about it.
    tab.view.classList.add('view--embed');
    const bar = document.createElement('div');
    bar.className = 'embed-bar';
    bar.innerHTML = `<span class="embed-dot"></span><span>${escapeHtml(t('embed.note'))}</span>
      <button class="btn btn--ghost btn--sm" data-external>${icon('external')} ${escapeHtml(t('embed.open'))}</button>`;
    bar.querySelector('[data-external]').addEventListener('click', () => BZ.platform.openExternal(tab.url));
    tab.view.appendChild(bar);

    const frame = document.createElement('iframe');
    frame.className = 'frame';
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('allow', 'clipboard-write; fullscreen; autoplay; encrypted-media; picture-in-picture');
    frame.src = url;
    tab.frame = frame;
    tab.view.appendChild(frame);

    tab.loading = true;
    frame.addEventListener('load', () => {
      tab.loading = false;
      tab.title = tab.title && tab.title !== prettyUrl(tab.url) ? tab.title : prettyUrl(url);
      BZ.store.addHistory({ url: tab.url, title: tab.title, favicon: tab.favicon });
      render();
    });
  }

  /* ------------------------------------------------------------- load / nav */

  function teardown(tab) {
    clearError(tab);
    if (tab.resizeObserver) {
      tab.resizeObserver.disconnect();
      tab.resizeObserver = null;
    }
    tab.pendingUrl = '';
    tab.view.classList.remove('view--embed');
    if (tab.webview) {
      try {
        tab.webview.remove();
      } catch {
        /* ignore */
      }
      tab.webview = null;
    }
    if (tab.frame) {
      tab.frame.remove();
      tab.frame = null;
    }
    if (tab.entry) {
      BZ.pages.unmount(tab.entry);
      tab.entry = null;
    }
    tab.view.innerHTML = '';
    tab.stack = [];
    tab.stackIndex = -1;
    tab.loading = false;
    tab.failed = false;
  }

  function load(tab, route) {
    teardown(tab);

    if (route.kind === 'internal') {
      tab.kind = 'internal';
      tab.page = route.page;
      tab.url = route.url;
      tab.query = route.query || '';
      tab.title = route.query && route.page === 'search' ? `${route.query} — ${t('search.title')}` : pageTitle(route.page);
      tab.favicon = '';
      if (route.page !== 'newtab') {
        const wrap = document.createElement('div');
        wrap.className = 'internal';
        tab.view.appendChild(wrap);
        tab.entry = BZ.pages.mount(route.page, wrap, tab);
      }
    } else {
      tab.kind = 'web';
      tab.page = '';
      tab.url = route.url;
      tab.title = prettyUrl(route.url);
      tab.favicon = '';
      tab.embedBar = null;
      // A <webview> created in a display:none tab can keep Electron's
      // default 150px-high guest size after the tab is shown, leaving a
      // blank strip at the top and an unpainted page below. Create it
      // only once this tab is active; activate() picks up pendingUrl.
      // Navigating the already-active tab still loads immediately.
      if (tab.id === activeId) {
        tab.pendingUrl = '';
        createWebContent(tab, route.url);
        BZ.store.addHistory({ url: tab.url, title: tab.title, favicon: '' });
      } else {
        tab.pendingUrl = route.url;
      }
    }

    if (tab.id === activeId) {
      BZ.omnibox.syncFromActive();
    }
    render();
  }

  function navigate(tab, routeInput) {
    const route = typeof routeInput === 'string' ? BZ.omnibox.parse(routeInput) : routeInput;
    if (!tab) return null;
    if (route.kind === 'web' && tab.kind === 'web' && tab.webview) {
      clearError(tab);
      try {
        tab.webview.loadURL(route.url);
        tab.url = route.url;
        tab.title = prettyUrl(route.url);
        tab.loading = true;
        if (tab.stack[tab.stackIndex] !== route.url) {
          tab.stack = tab.stack.slice(0, tab.stackIndex + 1);
          tab.stack.push(route.url);
          tab.stackIndex = tab.stack.length - 1;
        }
        render();
        return tab;
      } catch {
        /* fall through and rebuild */
      }
    }
    load(tab, route);
    return tab;
  }

  /* ---------------------------------------------------------------- toolbar */

  function canGoBack(tab = active()) {
    if (!tab || tab.kind !== 'web') return false;
    if (tab.webview) {
      try {
        return tab.webview.canGoBack();
      } catch {
        return false;
      }
    }
    return tab.stackIndex > 0;
  }

  function canGoForward(tab = active()) {
    if (!tab || tab.kind !== 'web') return false;
    if (tab.webview) {
      try {
        return tab.webview.canGoForward();
      } catch {
        return false;
      }
    }
    return tab.stackIndex >= 0 && tab.stackIndex < tab.stack.length - 1;
  }

  function back() {
    const tab = active();
    if (!canGoBack(tab)) return;
    if (tab.webview) tab.webview.goBack();
    else if (tab.stackIndex > 0) {
      tab.stackIndex -= 1;
      tab.frame.src = tab.stack[tab.stackIndex];
      tab.url = tab.stack[tab.stackIndex];
      BZ.omnibox.syncFromActive();
      render();
    }
  }

  function forward() {
    const tab = active();
    if (!canGoForward(tab)) return;
    if (tab.webview) tab.webview.goForward();
    else if (tab.stackIndex < tab.stack.length - 1) {
      tab.stackIndex += 1;
      tab.frame.src = tab.stack[tab.stackIndex];
      tab.url = tab.stack[tab.stackIndex];
      BZ.omnibox.syncFromActive();
      render();
    }
  }

  function reload(tab = active()) {
    if (!tab) return;
    if (tab.kind === 'internal') {
      if (tab.page === 'newtab') {
        BZ.newtab.refresh();
      } else if (tab.entry) {
        BZ.pages.unmount(tab.entry);
        const wrap = document.createElement('div');
        wrap.className = 'internal';
        tab.view.innerHTML = '';
        tab.view.appendChild(wrap);
        tab.entry = BZ.pages.mount(tab.page, wrap, tab);
      }
      return;
    }
    clearError(tab);
    if (tab.pendingUrl) {
      const pendingUrl = tab.pendingUrl;
      tab.pendingUrl = '';
      createWebContent(tab, pendingUrl);
      render();
      return;
    }
    tab.failed = false;
    tab.loading = true;
    if (tab.webview) {
      try {
        tab.webview.reload();
      } catch {
        /* ignore */
      }
    } else if (tab.frame) {
      tab.frame.src = tab.url;
    }
    render();
  }

  function stop() {
    const tab = active();
    if (!tab) return;
    if (tab.webview) {
      try {
        tab.webview.stop();
      } catch {
        /* ignore */
      }
    }
    tab.loading = false;
    render();
  }

  /* -------------------------------------------------------------- tab list */

  function tabIconMarkup(tab) {
    if (tab.loading) return '<span class="spinner" aria-hidden="true"></span>';
    if (tab.kind === 'internal') {
      const map = {
        newtab: 'sparkle',
        settings: 'gear',
        history: 'history',
        bookmarks: 'bookmark',
        downloads: 'download',
        search: 'search',
      };
      return `<span class="favicon favicon--glyph">${icon(map[tab.page] || 'globe')}</span>`;
    }
    return favicon({ title: tab.title, url: tab.url, favicon: tab.favicon }, 16);
  }

  function tabHTML(tab) {
    const isActive = tab.id === activeId;
    return `<div class="tab${isActive ? ' is-active' : ''}${tab.loading ? ' is-loading' : ''}" role="tab" aria-selected="${isActive}" data-id="${tab.id}" title="${escapeHtml(tab.title || tab.url)}">
      <span class="tab-icon">${tabIconMarkup(tab)}</span>
      <span class="tab-label">${escapeHtml(tab.title || prettyUrl(tab.url) || t('tab.untitled'))}</span>
      <button class="tab-close" data-close="${tab.id}" aria-label="${escapeHtml(t('tab.close'))}" title="${escapeHtml(t('tab.close'))}">${icon('close')}</button>
    </div>`;
  }

  function render() {
    const strip = tabsEl();
    if (strip) {
      strip.innerHTML = tabs.map(tabHTML).join('');
      const activeNode = strip.querySelector('.tab.is-active');
      if (activeNode) activeNode.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    for (const tab of tabs) {
      tab.view.classList.toggle('is-active', tab.id === activeId);
    }

    const current = active();
    document.body.classList.toggle('is-newtab', Boolean(current && current.page === 'newtab'));
    document.title = current ? `${current.title || 'ByAzen'} — ByAzen` : 'ByAzen';

    if (BZ.app && BZ.app.onTabsChanged) BZ.app.onTabsChanged();
    notify();
    saveSession();
  }

  /* ------------------------------------------------------------- lifecycle */

  function activate(id) {
    if (!tabs.some((tab) => tab.id === id)) return;
    activeId = id;
    render();
    const current = active();
    if (current && current.pendingUrl) {
      const pendingUrl = current.pendingUrl;
      current.pendingUrl = '';
      createWebContent(current, pendingUrl);
      BZ.store.addHistory({ url: pendingUrl, title: current.title, favicon: '' });
    }
    if (current && current.webview) {
      syncWebviewSize(current);
      requestAnimationFrame(() => syncWebviewSize(current));
    }
    if (current && current.frame) current.frame.focus();
    BZ.omnibox.suggest.close();
  }

  function next(direction) {
    if (tabs.length < 2) return;
    const index = tabs.findIndex((tab) => tab.id === activeId);
    const target = (index + direction + tabs.length) % tabs.length;
    activate(tabs[target].id);
  }

  function activateIndex(index) {
    const target = index === 8 ? tabs[tabs.length - 1] : tabs[index];
    if (target) activate(target.id);
  }

  function create(routeInput, options = {}) {
    const route = typeof routeInput === 'string' ? BZ.omnibox.parse(routeInput) : routeInput;
    const tab = {
      id: `tab-${++counter}`,
      kind: 'internal',
      page: 'newtab',
      url: 'byazen://newtab',
      title: t('tab.untitled'),
      query: '',
      favicon: '',
      loading: false,
      failed: false,
      view: document.createElement('div'),
      pendingUrl: '',
      resizeObserver: null,
      webview: null,
      frame: null,
      entry: null,
      errorOverlay: null,
      stack: [],
      stackIndex: -1,
    };
    tab.view.className = 'view';
    tab.view.dataset.id = tab.id;
    viewsEl().appendChild(tab.view);
    tabs.push(tab);
    load(tab, route);
    if (options.activate !== false) activate(tab.id);
    else render();
    return tab;
  }

  function close(id) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index === -1) return;
    const tab = tabs[index];
    if (tab.url && tab.url !== 'byazen://newtab') {
      closedStack.push({ url: tab.url, title: tab.title });
      if (closedStack.length > 20) closedStack.shift();
    }

    teardown(tab);
    tab.view.remove();
    tabs.splice(index, 1);

    if (!tabs.length) {
      create('byazen://newtab', { activate: true });
      return;
    }
    if (activeId === id) {
      const neighbour = tabs[Math.min(index, tabs.length - 1)];
      activeId = neighbour.id;
    }
    render();
  }

  function closeActive() {
    if (activeId) close(activeId);
  }

  function reopenClosed() {
    const entry = closedStack.pop();
    if (!entry) {
      toast(t('toast.noClosedTabs'), { icon: 'history' });
      return;
    }
    create(entry.url, { activate: true });
  }

  function moveTab(id, direction) {
    const index = tabs.findIndex((tab) => tab.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= tabs.length) return;
    const [tab] = tabs.splice(index, 1);
    tabs.splice(target, 0, tab);
    render();
  }

  /* --------------------------------------------------------------- expose */

  const nav = {
    open(input, options = {}) {
      const route = typeof input === 'string' ? BZ.omnibox.parse(input) : input;
      const current = active();
      const settings = BZ.store.settings();
      const isSearch = route.kind === 'search' || route.search === true;
      const wantsNew =
        options.newTab ||
        (!current && !tabs.length) ||
        (isSearch && settings.openSearchInNewTab && current && current.page !== 'newtab');

      if (wantsNew) {
        BZ.omnibox.suggest.close();
        BZ.omnibox.setValue('');
        create(route, { activate: true });
        return active();
      }
      if (!current) return create(route, { activate: true });
      navigate(current, route);
      activate(current.id);
      return current;
    },

    openInNewTab(input) {
      return nav.open(input, { newTab: true });
    },

    home() {
      const home = BZ.store.settings().homepage || 'byazen://newtab';
      nav.open(home);
    },

    back,
    forward,
    reload,
    stop,
    create,
    close,
    closeActive,
    reopenClosed,
    activate,
    activateIndex,
    next,
    moveTab,
    active,
    list: () => tabs,
    find,
    canGoBack,
    canGoForward,
  };

  BZ.nav = nav;
  BZ.tabs = {
    ...nav,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    render,
    get count() {
      return tabs.length;
    },
  };

  /* Tab strip events (delegated, so re-rendering is cheap). */
  document.addEventListener('click', (event) => {
    const closeButton = event.target.closest('[data-close]');
    if (closeButton) {
      event.stopPropagation();
      close(closeButton.dataset.close);
      return;
    }
    const tabNode = event.target.closest('.tab');
    if (tabNode && tabNode.dataset.id) activate(tabNode.dataset.id);
  });

  document.addEventListener(
    'auxclick',
    (event) => {
      if (event.button !== 1) return;
      const tabNode = event.target.closest('.tab');
      if (tabNode && tabNode.dataset.id) {
        event.preventDefault();
        close(tabNode.dataset.id);
      }
    },
    true,
  );

  document.addEventListener('mousedown', (event) => {
    if (event.button === 1) {
      const tabNode = event.target.closest('.tab');
      if (tabNode) event.preventDefault();
    }
  });
})();
