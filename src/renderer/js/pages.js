/* ByAzen — internal pages: settings, history, bookmarks, downloads. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, favicon, dayLabel, formatBytes, confirmDialog, toast, prettyUrl, hostOf } = BZ.util;
  const icon = (...args) => BZ.icon(...args);

  const mounted = new Set();
  let downloads = [];
  let downloadsLoaded = false;

  const shell = (title, subtitle, body, tools = '') => `
    <div class="page-inner">
      <header class="page-head">
        <div>
          <h1>${escapeHtml(title)}</h1>
          <p>${subtitle}</p>
        </div>
        ${tools ? `<div class="page-head-tools">${tools}</div>` : ''}
      </header>
      ${body}
    </div>`;

  const rowToggle = (key, title, sub, checked) => `
    <div class="row">
      <div class="row-text"><div class="row-title">${escapeHtml(title)}</div>${sub ? `<div class="row-sub">${escapeHtml(sub)}</div>` : ''}</div>
      <label class="switch">
        <input type="checkbox" data-setting="${key}" ${checked ? 'checked' : ''} />
        <span class="switch-track"></span>
      </label>
    </div>`;

  /* ============================================================= settings */

  function renderSettings(entry) {
    const settings = BZ.store.settings();
    const engines = Object.entries(BZ.SEARCH_ENGINES)
      .map(([key, engine]) => `<option value="${key}" ${settings.searchEngine === key ? 'selected' : ''}>${escapeHtml(engine.name)}</option>`)
      .join('');

    entry.root.innerHTML = shell(
      'Settings',
      'A monochrome browser with a quiet new tab. Everything is stored locally on this machine.',
      `
      <section class="card">
        <h2>Appearance</h2>
        ${rowToggle('showClock', 'Clock on the new tab', 'Show the time and date in the corner.', settings.showClock)}
        ${rowToggle('clock24h', '24-hour clock', 'Use 15:03 instead of 3:03 PM.', settings.clock24h)}
        ${rowToggle('stars', 'Starfield', 'Slowly drifting stars over the wallpaper.', settings.stars)}
        ${rowToggle('showShortcuts', 'Shortcuts', 'The five round shortcuts under the search bar.', settings.showShortcuts)}
        ${rowToggle('bookmarksBar', 'Bookmarks bar', 'Show bookmarks under the address bar (Ctrl+Shift+B).', settings.bookmarksBar)}
        ${rowToggle('animations', 'Animations', 'Fades, slides and hover motion.', settings.animations)}
        <div class="row">
          <div class="row-text"><div class="row-title">New tab wallpaper</div><div class="row-sub">Artwork, gradients or your own image.</div></div>
          <button class="btn btn--ghost" data-action="open-customize">${icon('pencil')} Customize</button>
        </div>
      </section>

      <section class="card">
        <h2>Search</h2>
        <div class="row">
          <div class="row-text"><div class="row-title">Search engine</div><div class="row-sub">Used whenever the input is not a URL.</div></div>
          <select class="select" data-setting="searchEngine">${engines}</select>
        </div>
        ${rowToggle('openSearchInNewTab', 'Open searches in a new tab', 'Keep the current page open.', settings.openSearchInNewTab)}
      </section>

      <section class="card">
        <h2>Startup</h2>
        <div class="row row--stack">
          <div class="row-text"><div class="row-title">Home page</div><div class="row-sub">Where the home button takes you. Use byazen://newtab for the default page.</div></div>
          <input class="input" type="text" data-setting="homepage" value="${escapeHtml(settings.homepage)}" spellcheck="false" />
        </div>
        ${rowToggle('restoreSession', 'Reopen tabs on launch', 'Pick up where you left off.', settings.restoreSession)}
      </section>

      <section class="card">
        <h2>Library</h2>
        <div class="chip-row">
          <button class="chip" data-route="byazen://history">${icon('history')} History</button>
          <button class="chip" data-route="byazen://bookmarks">${icon('bookmark')} Bookmarks</button>
          <button class="chip" data-route="byazen://downloads">${icon('download')} Downloads</button>
        </div>
      </section>

      <section class="card">
        <h2>Privacy</h2>
        <div class="row">
          <div class="row-text"><div class="row-title">Clear history</div><div class="row-sub">Remove every visited page from this device.</div></div>
          <button class="btn btn--ghost" data-action="clear-history">Clear</button>
        </div>
        <div class="row">
          <div class="row-text"><div class="row-title">Clear browsing data</div><div class="row-sub">Cookies, caches and site storage for every site.</div></div>
          <button class="btn btn--ghost" data-action="clear-data">Clear</button>
        </div>
        <div class="row">
          <div class="row-text"><div class="row-title">Reset settings</div><div class="row-sub">Back to the defaults. Bookmarks and history stay.</div></div>
          <button class="btn btn--ghost" data-action="reset-settings">Reset</button>
        </div>
      </section>

      <section class="card">
        <h2>Keyboard</h2>
        <div class="key-list">
          ${[
            ['New tab', 'Ctrl / ⌘ + T'],
            ['Close tab', 'Ctrl / ⌘ + W'],
            ['Reopen closed tab', 'Ctrl / ⌘ + Shift + T'],
            ['Focus address bar', 'Ctrl / ⌘ + L'],
            ['Reload', 'Ctrl / ⌘ + R'],
            ['Bookmark page', 'Ctrl / ⌘ + D'],
            ['History', 'Ctrl / ⌘ + H'],
            ['Downloads', 'Ctrl / ⌘ + J'],
            ['Settings', 'Ctrl / ⌘ + ,'],
            ['Next / previous tab', 'Ctrl + Tab / Ctrl + Shift + Tab'],
          ]
            .map(([label, keys]) => `<div class="key-row"><span>${label}</span><kbd>${keys}</kbd></div>`)
            .join('')}
        </div>
      </section>

      <section class="card card--about">
        <div class="about-brand">
          <span class="brand-mark brand-mark--about" data-mark></span>
          <div>
            <div class="about-name">BYAZEN</div>
            <div class="about-version" data-version>version 1.0.0</div>
            <div class="about-runtime" data-runtime>${BZ.platform.isElectron ? 'Desktop build' : 'Web preview build'}</div>
          </div>
        </div>
        <p class="about-note">Black, white and a little starlight. Built with Electron, plain HTML, CSS and JavaScript — no trackers, no accounts, no noise.</p>
        <div class="chip-row">
          <button class="chip" data-route="byazen://newtab">${icon('sparkle')} New tab</button>
          <button class="chip" data-action="open-customize">${icon('sliders')} Customize</button>
        </div>
      </section>
      `,
    );

    wireSettings(entry);
    BZ.platform.info().then((info) => {
      const versionNode = entry.root.querySelector('[data-version]');
      const runtimeNode = entry.root.querySelector('[data-runtime]');
      if (versionNode) versionNode.textContent = `version ${info.version}`;
      if (runtimeNode) {
        runtimeNode.textContent = BZ.platform.isElectron
          ? `Desktop build · ${({ win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[info.platform] || 'Desktop')}`
          : 'Web preview build';
      }
    });
    BZ.refreshMarks && BZ.refreshMarks(entry.root);
  }

  function wireSettings(entry) {
    entry.root.addEventListener('change', (event) => {
      const control = event.target.closest('[data-setting]');
      if (!control) return;
      const key = control.dataset.setting;
      let value;
      if (control.type === 'checkbox') value = control.checked;
      else value = control.value;
      if (key === 'homepage' && !value.trim()) value = 'byazen://newtab';
      BZ.store.setSetting(key, value);
      if (key === 'bookmarksBar') BZ.app.renderBookmarksBar();
    });

    entry.root.addEventListener('click', async (event) => {
      const routeButton = event.target.closest('[data-route]');
      if (routeButton) {
        BZ.nav.open(routeButton.dataset.route);
        return;
      }
      const action = event.target.closest('[data-action]');
      if (!action) return;
      switch (action.dataset.action) {
        case 'open-customize':
          BZ.customize.open();
          break;
        case 'clear-history': {
          if (BZ.store.state.history.length === 0) {
            toast('History is already empty', { icon: 'history' });
            return;
          }
          const ok = await confirmDialog({
            title: 'Clear history?',
            message: 'Every visited page will be removed from this device. This cannot be undone.',
            confirmLabel: 'Clear history',
            danger: true,
          });
          if (ok) {
            BZ.store.clearHistory();
            toast('History cleared', { icon: 'check' });
          }
          break;
        }
        case 'clear-data': {
          const ok = await confirmDialog({
            title: 'Clear browsing data?',
            message: 'Cookies, caches and site storage will be removed. You will be signed out of most sites.',
            confirmLabel: 'Clear data',
            danger: true,
          });
          if (ok) {
            await BZ.platform.clearBrowsingData();
            toast('Browsing data cleared', { icon: 'shield' });
          }
          break;
        }
        case 'reset-settings': {
          const ok = await confirmDialog({
            title: 'Reset settings?',
            message: 'Appearance, search and startup options return to their defaults.',
            confirmLabel: 'Reset',
          });
          if (ok) {
            BZ.store.resetSettings();
            toast('Settings reset', { icon: 'check' });
          }
          break;
        }
        default:
          break;
      }
    });
  }

  function syncSettings(entry) {
    const settings = BZ.store.settings();
    entry.root.querySelectorAll('[data-setting]').forEach((control) => {
      const key = control.dataset.setting;
      if (!(key in settings)) return;
      if (control.type === 'checkbox') {
        control.checked = Boolean(settings[key]);
      } else if (document.activeElement !== control) {
        control.value = settings[key];
      }
    });
  }

  /* ============================================================== history */

  function renderHistory(entry) {
    const query = entry.state.query || '';
    const history = BZ.store.state.history;
    const filtered = query
      ? history.filter(
          (item) =>
            (item.title || '').toLowerCase().includes(query.toLowerCase()) ||
            (item.url || '').toLowerCase().includes(query.toLowerCase()),
        )
      : history;

    const groups = new Map();
    for (const item of filtered.slice(0, 500)) {
      const label = dayLabel(item.visitedAt);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    }

    const rows = [...groups.entries()]
      .map(
        ([label, items]) => `
        <div class="list-group">
          <div class="list-label">${escapeHtml(label)}</div>
          ${items
            .map(
              (item) => `
            <div class="list-row" data-url="${escapeHtml(item.url)}" data-id="${item.id}" role="button" tabindex="0">
              ${favicon(item, 18)}
              <div class="list-main">
                <div class="list-title">${escapeHtml(item.title || item.url)}</div>
                <div class="list-sub">${escapeHtml(prettyUrl(item.url))}</div>
              </div>
              <div class="list-time">${new Date(item.visitedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</div>
              <button class="row-delete icon-btn" data-delete="${item.id}" title="Remove">${icon('close')}</button>
            </div>`,
            )
            .join('')}
        </div>`,
      )
      .join('');

    entry.root.innerHTML = shell(
      'History',
      `${history.length} ${history.length === 1 ? 'page' : 'pages'} visited on this device.`,
      `
      <div class="page-tools">
        <div class="mini-search">${icon('search')}<input type="text" data-history-search placeholder="Search history" value="${escapeHtml(query)}"></div>
        <button class="btn btn--ghost" data-action="clear">${icon('trash')} Clear all</button>
      </div>
      ${filtered.length ? `<div class="list">${rows}</div>` : `<div class="empty">${icon('history')}<p>${query ? 'Nothing matches that search.' : 'Nothing here yet. Your history will appear as you browse.'}</p></div>`}
      `,
    );

    const search = entry.root.querySelector('[data-history-search]');
    search.addEventListener('input', () => {
      entry.state.query = search.value;
      const selection = search.selectionStart;
      renderHistory(entry);
      const next = entry.root.querySelector('[data-history-search]');
      next.focus();
      next.setSelectionRange(selection, selection);
    });

  }

  function wireHistory(entry) {
    entry.root.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-delete]');
      if (remove) {
        event.stopPropagation();
        BZ.store.removeHistory(remove.dataset.delete);
        return;
      }
      const row = event.target.closest('[data-url]');
      if (row) {
        if (event.metaKey || event.ctrlKey) BZ.nav.open(row.dataset.url, { newTab: true });
        else BZ.nav.open(row.dataset.url);
        return;
      }
      if (event.target.closest('[data-action="clear"]')) {
        confirmDialog({
          title: 'Clear history?',
          message: 'Every visited page will be removed from this device. This cannot be undone.',
          confirmLabel: 'Clear history',
          danger: true,
        }).then((ok) => {
          if (ok) BZ.store.clearHistory();
        });
      }
    });
  }

  /* ============================================================ bookmarks */

  function renderBookmarks(entry) {
    const bookmarks = BZ.store.state.bookmarks;
    const cards = bookmarks
      .map(
        (item) => `
      <div class="bookmark-card" data-url="${escapeHtml(item.url)}" data-id="${item.id}" role="button" tabindex="0">
        ${favicon(item, 22)}
        <div class="bookmark-title">${escapeHtml(item.title || item.url)}</div>
        <div class="bookmark-sub">${escapeHtml(hostOf(item.url) || prettyUrl(item.url))}</div>
        <button class="bookmark-delete icon-btn" data-delete="${item.id}" title="Remove">${icon('close')}</button>
      </div>`,
      )
      .join('');

    entry.root.innerHTML = shell(
      'Bookmarks',
      `${bookmarks.length} saved ${bookmarks.length === 1 ? 'page' : 'pages'}.`,
      bookmarks.length
        ? `<div class="bookmark-grid">${cards}</div>`
        : `<div class="empty">${icon('bookmark')}<p>No bookmarks yet. Press Ctrl / ⌘ + D on any page to save it.</p></div>`,
    );

  }

  function wireBookmarks(entry) {
    entry.root.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-delete]');
      if (remove) {
        event.stopPropagation();
        BZ.store.removeBookmark(remove.dataset.delete);
        toast('Bookmark removed', { icon: 'trash' });
        return;
      }
      const card = event.target.closest('[data-url]');
      if (card) BZ.nav.open(card.dataset.url, { newTab: event.metaKey || event.ctrlKey });
    });
  }

  /* ============================================================ downloads */

  function renderDownloads(entry) {
    const list = downloads;
    const rows = list
      .map((item) => {
        const percent = item.total ? Math.min(100, Math.round((item.received / item.total) * 100)) : 0;
        const running = item.state === 'progressing' || item.state === 'started';
        return `
        <div class="download-row ${running ? 'is-running' : ''}" data-id="${item.id}">
          <div class="download-icon">${icon(item.state === 'completed' ? 'download' : running ? 'download' : 'info')}</div>
          <div class="download-main">
            <div class="download-name">${escapeHtml(item.filename || 'Download')}</div>
            <div class="download-sub">${escapeHtml(hostOf(item.url) || '')} · ${item.state === 'completed' ? formatBytes(item.total) : item.state === 'cancelled' ? 'Cancelled' : item.state === 'interrupted' ? 'Failed' : `${formatBytes(item.received)} of ${formatBytes(item.total) || '…'}`}</div>
            ${running ? `<div class="progress"><span style="width:${percent}%"></span></div>` : ''}
          </div>
          <div class="download-actions">
            ${item.state === 'completed' ? `<button class="btn btn--ghost btn--sm" data-open="${item.id}">Open</button><button class="btn btn--ghost btn--sm" data-reveal="${item.id}">Folder</button>` : ''}
            <button class="row-delete icon-btn" data-remove="${item.id}" title="Remove">${icon('close')}</button>
          </div>
        </div>`;
      })
      .join('');

    entry.root.innerHTML = shell(
      'Downloads',
      list.length ? `${list.length} ${list.length === 1 ? 'file' : 'files'} in this session.` : 'Files you download in ByAzen show up here.',
      list.length
        ? `<div class="list">${rows}</div>`
        : `<div class="empty">${icon('download')}<p>${BZ.platform.isElectron ? 'Nothing downloaded yet.' : 'Downloads are available in the desktop build of ByAzen.'}</p></div>`,
    );

  }

  function wireDownloads(entry) {
    entry.root.addEventListener('click', (event) => {
      const open = event.target.closest('[data-open]');
      if (open) {
        BZ.platform.downloads.open(open.dataset.open);
        return;
      }
      const reveal = event.target.closest('[data-reveal]');
      if (reveal) {
        BZ.platform.downloads.reveal(reveal.dataset.reveal);
        return;
      }
      const remove = event.target.closest('[data-remove]');
      if (remove) {
        BZ.platform.downloads.remove(remove.dataset.remove);
      }
    });
  }

  async function loadDownloads() {
    if (downloadsLoaded) return;
    downloadsLoaded = true;
    downloads = await BZ.platform.downloads.list();
    refresh('downloads');
    BZ.platform.downloads.onChanged((list) => {
      downloads = list;
      refresh('downloads');
    });
  }

  /* =============================================================== registry */

  function rerender(entry) {
    switch (entry.kind) {
      case 'settings':
        syncSettings(entry);
        break;
      case 'history':
        renderHistory(entry);
        break;
      case 'bookmarks':
        renderBookmarks(entry);
        break;
      case 'downloads':
        renderDownloads(entry);
        break;
      default:
        break;
    }
    BZ.refreshMarks && BZ.refreshMarks(entry.root);
  }

  function mount(kind, container, tab) {
    const entry = { kind, root: document.createElement('div'), tab, state: {} };
    entry.root.className = 'page';
    container.appendChild(entry.root);
    mounted.add(entry);

    if (kind === 'settings') {
      renderSettings(entry);
    } else if (kind === 'history') {
      renderHistory(entry);
      wireHistory(entry);
    } else if (kind === 'bookmarks') {
      renderBookmarks(entry);
      wireBookmarks(entry);
    } else if (kind === 'downloads') {
      renderDownloads(entry);
      wireDownloads(entry);
      loadDownloads();
    }

    BZ.refreshMarks && BZ.refreshMarks(entry.root);
    return entry;
  }

  function unmount(entry) {
    mounted.delete(entry);
    entry.root.remove();
  }

  function refresh(kind) {
    for (const entry of mounted) {
      if (!kind || entry.kind === kind) rerender(entry);
    }
  }

  BZ.pages = { mount, unmount, refresh };

  BZ.store.subscribe((kind) => {
    if (kind === 'settings' || kind === 'external') refresh('settings');
    if (kind === 'history' || kind === 'external') refresh('history');
    if (kind === 'bookmarks' || kind === 'external') refresh('bookmarks');
  });
})();
