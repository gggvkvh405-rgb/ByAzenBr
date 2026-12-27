/** Хром браузера: полоса вкладок, тулбар, умная строка с подсказками. */
import { state, activeTab, subscribe, get, setSetting, emit, persistTabs } from './state.js';
import { api } from './api.js';
import * as engine from './engine.js';
import { $, $$, icon, esc, toast, letterFavicon } from './ui.js';
import { prettyUrl, isInternal } from './url.js';

let suggestItems = [];
let suggestIndex = -1;
let suggestTimer = null;

export function initChrome() {
  applyStaticIcons();
  $('#tabAdd').addEventListener('click', () => engine.addTab('byazen://newtab'));
  $('#tabstrip').addEventListener('click', onTabStripClick);
  $('#tabstrip').addEventListener('auxclick', (e) => {
    const el = e.target.closest('.tab');
    if (el && e.button === 1) engine.closeTab(el.dataset.id);
  });
  initDrag();
  initToolbar();
  initOmnibox();
  subscribe((scope) => {
    if (scope === 'boot' || scope === 'tabs' || scope === 'all') {
      renderTabs();
      renderToolbar();
    }
  });
  window.addEventListener('resize', debounceRender);
}

const debounceRender = (() => {
  let t;
  return () => {
    clearTimeout(t);
    t = setTimeout(() => renderTabs(), 120);
  };
})();

function applyStaticIcons() {
  const map = {
    '#navBack': 'back',
    '#navFwd': 'forward',
    '#navReload': 'reload',
    '#navHome': 'home',
    '#omnStar': 'star',
    '#omnReader': 'reader',
    '#secChip': 'shield',
    '#btnDownloads': 'download',
    '#btnHistory': 'clock',
    '#btnBookmarks': 'bookmark',
    '#btnMenu': 'menu',
    '#btnZoomIn': 'plus',
    '#btnZoomOut': 'minus',
  };
  for (const [sel, name] of Object.entries(map)) {
    const node = $(sel);
    if (node && !node.dataset.iconed) {
      node.innerHTML = icon(name);
      node.dataset.iconed = '1';
    }
  }
}

function onTabStripClick(e) {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  if (e.target.closest('.tab-close')) {
    engine.closeTab(tab.dataset.id);
    return;
  }
  if (e.target.closest('.tab-pin')) {
    const t = engine.tabById(tab.dataset.id);
    if (t) {
      t.pinned = !t.pinned;
      renderTabs();
    }
    return;
  }
  engine.activateTab(tab.dataset.id);
}

function initDrag() {
  const strip = $('#tabstrip');
  let dragged = null;
  strip.addEventListener('dragstart', (e) => {
    const el = e.target.closest('.tab');
    if (!el) return;
    dragged = el.dataset.id;
    el.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragged);
  });
  strip.addEventListener('dragover', (e) => {
    if (!dragged) return;
    e.preventDefault();
    const el = e.target.closest('.tab');
    if (!el || el.dataset.id === dragged) return;
    const rect = el.getBoundingClientRect();
    const after = e.clientX > rect.left + rect.width / 2;
    strip.insertBefore($(`.tab[data-id="${dragged}"]`), after ? el.nextSibling : el);
  });
  strip.addEventListener('dragend', () => {
    const el = dragged && $(`.tab[data-id="${dragged}"]`);
    el?.classList.remove('dragging');
    const ids = $$('.tab', strip).map((n) => n.dataset.id);
    dragged = null;
    if (ids.length === state.tabs.length) {
      state.tabs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      renderTabs();
      persistTabs(true);
    }
  });
}

export function renderTabs() {
  const strip = $('#tabstrip');
  if (!strip) return;
  strip.innerHTML = state.tabs
    .map((t) => {
      const isActive = t.id === state.activeTabId;
      const fav = t.favicon || (isInternal(t.url) ? '' : letterFavicon(t.url));
      const host = isInternal(t.url) ? 'byazen' : engine.hostOf(t.url);
      return `<div class="tab${isActive ? ' active' : ''}${t.pinned ? ' pinned' : ''}" data-id="${t.id}" draggable="true" title="${esc(t.title || '')}\n${esc(host || '')}">
        ${
          isInternal(t.url)
            ? `<span class="tab-fav tab-fav-internal">${icon('home')}</span>`
            : `<img class="tab-fav" src="${esc(fav)}" alt="" onerror="this.src='${letterFavicon(t.url)}'">`
        }
        <span class="tab-title">${esc(t.title || 'ByAzen')}</span>
        ${t.loading ? '<span class="tab-spin"></span>' : ''}
        <button class="tab-close" title="Закрыть (Ctrl+W)">${icon('close')}</button>
      </div>`;
    })
    .join('');
  const active = $(`.tab.active`, strip);
  active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const count = $('#tabCount');
  if (count) count.textContent = String(state.tabs.length);
}

export function renderToolbar() {
  const tab = activeTab();
  const internal = !tab || isInternal(tab.url);
  $('#navBack').disabled = !tab || tab.stackIndex <= 0;
  $('#navFwd').disabled = !tab || tab.stackIndex >= tab.stack.length - 1;
  $('#navReload').innerHTML = tab?.loading ? icon('close') : icon('reload');
  $('#navReload').title = tab?.loading ? 'Остановить (Esc)' : 'Обновить (Ctrl+R)';
  const input = $('#omninput');
  if (document.activeElement !== input) {
    input.value = internal ? '' : prettyUrl(tab.url);
    input.dataset.host = internal ? '' : engine.hostOf(tab.url);
  }
  input.placeholder = internal ? 'Search or enter address' : 'Введите запрос или адрес';
  const bookmarked = !internal && state.bookmarks.some((b) => b.url === tab.url);
  const star = $('#omnStar');
  star.classList.toggle('on', bookmarked);
  star.innerHTML = icon(bookmarked ? 'star-filled' : 'star');
  star.title = bookmarked ? 'Убрать из закладок' : 'В закладки (Ctrl+D)';
  const mode = $('#modeChip');
  if (mode) {
    const engineMode = engine.engineMode();
    mode.textContent = engineMode === 'direct' ? 'direct' : 'proxy';
    mode.dataset.mode = engineMode;
  }
  const lock = $('#secChip');
  if (lock && tab) {
    const secure = !internal && /^https:/i.test(tab.url);
    lock.innerHTML = icon(secure ? 'lock' : internal ? 'shield' : 'unlock');
    lock.dataset.secure = String(secure);
    lock.title = internal ? 'Внутренняя страница ByAzen' : secure ? 'HTTPS-соединение' : 'Незащищённое соединение';
  }
  $('#omnReader')?.toggleAttribute('disabled', internal);
  renderDownloadBadge();
  $('#zoomValue') && ($('#zoomValue').textContent = `${Math.round((get('browser.zoom', 1) || 1) * 100)}%`);
}

function renderDownloadBadge() {
  const host = $('#btnDownloads');
  if (!host) return;
  host.querySelector('.badge')?.remove();
  const count = state.downloads.filter((d) => Date.now() - (d.ts || 0) < 86400000).length;
  if (count) host.insertAdjacentHTML('beforeend', `<span class="badge">${count > 9 ? '9+' : count}</span>`);
}

function initToolbar() {
  $('#navBack').addEventListener('click', () => engine.goBack());
  $('#navFwd').addEventListener('click', () => engine.goForward());
  $('#navHome').addEventListener('click', () => goHome());
  $('#navReload').addEventListener('click', () => {
    const tab = activeTab();
    if (tab?.loading) engine.stopLoading(tab);
    else engine.reload(tab);
  });
  $('#omnStar').addEventListener('click', () => toggleBookmark());
  $('#omnReader').addEventListener('click', () => import('./reader.js').then((m) => m.open()));
  $('#secChip').addEventListener('click', () => import('./panels.js').then((m) => m.openPageInfo()));
  $('#modeChip').addEventListener('click', () => {
    const tab = activeTab();
    if (!tab || isInternal(tab.url)) return toast('Режим движка меняется в Настройках → Движок');
    engine.setTabMode(tab, engine.engineMode() === 'proxy' ? 'direct' : 'proxy');
  });
  $('#btnDownloads').addEventListener('click', () => import('./panels.js').then((m) => m.openDrawer('downloads')));
  $('#btnHistory').addEventListener('click', () => import('./panels.js').then((m) => m.openDrawer('history')));
  $('#btnBookmarks').addEventListener('click', () => import('./panels.js').then((m) => m.openDrawer('bookmarks')));
  $('#btnMenu').addEventListener('click', (e) => import('./panels.js').then((m) => m.openMenu(e.currentTarget)));
  for (const [sel, action] of [
    ['#btnZoomOut', -0.1],
    ['#btnZoomIn', 0.1],
  ]) {
    $(sel)?.addEventListener('click', () => zoomBy(action));
  }
}

export function zoomBy(delta) {
  const current = Number(get('browser.zoom', 1)) || 1;
  const next = Math.min(2, Math.max(0.5, Math.round((current + delta) * 10) / 10));
  setSetting('browser.zoom', next);
  engine.setZoom(next);
  renderToolbar();
  toast(`Масштаб ${Math.round(next * 100)}%`, { timeout: 1400 });
}

export function goHome() {
  const tab = activeTab();
  const home = get('browser.homePage', 'byazen://newtab');
  if (tab) engine.navigate(tab, home || 'byazen://newtab');
}

/* ----------------------------- умная строка ----------------------------- */

function initOmnibox() {
  const input = $('#omninput');
  const box = $('#suggest');

  input.addEventListener('focus', () => {
    const tab = activeTab();
    if (tab && !isInternal(tab.url)) input.value = tab.url;
    input.select();
    box.classList.add('open');
    fetchSuggestions(input.value.replace(/^https?:\/\//, ''));
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      box.classList.remove('open');
      renderToolbar();
    }, 140);
  });

  input.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(() => fetchSuggestions(input.value), 180);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      suggestIndex = (suggestIndex + (e.key === 'ArrowDown' ? 1 : -1) + suggestItems.length) % Math.max(1, suggestItems.length);
      paintSuggestions();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = suggestIndex >= 0 ? suggestItems[suggestIndex] : null;
      const value = chosen?.url || input.value;
      closeSuggest();
      const url = engine.openInput(value);
      input.blur();
      if (url) toastUrl(url);
    } else if (e.key === 'Escape') {
      closeSuggest();
      input.blur();
    } else if (e.key === 'Delete' && suggestIndex >= 0 && suggestItems[suggestIndex]?.type === 'history') {
      const item = suggestItems[suggestIndex];
      api.removeHistory(item.id).catch(() => {});
      state.history = state.history.filter((h) => h.id !== item.id);
      fetchSuggestions(input.value);
    }
  });

  box.addEventListener('mousedown', (e) => {
    const row = e.target.closest('.suggestion');
    if (!row) return;
    e.preventDefault();
    const item = suggestItems[Number(row.dataset.i)];
    if (!item) return;
    closeSuggest();
    if (item.newTab) engine.addTab(item.url);
    else engine.openInput(item.url);
    $('#omninput').blur();
  });
}

function toastUrl(url) {
  if (isInternal(url)) return;
  /* тихое подтверждение: адрес уже в строке */
}

function closeSuggest() {
  $('#suggest').classList.remove('open');
  suggestIndex = -1;
}

async function fetchSuggestions(q) {
  const query = String(q || '').trim();
  const box = $('#suggest');
  if (!query) {
    suggestItems = quickItems();
    box.classList.add('open');
    paintSuggestions();
    return;
  }
  try {
    const list = await api.suggest(query);
    suggestItems = list.map((s) => ({ ...s, id: s.id || s.url }));
  } catch {
    suggestItems = localSuggestions(query);
  }
  box.classList.add('open');
  paintSuggestions();
}

function quickItems() {
  const recent = state.history.slice(0, 5).map((h) => ({ type: 'history', text: h.title, url: h.url, note: 'Недавно', id: h.id }));
  const popular = (state.config?.popular || []).slice(0, 5).map((p) => ({ type: 'site', text: p.label, url: `https://${p.host}`, note: 'Популярное' }));
  suggestItems = [...recent, ...popular];
  return suggestItems;
}

function localSuggestions(query) {
  const needle = query.toLowerCase();
  const fromHistory = state.history.filter((h) => (h.title || '').toLowerCase().includes(needle) || h.url.toLowerCase().includes(needle)).slice(0, 6);
  const fromBookmarks = state.bookmarks.filter((b) => (b.title || '').toLowerCase().includes(needle) || b.url.toLowerCase().includes(needle)).slice(0, 4);
  return [
    ...fromBookmarks.map((b) => ({ type: 'bookmark', text: b.title, url: b.url, note: 'Закладка', id: b.id })),
    ...fromHistory.map((h) => ({ type: 'history', text: h.title, url: h.url, note: 'История', id: h.id })),
    { type: 'search', text: query, url: searchUrl(query), note: 'Поиск' },
  ];
}

function searchUrl(query) {
  const engineCfg = (state.config?.searchEngines || []).find((e) => e.id === get('browser.searchEngine'));
  return (engineCfg?.template || 'https://duckduckgo.com/?q={query}').replace('{query}', encodeURIComponent(query));
}

function paintSuggestions() {
  const box = $('#suggest');
  box.innerHTML = suggestItems
    .map((s, i) => {
      const kindIcon = { history: 'clock', bookmark: 'bookmark', search: 'search', site: 'globe' }[s.type] || 'search';
      const title = s.type === 'search' ? `Искать «${s.text}»` : esc(s.text || s.url);
      return `<button class="suggestion${i === suggestIndex ? ' sel' : ''}" data-i="${i}">
        <span class="sg-icon">${icon(kindIcon)}</span>
        <span class="sg-main">
          <span class="sg-title">${title}</span>
          <span class="sg-url">${esc(prettyUrl(s.url))}</span>
        </span>
        <span class="sg-note">${esc(s.note || '')}</span>
      </button>`;
    })
    .join('');
  if (!suggestItems.length) box.innerHTML = `<div class="suggest-empty">Нет предложений</div>`;
}

export function toggleBookmark(url, title) {
  const tab = activeTab();
  const target = url || tab?.url;
  if (!target || isInternal(target)) return toast('Здесь нечего сохранять');
  const existing = state.bookmarks.find((b) => b.url === target);
  if (existing) {
    state.bookmarks = state.bookmarks.filter((b) => b.id !== existing.id);
    api.removeBookmark(existing.id).catch(() => {});
    toast('Удалено из закладок');
  } else {
    const item = { id: `b_${Date.now().toString(36)}`, url: target, title: title || tab?.title || target, group: 'Закладки', ts: Date.now(), favicon: tab?.favicon || letterFavicon(target) };
    state.bookmarks.unshift(item);
    api.addBookmark(item).catch(() => {});
    toast('Добавлено в закладки ⌘', { action: { label: 'Список', onClick: () => import('./panels.js').then((m) => m.openDrawer('bookmarks')) } });
  }
  emitBookmarks();
  renderToolbar();
}

function emitBookmarks() {
  emit('bookmarks');
}

export { prettyUrl };
