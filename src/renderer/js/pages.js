/* ByAzen — internal pages: search, settings, history, bookmarks, downloads. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, favicon, dayLabel, formatBytes, confirmDialog, toast, prettyUrl, hostOf } = BZ.util;
  const icon = (...args) => BZ.icon(...args);
  const t = (key, vars) => BZ.t(key, vars);
  const tn = (key, count, vars) => BZ.tn(key, count, vars);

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

  /* =============================================================== search */

  function searchPage(entry) {
    const query = entry.query || '';
    const settings = BZ.store.settings();
    const engine = BZ.SEARCH_ENGINES[settings.searchEngine] || BZ.SEARCH_ENGINES.byazen;
    const engineLabel = engine.internal ? 'ByAzen' : engine.name;

    entry.root.innerHTML = `
      <div class="search-page">
        <div class="search-page-head">
          <div class="search-brand">
            <span class="brand-mark" data-mark></span>
            <div>
              <div class="search-brand-name">BYAZEN</div>
              <div class="search-brand-sub">${escapeHtml(t('search.subtitle'))}</div>
            </div>
          </div>

          <form class="search-hero" data-search-form autocomplete="off">
            <span class="search-hero-icon">${icon('search')}</span>
            <input
              class="search-hero-input"
              data-search-input
              type="text"
              value="${escapeHtml(query)}"
              placeholder="${escapeHtml(t('search.placeholder'))}"
              spellcheck="false"
              autocomplete="off"
              aria-label="${escapeHtml(t('search.placeholder'))}"
            />
            <button class="search-hero-go" type="submit" title="${escapeHtml(t('newtab.go'))}">${icon('go')}</button>
          </form>
        </div>

        <div class="search-body" data-search-body>${query ? '' : landingMarkup()}</div>
      </div>`;

    BZ.refreshMarks && BZ.refreshMarks(entry.root);

    const form = entry.root.querySelector('[data-search-form]');
    const input = entry.root.querySelector('[data-search-input]');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (!value) return;
      BZ.nav.open(value);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') input.blur();
    });

    if (!query) {
      setTimeout(() => input.focus(), 60);
      return;
    }

    if (entry.state.startedQuery === query && entry.state.requestId) return;
    entry.state.startedQuery = query;
    entry.state.requestId = (entry.state.requestId || 0) + 1;
    runSearch(entry, query, entry.state.requestId, engineLabel);
  }

  function landingMarkup() {
    return `
      <div class="search-landing">
        <h2>${escapeHtml(t('search.landing.title'))}</h2>
        <p>${escapeHtml(t('search.landing.sub'))}</p>
        <div class="search-chips">
          ${BZ.store.state.bookmarks
            .slice(0, 6)
            .map(
              (item) =>
                `<button class="chip" data-url="${escapeHtml(item.url)}">${favicon(item, 16)} ${escapeHtml(item.title || hostOf(item.url))}</button>`,
            )
            .join('')}
        </div>
      </div>`;
  }

  function localResults(query) {
    const lower = query.toLowerCase();
    const seen = new Set();
    const matches = [];
    for (const item of BZ.store.state.bookmarks) {
      if (seen.has(item.url)) continue;
      if ((item.title || '').toLowerCase().includes(lower) || item.url.toLowerCase().includes(lower)) {
        seen.add(item.url);
        matches.push({ ...item, kind: 'bookmark' });
      }
    }
    for (const item of BZ.store.state.history) {
      if (matches.length >= 6) break;
      if (seen.has(item.url)) continue;
      if ((item.title || '').toLowerCase().includes(lower) || item.url.toLowerCase().includes(lower)) {
        seen.add(item.url);
        matches.push({ ...item, kind: 'history' });
      }
    }
    return matches.slice(0, 6);
  }

  function resultRow(item) {
    return `
      <div class="result" data-url="${escapeHtml(item.url)}" role="button" tabindex="0">
        ${favicon(item, 20)}
        <div class="result-main">
          <div class="result-title">${escapeHtml(item.title || item.url)}</div>
          <div class="result-url">${escapeHtml(prettyUrl(item.url))}</div>
          ${item.snippet ? `<div class="result-snippet">${escapeHtml(item.snippet)}</div>` : ''}
        </div>
      </div>`;
  }

  function runSearch(entry, query, requestId, engineLabel) {
    const body = entry.root.querySelector('[data-search-body]');
    if (!body) return;
    const local = localResults(query);

    body.innerHTML = `
      ${
        local.length
          ? `<section class="search-section">
              <h3 class="search-section-title">${escapeHtml(t('search.local'))}</h3>
              <div class="results">${local.map(resultRow).join('')}</div>
            </section>`
          : ''
      }
      <section class="search-section">
        <h3 class="search-section-title">${escapeHtml(t('search.web'))}</h3>
        <div class="search-status" data-search-status>
          <span class="spinner"></span>
          <span>${escapeHtml(t('search.loading', { query }))}</span>
        </div>
        <div class="results" data-web-results></div>
      </section>
      <p class="search-note">${escapeHtml(t('search.engineNote'))}</p>`;

    wireResults(entry, body);


    BZ.platform
      .webSearch(query)
      .then((payload) => {
        if (entry.state.requestId !== requestId) return;
        const status = entry.root.querySelector('[data-search-status]');
        const results = entry.root.querySelector('[data-web-results]');
        if (!results) return;
        const list = (payload && payload.results) || [];
        if (!payload || payload.ok === false) {
          const preview = payload && payload.reason === 'preview';
          if (preview) {
            showSearchMessage(entry, t('search.previewNote'));
          } else if (status) {
            status.classList.add('is-error');
            status.innerHTML = `<span>${escapeHtml(t('search.error'))}</span>
              <button class="btn btn--ghost btn--sm" data-retry>${escapeHtml(t('search.retry'))}</button>`;
            status.querySelector('[data-retry]').addEventListener('click', () => {
              const next = (entry.state.requestId || 0) + 1;
              entry.state.requestId = next;
              runSearch(entry, query, next, engineLabel);
            });
          }
          return;
        }
        if (status) {
          status.remove();
        }
        if (!list.length) {
          results.insertAdjacentHTML(
            'beforebegin',
            `<div class="search-status"><span>${escapeHtml(t('search.empty', { query }))}</span></div>`,
          );
          return;
        }
        results.innerHTML = list.map(resultRow).join('');
        wireResults(entry, results);
      })
      .catch(() => {
        if (entry.state.requestId !== requestId) return;
        showSearchMessage(entry, t('search.error'));
      });
  }

  function showSearchMessage(entry, message) {
    const status = entry.root.querySelector('[data-search-status]');
    if (!status) return;
    status.classList.add('is-error');
    status.innerHTML = `<span>${escapeHtml(message)}</span>
      <button class="btn btn--ghost btn--sm" data-duck>${escapeHtml(t('search.offlineResult'))}</button>`;
    const button = status.querySelector('[data-duck]');
    if (button) {
      button.addEventListener('click', () => {
        const query = entry.query || '';
        BZ.nav.open(`https://duckduckgo.com/?q=${encodeURIComponent(query)}`, { newTab: true });
      });
    }
  }

  function wireResults(entry, root) {
    if (root.dataset.wired === '1') return;
    root.dataset.wired = '1';
    root.addEventListener('click', (event) => {
      const row = event.target.closest('[data-url]');
      if (!row) return;
      BZ.nav.open(row.dataset.url, { newTab: event.metaKey || event.ctrlKey });
    });
  }

  /* ============================================================= settings */

  function renderSettings(entry) {
    const settings = BZ.store.settings();
    const engines = Object.entries(BZ.SEARCH_ENGINES)
      .map(
        ([key, engine]) =>
          `<option value="${key}" ${settings.searchEngine === key ? 'selected' : ''}>${escapeHtml(
            engine.internal ? 'ByAzen Search' : engine.name,
          )}</option>`,
      )
      .join('');
    const languages = BZ.i18n.languages
      .map(
        (lang) =>
          `<option value="${lang.id}" ${settings.language === lang.id ? 'selected' : ''}>${escapeHtml(
            lang.id === 'auto' ? t('settings.language.auto') : lang.name,
          )}</option>`,
      )
      .join('');

    entry.root.innerHTML = shell(
      t('page.settings.title'),
      t('page.settings.subtitle'),
      `
      <section class="card">
        <h2>${escapeHtml(t('settings.appearance'))}</h2>
        <div class="row">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.language'))}</div><div class="row-sub">${escapeHtml(t('settings.language.sub'))}</div></div>
          <select class="select" data-language>${languages}</select>
        </div>
        ${rowToggle('showClock', t('settings.clock'), t('settings.clock.sub'), settings.showClock)}
        ${rowToggle('clock24h', t('settings.clock24'), t('settings.clock24.sub'), settings.clock24h)}
        ${rowToggle('stars', t('settings.stars'), t('settings.stars.sub'), settings.stars)}
        ${rowToggle('snow', t('settings.snow'), t('settings.snow.sub'), settings.snow)}
        ${rowToggle('girl', t('settings.girl'), t('settings.girl.sub'), settings.girl)}
        ${rowToggle('showShortcuts', t('settings.shortcuts'), t('settings.shortcuts.sub'), settings.showShortcuts)}
        ${rowToggle('bookmarksBar', t('settings.bookmarksbar'), t('settings.bookmarksbar.sub'), settings.bookmarksBar)}
        ${rowToggle('animations', t('settings.animations'), t('settings.animations.sub'), settings.animations)}
        <div class="row">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.wallpaper'))}</div><div class="row-sub">${escapeHtml(t('settings.wallpaper.sub'))}</div></div>
          <button class="btn btn--ghost" data-action="open-customize">${icon('pencil')} ${escapeHtml(t('menu.customize'))}</button>
        </div>
      </section>

      <section class="card">
        <h2>${escapeHtml(t('settings.search'))}</h2>
        <div class="row">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.engine'))}</div><div class="row-sub">${escapeHtml(t('settings.engine.sub'))}</div></div>
          <select class="select" data-setting="searchEngine">${engines}</select>
        </div>
        ${rowToggle('openSearchInNewTab', t('settings.searchNewTab'), t('settings.searchNewTab.sub'), settings.openSearchInNewTab)}
      </section>

      <section class="card">
        <h2>${escapeHtml(t('settings.startup'))}</h2>
        <div class="row row--stack">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.homepage'))}</div><div class="row-sub">${escapeHtml(t('settings.homepage.sub'))}</div></div>
          <input class="input" type="text" data-setting="homepage" value="${escapeHtml(settings.homepage)}" spellcheck="false" />
        </div>
        ${rowToggle('restoreSession', t('settings.restore'), t('settings.restore.sub'), settings.restoreSession)}
      </section>

      <section class="card">
        <h2>${escapeHtml(t('settings.library'))}</h2>
        <div class="chip-row">
          <button class="chip" data-route="byazen://history">${icon('history')} ${escapeHtml(t('menu.history'))}</button>
          <button class="chip" data-route="byazen://bookmarks">${icon('bookmark')} ${escapeHtml(t('menu.bookmarks'))}</button>
          <button class="chip" data-route="byazen://downloads">${icon('download')} ${escapeHtml(t('menu.downloads'))}</button>
          <button class="chip" data-route="byazen://search">${icon('search')} ${escapeHtml(t('search.title'))}</button>
        </div>
      </section>

      <section class="card">
        <h2>${escapeHtml(t('settings.privacy'))}</h2>
        <div class="row">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.clearHistory'))}</div><div class="row-sub">${escapeHtml(t('settings.clearHistory.sub'))}</div></div>
          <button class="btn btn--ghost" data-action="clear-history">${escapeHtml(t('settings.clear'))}</button>
        </div>
        <div class="row">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.clearData'))}</div><div class="row-sub">${escapeHtml(t('settings.clearData.sub'))}</div></div>
          <button class="btn btn--ghost" data-action="clear-data">${escapeHtml(t('settings.clear'))}</button>
        </div>
        <div class="row">
          <div class="row-text"><div class="row-title">${escapeHtml(t('settings.reset'))}</div><div class="row-sub">${escapeHtml(t('settings.reset.sub'))}</div></div>
          <button class="btn btn--ghost" data-action="reset-settings">${escapeHtml(t('settings.reset.short'))}</button>
        </div>
      </section>

      <section class="card">
        <h2>${escapeHtml(t('settings.keyboard'))}</h2>
        <div class="key-list">
          ${keyboardRows()}
        </div>
      </section>

      <section class="card card--about">
        <div class="about-brand">
          <span class="brand-mark brand-mark--about" data-mark></span>
          <div>
            <div class="about-name">BYAZEN</div>
            <div class="about-version" data-version>${escapeHtml(t('settings.version', { version: '1.0.0' }))}</div>
            <div class="about-runtime" data-runtime>${escapeHtml(
              BZ.platform.isElectron ? t('settings.runtime.desktop', { os: '' }) : t('settings.runtime.preview'),
            )}</div>
          </div>
        </div>
        <p class="about-note">${escapeHtml(t('settings.aboutNote'))}</p>
        <div class="chip-row">
          <button class="chip" data-route="byazen://newtab">${icon('sparkle')} ${escapeHtml(t('settings.newtab'))}</button>
          <button class="chip" data-action="open-customize">${icon('sliders')} ${escapeHtml(t('menu.customize'))}</button>
        </div>
      </section>
      `,
    );

    wireSettings(entry);
    BZ.platform.info().then((info) => {
      const versionNode = entry.root.querySelector('[data-version]');
      const runtimeNode = entry.root.querySelector('[data-runtime]');
      if (versionNode) versionNode.textContent = t('settings.version', { version: info.version });
      if (runtimeNode) {
        const osName = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[info.platform] || '';
        runtimeNode.textContent = BZ.platform.isElectron
          ? t('settings.runtime.desktop', { os: osName })
          : t('settings.runtime.preview');
      }
    });
    BZ.refreshMarks && BZ.refreshMarks(entry.root);
  }

  function keyboardRows() {
    const mod = /mac/i.test(BZ.platform.os) ? '⌘' : 'Ctrl';
    const rows = [
      [t('menu.newtab'), `${mod} + T`],
      [t('tab.close'), `${mod} + W`],
      [t('keys.reopen'), `${mod} + Shift + T`],
      [t('keys.focus'), `${mod} + L`],
      [t('nav.reload'), `${mod} + R`],
      [t('omni.bookmark.add'), `${mod} + D`],
      [t('menu.history'), `${mod} + H`],
      [t('menu.downloads'), `${mod} + J`],
      [t('menu.settings'), `${mod} + ,`],
      [t('keys.find'), `${mod} + F`],
      [t('keys.tabs'), 'Ctrl + Tab / Ctrl + Shift + Tab'],
    ];
    return rows.map(([label, keys]) => `<div class="key-row"><span>${escapeHtml(label)}</span><kbd>${keys}</kbd></div>`).join('');
  }

  function wireSettings(entry) {
    entry.root.addEventListener('change', (event) => {
      const language = event.target.closest('[data-language]');
      if (language) {
        BZ.i18n.setLanguage(language.value);
        return;
      }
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
            toast(t('toast.history.empty'), { icon: 'history' });
            return;
          }
          const ok = await confirmDialog({
            title: t('confirm.clearHistory.title'),
            message: t('confirm.clearHistory.message'),
            confirmLabel: t('confirm.clearHistory.ok'),
            cancelLabel: t('common.cancel'),
            danger: true,
          });
          if (ok) {
            BZ.store.clearHistory();
            toast(t('toast.history.cleared'), { icon: 'check' });
          }
          break;
        }
        case 'clear-data': {
          const ok = await confirmDialog({
            title: t('confirm.clearData.title'),
            message: t('confirm.clearData.message'),
            confirmLabel: t('confirm.clearData.ok'),
            cancelLabel: t('common.cancel'),
            danger: true,
          });
          if (ok) {
            await BZ.platform.clearBrowsingData();
            toast(t('toast.data.cleared'), { icon: 'shield' });
          }
          break;
        }
        case 'reset-settings': {
          const ok = await confirmDialog({
            title: t('confirm.reset.title'),
            message: t('confirm.reset.message'),
            confirmLabel: t('confirm.reset.ok'),
            cancelLabel: t('common.cancel'),
          });
          if (ok) {
            BZ.store.resetSettings();
            toast(t('toast.settings.reset'), { icon: 'check' });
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
    const language = entry.root.querySelector('[data-language]');
    if (language) language.value = settings.language || 'auto';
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
              <div class="list-time">${new Date(item.visitedAt).toLocaleTimeString(BZ.i18n.activeCode(), { hour: '2-digit', minute: '2-digit' })}</div>
              <button class="row-delete icon-btn" data-delete="${item.id}" title="${escapeHtml(t('page.remove'))}">${icon('close')}</button>
            </div>`,
            )
            .join('')}
        </div>`,
      )
      .join('');

    entry.root.innerHTML = shell(
      t('page.history.title'),
      tn('page.history.subtitle', history.length),
      `
      <div class="page-tools">
        <div class="mini-search">${icon('search')}<input type="text" data-history-search placeholder="${escapeHtml(
          t('page.history.search'),
        )}" value="${escapeHtml(query)}"></div>
        <button class="btn btn--ghost" data-action="clear">${icon('trash')} ${escapeHtml(t('page.history.clear'))}</button>
      </div>
      ${filtered.length ? `<div class="list">${rows}</div>` : `<div class="empty">${icon('history')}<p>${escapeHtml(
        query ? t('page.history.noMatch') : t('page.history.empty'),
      )}</p></div>`}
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
          title: t('confirm.clearHistory.title'),
          message: t('confirm.clearHistory.message'),
          confirmLabel: t('confirm.clearHistory.ok'),
          cancelLabel: t('common.cancel'),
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
        <button class="bookmark-delete icon-btn" data-delete="${item.id}" title="${escapeHtml(t('page.remove'))}">${icon('close')}</button>
      </div>`,
      )
      .join('');

    entry.root.innerHTML = shell(
      t('page.bookmarks.title'),
      tn('page.bookmarks.subtitle', bookmarks.length),
      bookmarks.length
        ? `<div class="bookmark-grid">${cards}</div>`
        : `<div class="empty">${icon('bookmark')}<p>${escapeHtml(
            t('page.bookmarks.empty', { mod: /mac/i.test(BZ.platform.os) ? '⌘' : 'Ctrl' }),
          )}</p></div>`,
    );
  }

  function wireBookmarks(entry) {
    entry.root.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-delete]');
      if (remove) {
        event.stopPropagation();
        BZ.store.removeBookmark(remove.dataset.delete);
        toast(t('toast.bookmark.removed'), { icon: 'trash' });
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
        const statusText =
          item.state === 'completed'
            ? formatBytes(item.total)
            : item.state === 'cancelled'
              ? t('page.downloads.cancelled')
              : item.state === 'interrupted'
                ? t('page.downloads.failed')
                : t('page.downloads.progress', { received: formatBytes(item.received), total: formatBytes(item.total) || '…' });
        return `
        <div class="download-row ${running ? 'is-running' : ''}" data-id="${item.id}">
          <div class="download-icon">${icon(item.state === 'completed' ? 'download' : running ? 'download' : 'info')}</div>
          <div class="download-main">
            <div class="download-name">${escapeHtml(item.filename || t('menu.downloads'))}</div>
            <div class="download-sub">${escapeHtml(hostOf(item.url) || '')} · ${escapeHtml(statusText)}</div>
            ${running ? `<div class="progress"><span style="width:${percent}%"></span></div>` : ''}
          </div>
          <div class="download-actions">
            ${
              item.state === 'completed'
                ? `<button class="btn btn--ghost btn--sm" data-open="${item.id}">${escapeHtml(t('page.downloads.open'))}</button><button class="btn btn--ghost btn--sm" data-reveal="${item.id}">${escapeHtml(t('page.downloads.folder'))}</button>`
                : ''
            }
            <button class="row-delete icon-btn" data-remove="${item.id}" title="${escapeHtml(t('page.remove'))}">${icon('close')}</button>
          </div>
        </div>`;
      })
      .join('');

    entry.root.innerHTML = shell(
      t('page.downloads.title'),
      list.length ? tn('page.downloads.subtitle', list.length) : t('page.downloads.subtitle.empty'),
      list.length
        ? `<div class="list">${rows}</div>`
        : `<div class="empty">${icon('download')}<p>${escapeHtml(
            BZ.platform.isElectron ? t('page.downloads.empty') : t('page.downloads.previewOnly'),
          )}</p></div>`,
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
      case 'search':
        searchPage(entry);
        break;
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
    const entry = { kind, root: document.createElement('div'), tab, state: {}, query: (tab && tab.query) || '' };
    entry.root.className = 'page';
    container.appendChild(entry.root);
    mounted.add(entry);

    if (kind === 'search') {
      searchPage(entry);
    } else if (kind === 'settings') {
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
    if (kind === 'settings' || kind === 'external') {
      refresh('settings');
      refresh('search');
    }
    if (kind === 'history' || kind === 'external') refresh('history');
    if (kind === 'bookmarks' || kind === 'external') refresh('bookmarks');
  });
})();
