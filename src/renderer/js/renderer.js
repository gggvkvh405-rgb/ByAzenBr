(async function () {
  const I = window.ICONS;
  const api = window.byazen;

  const isMac = /mac/i.test(navigator.platform || '');
  const SEARCH_ENGINES = {
    google: { name: 'Google', url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
    duckduckgo: { name: 'DuckDuckGo', url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
    bing: { name: 'Bing', url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  };

  let store = {
    bookmarks: [],
    history: [],
    downloads: [],
    settings: {
      searchEngine: 'google',
      shieldEnabled: true,
      showGreeting: true,
      showQuote: true,
      showShortcuts: true,
      homeUrl: 'byazen://newtab',
      quote: 'Less noise.\nMore focus.',
    },
    shortcuts: [
      { id: 'sc-1', title: 'ByAzen', url: 'byazen://about', icon: 'globe' },
      { id: 'sc-2', title: 'Docs', url: 'https://developer.mozilla.org', icon: 'doc' },
      { id: 'sc-3', title: 'Watch', url: 'https://www.youtube.com', icon: 'play' },
      { id: 'sc-4', title: 'Discover', url: 'byazen://discover', icon: 'grid' },
    ],
  };

  if (api && api.store) {
    try {
      store = await api.store.getAll();
    } catch (_e) {
      // use defaults
    }
  }

  let blockedTotal = 0;
  let tabs = [];
  let activeTabId = null;
  let nextTabSeq = 1;

  // Populate static icons
  const $ = (id) => document.getElementById(id);
  $('btn-new-tab').innerHTML = I.plus;
  $('win-min').innerHTML = I.min;
  $('win-max').innerHTML = I.max;
  $('win-close').innerHTML = I.close;
  $('btn-back').innerHTML = I.back;
  $('btn-forward').innerHTML = I.forward;
  $('btn-reload').innerHTML = I.reload;
  $('btn-home').innerHTML = I.home;
  $('omnibox-lock').innerHTML = I.lock;
  $('btn-bookmark').innerHTML = I.star;
  $('shield-icon').innerHTML = I.shield;
  $('btn-extensions').innerHTML = I.puzzle;
  $('btn-sidebar-toggle').innerHTML = I.sidebar;
  $('btn-profile').innerHTML = I.profile;
  $('btn-menu').innerHTML = I.more;
  $('sidebar-logo').innerHTML = I.logo('sidebar-svg');
  $('hero-logo').innerHTML = I.logo('hero-svg');
  $('hero-search-icon').innerHTML = I.search;
  $('btn-customize').innerHTML = I.sliders;
  $('btn-close-drawer').innerHTML = I.close;
  $('rail-focus').innerHTML = I.focus;
  $('kbd-badge').textContent = isMac ? '⌘K' : 'Ctrl K';

  const railMap = {
    'byazen://newtab': I.gridFilled,
    'byazen://bookmarks': I.bookmark,
    'byazen://history': I.history,
    'byazen://downloads': I.download,
    'byazen://settings': I.settings,
  };
  document.querySelectorAll('.rail-btn[data-page]').forEach((btn) => {
    btn.innerHTML = railMap[btn.dataset.page] || I.grid;
  });

  function saveStore(key, val) {
    store[key] = val;
    if (api && api.store) api.store.save(key, val);
  }

  function normalizeInput(raw) {
    const input = (raw || '').trim();
    if (!input) return 'byazen://newtab';
    if (input.startsWith('byazen://')) return input;
    if (/^https?:\/\//i.test(input)) return input;
    if (/^([a-z0-9-]+\.)+[a-z]{2,}(\/.*)?$/i.test(input) || input.startsWith('localhost')) {
      return input.startsWith('localhost') ? `http://${input}` : `https://${input}`;
    }
    const engine = SEARCH_ENGINES[store.settings.searchEngine] || SEARCH_ENGINES.google;
    return engine.url(input);
  }

  function formatDateAndGreeting() {
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const h = now.getHours();
    const greeting = h < 12 ? 'Good morning.' : h < 18 ? 'Good afternoon.' : 'Good evening.';
    $('footer-date').textContent = dateStr;
    $('footer-greeting').textContent = greeting;
  }

  function renderShortcuts() {
    const row = $('shortcuts-row');
    row.innerHTML = '';
    const iconFor = (name) => I[name] || I.globe;
    (store.shortcuts || []).forEach((sc) => {
      const card = document.createElement('button');
      card.className = 'shortcut-card';
      card.innerHTML = `<span class="shortcut-card-icon">${iconFor(sc.icon)}</span><span class="shortcut-card-label">${sc.title}</span>`;
      card.addEventListener('click', () => navigate(sc.url));
      row.appendChild(card);
    });
  }

  function applyNewTabPreferences() {
    const s = store.settings;
    $('shortcuts-row').style.display = s.showShortcuts ? 'flex' : 'none';
    $('footer-greeting-box').style.visibility = s.showGreeting ? 'visible' : 'hidden';
    $('footer-quote').style.display = s.showQuote ? 'block' : 'none';
    $('footer-quote').textContent = s.quote || 'Less noise.\nMore focus.';
    $('shield-dot').style.display = s.shieldEnabled ? 'block' : 'none';

    document.querySelectorAll('#customize-drawer .toggle').forEach((t) => {
      t.classList.toggle('on', Boolean(s[t.dataset.setting]));
    });
  }

  function getActiveTab() {
    return tabs.find((t) => t.id === activeTabId) || null;
  }

  function titleForInternal(url) {
    if (url === 'byazen://newtab') return 'New Tab';
    if (url === 'byazen://about') return 'ByAzen — About';
    if (url === 'byazen://discover') return 'Minimal Design';
    if (url === 'byazen://bookmarks') return 'Bookmarks';
    if (url === 'byazen://history') return 'History';
    if (url === 'byazen://downloads') return 'Downloads';
    if (url === 'byazen://settings') return 'Settings';
    return 'ByAzen';
  }

  function iconForTab(tab) {
    if (tab.url === 'byazen://newtab' || tab.url === 'byazen://about') return I.logoSmall;
    if (tab.url === 'byazen://discover') return I.doc;
    if (tab.url === 'byazen://bookmarks') return I.bookmark;
    if (tab.url === 'byazen://history') return I.history;
    if (tab.url === 'byazen://downloads') return I.download;
    if (tab.url === 'byazen://settings') return I.settings;
    return I.globe;
  }

  function renderTabs() {
    const container = $('tabs-container');
    container.innerHTML = '';
    tabs.forEach((tab) => {
      const el = document.createElement('div');
      el.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
      el.innerHTML = `
        <span class="tab-icon">${iconForTab(tab)}</span>
        <span class="tab-title">${escapeHtml(tab.title || 'New Tab')}</span>
        <button class="tab-close" title="Close tab">${I.close}</button>
      `;
      el.addEventListener('click', (e) => {
        if (e.target.closest('.tab-close')) {
          closeTab(tab.id);
        } else {
          activateTab(tab.id);
        }
      });
      container.appendChild(el);
    });
  }

  function updateToolbar() {
    const tab = getActiveTab();
    if (!tab) return;
    $('omnibox-input').value = tab.url;
    const isBm = (store.bookmarks || []).some((b) => b.url === tab.url);
    $('btn-bookmark').innerHTML = isBm ? I.starFilled : I.star;
    $('btn-bookmark').classList.toggle('bookmarked', isBm);

    if (tab.webview && !tab.url.startsWith('byazen://')) {
      try {
        $('btn-back').disabled = !tab.webview.canGoBack();
        $('btn-forward').disabled = !tab.webview.canGoForward();
      } catch (_e) {
        $('btn-back').disabled = true;
        $('btn-forward').disabled = true;
      }
    } else {
      $('btn-back').disabled = true;
      $('btn-forward').disabled = true;
    }

    document.querySelectorAll('.rail-btn[data-page]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.page === tab.url);
    });
  }

  function renderInternalPages(url) {
    document.querySelectorAll('.internal-page').forEach((p) => p.classList.remove('active'));
    document.querySelectorAll('.tab-webview').forEach((wv) => (wv.style.display = 'none'));

    if (!url.startsWith('byazen://')) return;

    const map = {
      'byazen://newtab': 'page-newtab',
      'byazen://about': 'page-about',
      'byazen://discover': 'page-discover',
      'byazen://bookmarks': 'page-bookmarks',
      'byazen://history': 'page-history',
      'byazen://downloads': 'page-downloads',
      'byazen://settings': 'page-settings',
    };
    const pageId = map[url] || 'page-newtab';
    const pageEl = $(pageId);
    if (pageEl) pageEl.classList.add('active');

    if (pageId === 'page-newtab') {
      formatDateAndGreeting();
      renderShortcuts();
      applyNewTabPreferences();
    } else if (pageId === 'page-about') {
      renderAboutPage(pageEl);
    } else if (pageId === 'page-discover') {
      renderDiscoverPage(pageEl);
    } else if (pageId === 'page-bookmarks') {
      renderBookmarksPage(pageEl);
    } else if (pageId === 'page-history') {
      renderHistoryPage(pageEl);
    } else if (pageId === 'page-downloads') {
      renderDownloadsPage(pageEl);
    } else if (pageId === 'page-settings') {
      renderSettingsPage(pageEl);
    }
  }

  function renderAboutPage(el) {
    el.innerHTML = `
      <div class="subpage">
        <div class="subpage-header">
          <div>
            <h2 class="subpage-title">ByAzen Browser</h2>
            <p class="subpage-subtitle">Dark. Minimal. Focus.</p>
          </div>
          <button class="btn btn-primary" id="about-newtab">Open New Tab</button>
        </div>
        <div class="list-card" style="padding:28px; display:flex; flex-direction:column; gap:14px;">
          <div style="width:64px;height:64px;">${I.logo()}</div>
          <h3 style="font-size:20px;font-weight:500;">Browse beyond.</h3>
          <p style="font-size:13.5px;color:#a1a1aa;line-height:1.6;max-width:600px;">
            ByAzen is a calm, distraction-free desktop web browser built with a pure dark obsidian interface,
            integrated ad &amp; tracker shield, persistent bookmarks, history, downloads, and a focused sidebar rail.
          </p>
          <p style="font-size:12px;color:#686870;">Trackers blocked this session: <strong style="color:#f4f4f5;">${blockedTotal}</strong></p>
        </div>
      </div>`;
    el.querySelector('#about-newtab').addEventListener('click', () => navigate('byazen://newtab'));
  }

  function renderDiscoverPage(el) {
    const curated = [
      { title: 'Minimal Design', desc: 'Clean typography, intentional space, and quiet interfaces.', url: 'https://www.are.na' },
      { title: 'MDN Web Docs', desc: 'Documentation for HTML, CSS, JavaScript, and Web APIs.', url: 'https://developer.mozilla.org' },
      { title: 'GitHub', desc: 'Explore open-source software, code, and developer tools.', url: 'https://github.com' },
      { title: 'Hacker News', desc: 'Curated tech, science, and engineering discussions.', url: 'https://news.ycombinator.com' },
      { title: 'YouTube', desc: 'Watch videos, talks, documentaries, and tutorials.', url: 'https://www.youtube.com' },
      { title: 'Wikipedia', desc: 'The free encyclopedia built by volunteers worldwide.', url: 'https://www.wikipedia.org' },
    ];
    el.innerHTML = `
      <div class="subpage">
        <div class="subpage-header">
          <div>
            <h2 class="subpage-title">Minimal Design &amp; Discover</h2>
            <p class="subpage-subtitle">Curated destinations for quiet browsing and deep focus.</p>
          </div>
        </div>
        <div class="discover-grid">
          ${curated.map((c) => `
            <div class="discover-card" data-url="${c.url}">
              <h3>${c.title}</h3>
              <p>${c.desc}</p>
            </div>
          `).join('')}
        </div>
      </div>`;
    el.querySelectorAll('.discover-card').forEach((card) => {
      card.addEventListener('click', () => navigate(card.dataset.url));
    });
  }

  function renderBookmarksPage(el) {
    const list = store.bookmarks || [];
    el.innerHTML = `
      <div class="subpage">
        <div class="subpage-header">
          <div>
            <h2 class="subpage-title">Bookmarks</h2>
            <p class="subpage-subtitle">${list.length} saved page${list.length === 1 ? '' : 's'}</p>
          </div>
        </div>
        <div class="list-card">
          ${list.length === 0 ? '<div class="empty-state">No bookmarks yet. Click the star icon in the address bar to save a page.</div>' : list.map((b) => `
            <div class="list-row">
              <div class="list-row-main" data-url="${escapeAttr(b.url)}">
                <div class="list-row-title">${escapeHtml(b.title)}</div>
                <div class="list-row-meta">${escapeHtml(b.url)}</div>
              </div>
              <button class="icon-btn" data-remove="${b.id}" title="Remove">${I.trash}</button>
            </div>
          `).join('')}
        </div>
      </div>`;
    el.querySelectorAll('.list-row-main').forEach((r) => r.addEventListener('click', () => navigate(r.dataset.url)));
    el.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        saveStore('bookmarks', (store.bookmarks || []).filter((x) => x.id !== btn.dataset.remove));
        renderBookmarksPage(el);
        updateToolbar();
      });
    });
  }

  function renderHistoryPage(el) {
    const list = store.history || [];
    el.innerHTML = `
      <div class="subpage">
        <div class="subpage-header">
          <div>
            <h2 class="subpage-title">History</h2>
            <p class="subpage-subtitle">Your recent browsing activity</p>
          </div>
          ${list.length ? '<button class="btn" id="clear-history">Clear History</button>' : ''}
        </div>
        <div class="list-card">
          ${list.length === 0 ? '<div class="empty-state">Your browsing history is clean.</div>' : list.map((h) => `
            <div class="list-row">
              <div class="list-row-main" data-url="${escapeAttr(h.url)}">
                <div class="list-row-title">${escapeHtml(h.title || h.url)}</div>
                <div class="list-row-meta">${escapeHtml(h.url)} • ${new Date(h.timestamp).toLocaleString()}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>`;
    const clr = el.querySelector('#clear-history');
    if (clr) {
      clr.addEventListener('click', () => {
        saveStore('history', []);
        renderHistoryPage(el);
      });
    }
    el.querySelectorAll('.list-row-main').forEach((r) => r.addEventListener('click', () => navigate(r.dataset.url)));
  }

  function renderDownloadsPage(el) {
    const list = store.downloads || [];
    el.innerHTML = `
      <div class="subpage">
        <div class="subpage-header">
          <div>
            <h2 class="subpage-title">Downloads</h2>
            <p class="subpage-subtitle">Files downloaded with ByAzen</p>
          </div>
        </div>
        <div class="list-card">
          ${list.length === 0 ? '<div class="empty-state">No downloads yet.</div>' : list.map((d) => `
            <div class="list-row">
              <div class="list-row-main">
                <div class="list-row-title">${escapeHtml(d.filename)}</div>
                <div class="list-row-meta">${escapeHtml(d.state || 'completed')} • ${formatBytes(d.total || 0)}</div>
              </div>
              <button class="btn" data-show="${escapeAttr(d.path || '')}">Show</button>
            </div>
          `).join('')}
        </div>
      </div>`;
    el.querySelectorAll('[data-show]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (api && api.downloads && btn.dataset.show) api.downloads.showInFolder(btn.dataset.show);
      });
    });
  }

  function renderSettingsPage(el) {
    const s = store.settings;
    el.innerHTML = `
      <div class="subpage">
        <div class="subpage-header">
          <div>
            <h2 class="subpage-title">Settings</h2>
            <p class="subpage-subtitle">Tailor ByAzen to your focus</p>
          </div>
        </div>
        <div class="settings-group">
          <div class="setting-row">
            <div>
              <div class="setting-label">Default Search Engine</div>
              <div class="setting-desc">Used when searching from the address bar or New Tab</div>
            </div>
            <select class="select-input" id="set-engine">
              <option value="google" ${s.searchEngine === 'google' ? 'selected' : ''}>Google</option>
              <option value="duckduckgo" ${s.searchEngine === 'duckduckgo' ? 'selected' : ''}>DuckDuckGo</option>
              <option value="bing" ${s.searchEngine === 'bing' ? 'selected' : ''}>Bing</option>
            </select>
          </div>
          <div class="setting-row">
            <div>
              <div class="setting-label">ByAzen Shield</div>
              <div class="setting-desc">Block common ad and tracker domains automatically (${blockedTotal} blocked)</div>
            </div>
            <button class="toggle ${s.shieldEnabled ? 'on' : ''}" id="set-shield"></button>
          </div>
          <div class="setting-row">
            <div>
              <div class="setting-label">Show New Tab Shortcuts</div>
              <div class="setting-desc">Display quick access cards below the search bar</div>
            </div>
            <button class="toggle ${s.showShortcuts ? 'on' : ''}" id="set-shortcuts"></button>
          </div>
          <div class="setting-row">
            <div>
              <div class="setting-label">Show Greeting &amp; Date</div>
              <div class="setting-desc">Display current date and time-aware greeting on New Tab</div>
            </div>
            <button class="toggle ${s.showGreeting ? 'on' : ''}" id="set-greeting"></button>
          </div>
        </div>
      </div>`;

    el.querySelector('#set-engine').addEventListener('change', (e) => {
      store.settings.searchEngine = e.target.value;
      saveStore('settings', store.settings);
    });
    el.querySelector('#set-shield').addEventListener('click', (e) => {
      store.settings.shieldEnabled = !store.settings.shieldEnabled;
      e.target.classList.toggle('on', store.settings.shieldEnabled);
      if (api && api.shield) api.shield.setEnabled(store.settings.shieldEnabled);
      saveStore('settings', store.settings);
      applyNewTabPreferences();
    });
    el.querySelector('#set-shortcuts').addEventListener('click', (e) => {
      store.settings.showShortcuts = !store.settings.showShortcuts;
      e.target.classList.toggle('on', store.settings.showShortcuts);
      saveStore('settings', store.settings);
      applyNewTabPreferences();
    });
    el.querySelector('#set-greeting').addEventListener('click', (e) => {
      store.settings.showGreeting = !store.settings.showGreeting;
      e.target.classList.toggle('on', store.settings.showGreeting);
      saveStore('settings', store.settings);
      applyNewTabPreferences();
    });
  }

  function ensureWebview(tab) {
    if (tab.webview) return tab.webview;
    const wv = document.createElement('webview');
    wv.className = 'tab-webview';
    wv.setAttribute('allowpopups', '');
    wv.style.display = 'none';

    wv.addEventListener('page-title-updated', (e) => {
      tab.title = e.title || tab.url;
      renderTabs();
    });
    wv.addEventListener('did-navigate', (e) => {
      tab.url = e.url;
      recordHistory(tab.title, tab.url);
      if (tab.id === activeTabId) updateToolbar();
      renderTabs();
    });
    wv.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame) {
        tab.url = e.url;
        if (tab.id === activeTabId) updateToolbar();
      }
    });

    $('webviews-container').appendChild(wv);
    tab.webview = wv;
    return wv;
  }

  function recordHistory(title, url) {
    if (!url || url.startsWith('byazen://')) return;
    const entry = { title: title || url, url, timestamp: Date.now() };
    const next = [entry, ...(store.history || []).filter((h) => h.url !== url)].slice(0, 200);
    saveStore('history', next);
  }

  function createTab(url = 'byazen://newtab', activate = true) {
    const id = 'tab-' + nextTabSeq++;
    const tab = {
      id,
      url,
      title: titleForInternal(url),
      webview: null,
    };
    tabs.push(tab);
    if (activate) activateTab(id);
    else renderTabs();
    return tab;
  }

  function activateTab(id) {
    activeTabId = id;
    const tab = getActiveTab();
    if (!tab) return;

    document.querySelectorAll('.internal-page').forEach((p) => p.classList.remove('active'));
    document.querySelectorAll('.tab-webview').forEach((wv) => (wv.style.display = 'none'));

    if (tab.url.startsWith('byazen://')) {
      renderInternalPages(tab.url);
    } else {
      const wv = ensureWebview(tab);
      wv.style.display = 'flex';
      if (!wv.src || wv.src === 'about:blank') wv.src = tab.url;
    }

    renderTabs();
    updateToolbar();
  }

  function closeTab(id) {
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const tab = tabs[idx];
    if (tab.webview) tab.webview.remove();
    tabs.splice(idx, 1);

    if (tabs.length === 0) {
      createTab('byazen://newtab', true);
      return;
    }
    if (activeTabId === id) {
      const next = tabs[Math.max(0, idx - 1)];
      activateTab(next.id);
    } else {
      renderTabs();
    }
  }

  function navigate(raw) {
    const tab = getActiveTab();
    if (!tab) return;
    const target = normalizeInput(raw);
    tab.url = target;

    if (target.startsWith('byazen://')) {
      tab.title = titleForInternal(target);
      renderInternalPages(target);
    } else {
      tab.title = target.replace(/^https?:\/\//, '');
      document.querySelectorAll('.internal-page').forEach((p) => p.classList.remove('active'));
      const wv = ensureWebview(tab);
      wv.style.display = 'flex';
      wv.src = target;
    }

    renderTabs();
    updateToolbar();
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(str) {
    return escapeHtml(str);
  }
  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
  }

  // Wire UI Events
  $('btn-new-tab').addEventListener('click', () => createTab('byazen://newtab', true));
  $('win-min').addEventListener('click', () => api && api.window.minimize());
  $('win-max').addEventListener('click', () => api && api.window.maximize());
  $('win-close').addEventListener('click', () => api && api.window.close());

  $('btn-back').addEventListener('click', () => {
    const t = getActiveTab();
    if (t && t.webview && t.webview.canGoBack()) t.webview.goBack();
  });
  $('btn-forward').addEventListener('click', () => {
    const t = getActiveTab();
    if (t && t.webview && t.webview.canGoForward()) t.webview.goForward();
  });
  $('btn-reload').addEventListener('click', () => {
    const t = getActiveTab();
    if (t && t.webview && !t.url.startsWith('byazen://')) t.webview.reload();
    else if (t) renderInternalPages(t.url);
  });
  $('btn-home').addEventListener('click', () => navigate('byazen://newtab'));

  $('omnibox-form').addEventListener('submit', (e) => {
    e.preventDefault();
    navigate($('omnibox-input').value);
    $('omnibox-input').blur();
  });
  $('omnibox-input').addEventListener('focus', (e) => e.target.select());

  $('hero-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('hero-search-input').value;
    if (val.trim()) {
      navigate(val);
      $('hero-search-input').value = '';
    }
  });

  $('btn-bookmark').addEventListener('click', () => {
    const tab = getActiveTab();
    if (!tab) return;
    const list = store.bookmarks || [];
    const exists = list.some((b) => b.url === tab.url);
    if (exists) {
      saveStore('bookmarks', list.filter((b) => b.url !== tab.url));
    } else {
      saveStore('bookmarks', [{ id: 'bm-' + Date.now(), title: tab.title || tab.url, url: tab.url }, ...list]);
    }
    updateToolbar();
  });

  $('btn-shield').addEventListener('click', () => {
    store.settings.shieldEnabled = !store.settings.shieldEnabled;
    if (api && api.shield) api.shield.setEnabled(store.settings.shieldEnabled);
    saveStore('settings', store.settings);
    applyNewTabPreferences();
  });

  $('btn-sidebar-toggle').addEventListener('click', () => $('sidebar').classList.toggle('hidden'));
  $('btn-extensions').addEventListener('click', () => navigate('byazen://discover'));
  $('btn-profile').addEventListener('click', () => navigate('byazen://settings'));
  $('rail-focus').addEventListener('click', () => $('sidebar').classList.toggle('hidden'));

  document.querySelectorAll('.rail-btn[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.page));
  });

  $('btn-customize').addEventListener('click', () => $('customize-drawer').classList.toggle('open'));
  $('btn-close-drawer').addEventListener('click', () => $('customize-drawer').classList.remove('open'));
  document.querySelectorAll('#customize-drawer .toggle').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const key = toggle.dataset.setting;
      store.settings[key] = !store.settings[key];
      saveStore('settings', store.settings);
      applyNewTabPreferences();
    });
  });

  const menu = $('menu-popover');
  $('btn-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    menu.classList.toggle('open');
  });
  document.addEventListener('click', () => menu.classList.remove('open'));
  menu.querySelectorAll('.menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      const act = item.dataset.action;
      if (act === 'newtab') createTab('byazen://newtab', true);
      else navigate('byazen://' + act);
      menu.classList.remove('open');
    });
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (mod && e.key.toLowerCase() === 't') { e.preventDefault(); createTab('byazen://newtab', true); }
    else if (mod && e.key.toLowerCase() === 'w') { e.preventDefault(); if (activeTabId) closeTab(activeTabId); }
    else if (mod && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'l')) {
      e.preventDefault();
      $('omnibox-input').focus();
    } else if (mod && e.key.toLowerCase() === 'r') { e.preventDefault(); $('btn-reload').click(); }
    else if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); navigate('byazen://bookmarks'); }
    else if (mod && e.key.toLowerCase() === 'h') { e.preventDefault(); navigate('byazen://history'); }
    else if (mod && e.key.toLowerCase() === 'j') { e.preventDefault(); navigate('byazen://downloads'); }
    else if (mod && e.key === ',') { e.preventDefault(); navigate('byazen://settings'); }
  });

  if (api && api.shield) {
    api.shield.onBlocked((count) => { blockedTotal = count; });
  }
  if (api && api.downloads) {
    api.downloads.onUpdate((item) => {
      if (item.state === 'completed') {
        store.downloads = [item, ...(store.downloads || []).filter((d) => d.id !== item.id)];
      }
    });
  }

  // Initial tabs matching screenshot: New Tab (active), ByAzen — About, Minimal Design
  const t1 = createTab('byazen://newtab', true);
  createTab('byazen://about', false);
  createTab('byazen://discover', false);
  activateTab(t1.id);
})();
