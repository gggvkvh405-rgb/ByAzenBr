/* ByAzen — address & search bar: URL detection, search fallback, suggestions. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, prettyUrl, hostOf, favicon } = BZ.util;
  const icon = (...args) => BZ.icon(...args);

  const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|.*\.local|.*\.test|.*\.localhost)(:\d+)?(\/.*)?$/i;
  const IP_HOST = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/;
  const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d+)?(\/.*)?$/i;

  const t = (key, vars) => BZ.t(key, vars);

  function currentEngine() {
    const settings = BZ.store.settings();
    return BZ.SEARCH_ENGINES[settings.searchEngine] || BZ.SEARCH_ENGINES.byazen;
  }

  function searchUrl(query) {
    return currentEngine().search.replace('%s', encodeURIComponent(query));
  }

  /* "ByAzen Search" is an internal page, so a query becomes byazen://search?q=… */
  function search(input) {
    const engine = currentEngine();
    const url = searchUrl(input);
    if (engine.internal) {
      return { kind: 'internal', page: 'search', url, query: input, search: true };
    }
    return { kind: 'search', query: input, url };
  }

  function parse(raw) {
    const input = String(raw == null ? '' : raw).trim();
    if (!input) return { kind: 'internal', page: 'newtab', url: 'byazen://newtab' };

    if (/^byazen:\/\//i.test(input)) {
      const rest = input.replace(/^byazen:\/\//i, '');
      const [pathPart, queryPart] = rest.split('?');
      const page = pathPart.replace(/\/+$/, '').split(/[/#]/)[0].toLowerCase();
      const known = BZ.INTERNAL_PAGES[page];
      if (!known) return { kind: 'internal', page: 'newtab', url: 'byazen://newtab' };
      if (page === 'search') {
        const query = new URLSearchParams(queryPart || '').get('q') || '';
        return {
          kind: 'internal',
          page: 'search',
          query,
          url: query ? `byazen://search?q=${encodeURIComponent(query)}` : 'byazen://search',
        };
      }
      return { kind: 'internal', page, url: known.url };
    }

    if (/^about:blank$/i.test(input)) return { kind: 'internal', page: 'newtab', url: 'byazen://newtab' };

    // "localhost:3000" / "example.com:8080" look like URL schemes but are hosts.
    const hostPort = input.match(/^([a-z0-9.-]+):(\d+)([/?#].*)?$/i);
    if (hostPort) {
      const host = hostPort[1];
      const scheme = LOCAL_HOSTS.test(host) || IP_HOST.test(host) || /\.local$/i.test(host) ? 'http' : 'https';
      return { kind: 'web', url: `${scheme}://${input}` };
    }

    const scheme = input.match(/^([a-z][a-z0-9+.-]*):/i);
    if (scheme) {
      const protocol = scheme[1].toLowerCase();
      if (protocol === 'http' || protocol === 'https' || protocol === 'file' || protocol === 'ftp') {
        try {
          return { kind: 'web', url: new URL(input).toString() };
        } catch {
          return search(input);
        }
      }
      return search(input);
    }

    if (!/\s/.test(input)) {
      const base = input.split(/[/?#]/)[0];
      if (LOCAL_HOSTS.test(input) || IP_HOST.test(base)) {
        return { kind: 'web', url: `http://${input}` };
      }
      if (DOMAIN.test(input) && !input.endsWith('.')) {
        const host = base.split(':')[0];
        const hasTld = /\.[a-z]{2,}$/i.test(host);
        if (hasTld) return { kind: 'web', url: `https://${input}` };
      }
      if (/^[\w-]+\.[a-z]{2,}$/i.test(input)) return { kind: 'web', url: `https://${input}` };
    }

    return search(input);
  }

  function displayUrl(tab) {
    if (!tab) return '';
    if (tab.kind === 'internal') return tab.url || `byazen://${tab.page || 'newtab'}`;
    return tab.url || '';
  }

  /* --------------------------------------------------------- suggestions */

  const Suggest = {
    input: null,
    items: [],
    index: -1,
    node: null,

    build(query) {
      const trimmed = query.trim();
      const lower = trimmed.toLowerCase();
      const settings = BZ.store.settings();
      const history = BZ.store.state.history;
      const bookmarks = BZ.store.state.bookmarks;
      const items = [];

      const matches = (entry) =>
        !trimmed ||
        (entry.title || '').toLowerCase().includes(lower) ||
        (entry.url || '').toLowerCase().includes(lower);

      if (!trimmed) {
        const seen = new Set();
        for (const entry of history.slice(0, 6)) {
          if (seen.has(entry.url)) continue;
          seen.add(entry.url);
          items.push({ type: 'history', title: entry.title || entry.url, url: entry.url, favicon: entry.favicon, hint: prettyUrl(entry.url) });
        }
        for (const entry of bookmarks.slice(0, 3)) {
          if (seen.has(entry.url)) continue;
          seen.add(entry.url);
          items.push({ type: 'bookmark', title: entry.title || entry.url, url: entry.url, favicon: entry.favicon, hint: prettyUrl(entry.url) });
        }
        return items.slice(0, 8);
      }

      const route = parse(trimmed);
      const engine = BZ.SEARCH_ENGINES[settings.searchEngine] || BZ.SEARCH_ENGINES.byazen;

      if (route.kind === 'search') {
        items.push({
          type: 'search',
          title: trimmed,
          url: route.url,
          icon: 'search',
          hint: `Search with ${engine.name}`,
        });
      } else if (route.kind === 'internal' && route.page === 'search') {
        items.push({
          type: 'search',
          title: trimmed,
          url: route.url,
          icon: 'search',
          hint: `Search with ${engine.name}`,
        });
      } else if (route.kind === 'web') {
        items.push({
          type: 'url',
          title: route.url,
          url: route.url,
          icon: 'globe',
          hint: t('omni.aria'),
        });
      } else if (route.kind === 'internal') {
        items.push({
          type: 'url',
          title: `byazen://${route.page}`,
          url: route.url,
          icon: 'sparkle',
          hint: t('search.title'),
        });
      }

      const used = new Set(items.map((item) => item.url));
      for (const entry of history) {
        if (items.length >= 8) break;
        if (used.has(entry.url) || !matches(entry)) continue;
        used.add(entry.url);
        items.push({ type: 'history', title: entry.title || entry.url, url: entry.url, favicon: entry.favicon, hint: prettyUrl(entry.url) });
      }
      for (const entry of bookmarks) {
        if (items.length >= 8) break;
        if (used.has(entry.url) || !matches(entry)) continue;
        used.add(entry.url);
        items.push({ type: 'bookmark', title: entry.title || entry.url, url: entry.url, favicon: entry.favicon, hint: prettyUrl(entry.url) });
      }

      return items;
    },

    open(input) {
      const value = input.value;
      this.input = input;
      this.items = this.build(value);
      this.index = -1;
      if (!this.items.length) {
        this.close();
        return;
      }
      const node = (this.node = this.node || document.getElementById('suggest'));
      node.innerHTML = this.items
        .map((item, index) => {
          const tile = item.icon
            ? `<span class="favicon favicon--glyph" style="--fav-size:16px">${icon(item.icon)}</span>`
            : favicon({ title: item.title, url: item.url, favicon: item.favicon }, 18);
          return `<button class="suggest-item" role="option" data-index="${index}" type="button">
            <span class="suggest-tile">${tile}</span>
            <span class="suggest-text">
              <span class="suggest-title">${escapeHtml(item.title)}</span>
              <span class="suggest-hint">${escapeHtml(item.hint || '')}</span>
            </span>
            ${item.type === 'search' || item.type === 'url' ? `<span class="suggest-badge">${icon(item.type === 'search' ? 'search' : 'go')}</span>` : ''}
          </button>`;
        })
        .join('');
      node.hidden = false;

      const rect = input.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 460), window.innerWidth - 24);
      const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
      node.style.width = `${width}px`;
      node.style.left = `${left}px`;
      node.style.top = `${rect.bottom + 8}px`;
      node.classList.toggle('suggest--hero', input.classList.contains('nt-search-input'));
    },

    close() {
      if (this.node) this.node.hidden = true;
      this.index = -1;
      this.items = [];
    },

    move(direction) {
      if (!this.items.length) return;
      this.index = (this.index + direction + this.items.length) % this.items.length;
      const node = this.node;
      node.querySelectorAll('.suggest-item').forEach((element, index) => {
        element.classList.toggle('is-active', index === this.index);
      });
      const active = node.querySelector('.suggest-item.is-active');
      if (active) active.scrollIntoView({ block: 'nearest' });
    },

    take(index) {
      const item = this.items[Number.isInteger(index) ? index : this.index >= 0 ? this.index : 0];
      if (!item) return false;
      this.close();
      BZ.nav.open(item.url);
      return true;
    },
  };

  document.addEventListener('mousedown', (event) => {
    const item = event.target.closest('.suggest-item');
    if (item) {
      event.preventDefault();
      Suggest.take(Number(item.dataset.index));
      return;
    }
    if (!event.target.closest('#suggest') && !event.target.closest('.omni') && !event.target.closest('.nt-search')) {
      Suggest.close();
    }
  });

  window.addEventListener('resize', () => Suggest.close());
  window.addEventListener('blur', () => Suggest.close());

  /** Wire an input + its form to the suggestion engine. */
  function attach(input, form) {
    if (!input) return;

    input.addEventListener('focus', () => {
      input.select();
      if (input.value.trim()) Suggest.open(input);
    });

    input.addEventListener('click', () => {
      if (input.value.trim()) Suggest.open(input);
    });

    input.addEventListener('input', () => Suggest.open(input));

    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!Suggest.items.length) Suggest.open(input);
        Suggest.move(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        Suggest.move(-1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (!Suggest.take()) {
          BZ.nav.open(input.value);
          input.blur();
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (Suggest.node && !Suggest.node.hidden) {
          Suggest.close();
        } else {
          BZ.omnibox.syncFromActive();
          input.blur();
        }
      }
    });

    if (form) {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!Suggest.take()) BZ.nav.open(input.value);
        input.blur();
      });
    }
  }

  BZ.omnibox = {
    parse,
    searchUrl,
    displayUrl,
    attach,
    suggest: Suggest,
    engine: currentEngine,

    setValue(value) {
      const compact = document.getElementById('omniInput');
      const hero = document.getElementById('ntInput');
      for (const input of [compact, hero]) {
        if (!input) continue;
        if (document.activeElement !== input) input.value = value || '';
      }
    },

    syncFromActive() {
      const tab = BZ.nav && BZ.nav.active && BZ.nav.active();
      // Keep the hero and compact inputs clean on the new tab page.
      const value = tab && tab.page !== 'newtab' ? displayUrl(tab) : '';
      this.setValue(value);
      if (BZ.app) BZ.app.syncAddressState(tab);
    },

    focus(selectAll = true) {
      const heroMode =
        document.body.classList.contains('is-newtab') && document.body.classList.contains('chrome-hidden');
      const target = heroMode ? document.getElementById('ntInput') : document.getElementById('omniInput');
      if (!target) return;
      target.focus();
      if (selectAll) target.select();
    },
  };
})();
