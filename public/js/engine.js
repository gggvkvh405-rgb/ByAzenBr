/**
 * ByAzen · движок вкладок и навигации.
 * У каждой вкладки свой <iframe> (как в настоящем браузере — не теряется скролл и
 * состояние страницы), адрес сайта проходит через прокси-движок или грузится напрямую.
 */
import { state, activeTab, newTabObject, persistTabs, get, emit } from './state.js';
import { api } from './api.js';
import {
  proxySrc, targetFromFrameUrl, isInternal, internalPage, resolveInput, hostOf,
  looksLikeDownload, prettyUrl,
} from './url.js';
import { $, toast, showVeil, hideVeil, progress, debounce, letterFavicon } from './ui.js';

const frames = new Map();
const tabTimers = new Map();

export function tabById(id) {
  return state.tabs.find((t) => t.id === id) || null;
}

export function engineMode() {
  return get('browser.engineMode', 'proxy') === 'direct' ? 'direct' : 'proxy';
}

function sandboxValue() {
  const isolation = get('browser.isolation', 'compat');
  const base = 'allow-scripts allow-forms allow-modals allow-pointer-lock allow-downloads allow-presentation';
  return isolation === 'strict' ? base : `${base} allow-same-origin`;
}

export function frameFor(tab) {
  if (frames.has(tab.id)) return frames.get(tab.id);
  const iframe = document.createElement('iframe');
  iframe.className = 'frame';
  iframe.dataset.tab = tab.id;
  iframe.setAttribute('sandbox', sandboxValue());
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.setAttribute('title', 'Содержимое вкладки');
  iframe.addEventListener('load', () => onFrameLoad(tab, iframe));
  const host = $('#frameHost');
  host.append(iframe);
  frames.set(tab.id, iframe);
  return iframe;
}

export function destroyFrame(tabId) {
  const f = frames.get(tabId);
  if (f) {
    f.remove();
    frames.delete(tabId);
  }
}

export function refreshSandbox() {
  for (const [id, f] of frames) {
    f.setAttribute('sandbox', sandboxValue());
    const tab = tabById(id);
    if (tab && tab.url && !isInternal(tab.url)) navigate(tab, tab.url, { pushStack: false, force: true });
  }
}

function buildSrc(tab, url) {
  if (engineMode() === 'direct') return url;
  return proxySrc(url);
}

/* ----------------------------- навигация ----------------------------- */

export function openInput(raw, opts = {}) {
  const tab = opts.tabId ? tabById(opts.tabId) : activeTab();
  if (!tab) return addTab(raw, opts);
  const url = resolveInput(raw, {
    template: (state.config?.searchEngines || []).find((e) => e.id === get('browser.searchEngine'))?.template,
    httpsFirst: get('browser.httpsFirst', true),
  });
  if (!url) return null;
  if (opts.newTab) return addTab(url, { background: opts.background });
  if (looksLikeDownload(url) && !isInternal(url)) return startDownload(url);
  navigate(tab, url, { pushStack: opts.pushStack !== false });
  return url;
}

export function navigate(tab, url, { pushStack = true, force = false } = {}) {
  if (!tab) return;
  const next = String(url || '').trim();
  if (!next) return;
  const page = internalPage(next);

  if (!force && next === tab.url && page) {
    emit('tabs');
    return next;
  }

  tab.url = next;
  if (page) {
    tab.title = { newtab: 'Новая вкладка', reader: 'Режим чтения', help: 'Справка ByAzen', about: 'О ByAzen' }[page.page] || 'ByAzen';
    tab.favicon = '';
    tab.loading = false;
    hideVeil();
    progress.done();
    if (page.page !== 'newtab') openInternal(page, tab);
  } else {
    tab.title = prettyUrl(next);
    tab.favicon = tab.favicon || letterFavicon(next);
    tab.loading = true;
    progress.start();
    hideVeil();
    const iframe = frameFor(tab);
    const src = buildSrc(tab, next);
    if (iframe.getAttribute('src') !== src || force) iframe.setAttribute('src', src);
    clearTimeout(tabTimers.get(tab.id));
    tabTimers.set(
      tab.id,
      setTimeout(() => {
        if (tab.loading) {
          tab.loading = false;
          progress.done();
          showVeil({
            tone: 'warn',
            title: 'Страница грузится слишком долго',
            url: next,
            body: 'Сайт не откликнулся за 20 секунд. Такое бывает у тяжёлых SPA и у страниц, которые запрещают встраивание.',
            actions: [
              { label: 'Открыть напрямую', icon: 'external', onClick: () => openExternal(next) },
              { label: 'Повторить', primary: true, icon: 'reload', onClick: () => navigate(tab, next, { pushStack: false, force: true }) },
            ],
          });
        }
      }, 20000),
    );
    loadMeta(tab, next);
    logVisit(tab);
  }

  if (pushStack) {
    tab.stack = tab.stack.slice(0, tab.stackIndex + 1);
    if (tab.stack[tab.stack.length - 1] !== next) tab.stack.push(next);
    tab.stackIndex = tab.stack.length - 1;
    if (tab.stack.length > 60) {
      tab.stack = tab.stack.slice(-60);
      tab.stackIndex = tab.stack.length - 1;
    }
  }
  emit('tabs');
  persistTabs();
  return next;
}

function openInternal(page, tab) {
  // внутренние страницы открываем панелями (легче, чем полноценные tab-chrome страницы)
  setTimeout(() => {
    if (page.page === 'reader') return import('./reader.js').then((m) => m.open(page.params.get('url') || tab.url));
    if (page.page === 'help' || page.page === 'about') return import('./panels.js').then((m) => m.openHelp());
    const map = { history: 'history', bookmarks: 'bookmarks', downloads: 'downloads', settings: 'settings', customize: 'customize' };
    const target = map[page.page];
    if (target) import('./panels.js').then((m) => m.openDrawer(target));
  }, 0);
}

export function addTab(url = 'byazen://newtab', { background = false, index } = {}) {
  const tab = newTabObject({ url: isInternal(url) || /^https?:/i.test(url) ? url : url });
  if (!isInternal(url)) tab.stack = [url];
  if (Number.isInteger(index)) state.tabs.splice(index, 0, tab);
  else state.tabs.push(tab);
  if (!background) state.activeTabId = tab.id;
  if (!isInternal(url)) navigate(tab, url, { pushStack: false });
  emit('tabs');
  persistTabs();
  return tab;
}

export function activateTab(id) {
  const tab = tabById(id) || state.tabs[0];
  if (!tab) return;
  state.activeTabId = tab.id;
  emit('tabs');
  ensureLoaded(tab);
  persistTabs();
  return tab;
}

/** Вкладки, восстановленные из сессии, грузятся лениво — при первом показе. */
export function ensureLoaded(tab) {
  if (!tab || isInternal(tab.url)) return;
  const frame = frames.get(tab.id);
  if (!frame || !frame.getAttribute('src')) navigate(tab, tab.url, { pushStack: false });
}

export function closeTab(id = state.activeTabId) {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx === -1) return;
  const wasActive = state.activeTabId === id;
  destroyFrame(id);
  state.tabs.splice(idx, 1);
  if (!state.tabs.length) state.tabs.push(newTabObject());
  if (wasActive) {
    const neighbor = state.tabs[Math.min(idx, state.tabs.length - 1)];
    state.activeTabId = neighbor.id;
  }
  emit('tabs');
  persistTabs(true);
}

export function moveTab(id, toIndex) {
  const from = state.tabs.findIndex((t) => t.id === id);
  if (from === -1) return;
  const [tab] = state.tabs.splice(from, 1);
  state.tabs.splice(clampIndex(toIndex), 0, tab);
  emit('tabs');
  persistTabs();
  function clampIndex(i) {
    return Math.max(0, Math.min(state.tabs.length, Number(i) || 0));
  }
}

export function goBack(tab = activeTab()) {
  if (!tab || tab.stackIndex <= 0) return false;
  tab.stackIndex -= 1;
  navigate(tab, tab.stack[tab.stackIndex], { pushStack: false });
  return true;
}

export function goForward(tab = activeTab()) {
  if (!tab || tab.stackIndex >= tab.stack.length - 1) return false;
  tab.stackIndex += 1;
  navigate(tab, tab.stack[tab.stackIndex], { pushStack: false });
  return true;
}

export function reload(tab = activeTab(), { hard = false } = {}) {
  if (!tab) return;
  if (isInternal(tab.url)) return navigate(tab, tab.url, { pushStack: false, force: true });
  const iframe = frameFor(tab);
  if (hard || !sameOrigin(iframe)) {
    return navigate(tab, tab.url, { pushStack: false, force: true });
  }
  try {
    tab.loading = true;
    progress.start();
    iframe.contentWindow.location.reload();
  } catch {
    navigate(tab, tab.url, { pushStack: false, force: true });
  }
}

export function stopLoading(tab = activeTab()) {
  if (!tab) return;
  const iframe = frames.get(tab.id);
  tab.loading = false;
  progress.done();
  try {
    iframe?.contentWindow?.stop();
  } catch {
    if (iframe) navigate(tab, tab.url, { pushStack: false, force: true });
  }
}

function sameOrigin(iframe) {
  if (engineMode() === 'direct') return false;
  return get('browser.isolation', 'compat') !== 'strict';
}

export function openExternal(url) {
  if (!/^https?:\/\//i.test(String(url || ''))) return toast('Не веб-адрес');
  const w = window.open(url, '_blank', 'noopener,noreferrer');
  if (!w) toast('Браузер заблокировал новую системную вкладку — разрешите всплывающие окна', { kind: 'error' });
}

/* ----------------------------- загрузки ----------------------------- */

export function nameOf(url) {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || u.hostname);
  } catch {
    return 'download';
  }
}

export function startDownload(url) {
  const item = {
    id: `d_${Date.now().toString(36)}`,
    url,
    filename: nameOf(url),
    bytes: 0,
    mime: '',
    status: 'started',
    ts: Date.now(),
  };
  state.downloads.unshift(item);
  emit('downloads');
  api.addDownload(item).catch(() => {});
  const a = document.createElement('a');
  a.href = proxySrc(url);
  a.download = item.filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  toast(`Загрузка: ${item.filename}`, { kind: 'ok' });
  return url;
}

/* ----------------------------- история/метаданные ----------------------------- */

const logVisit = debounce((tab) => {
  if (get('privacy.history', true) === false) return;
  if (isInternal(tab.url)) return;
  const entry = { url: tab.url, title: tab.title, ts: Date.now() };
  state.history.unshift(entry);
  state.history = state.history.filter((h, i, arr) => arr.findIndex((x) => x.url === h.url) === i).slice(0, 400);
  emit('history');
  api.logHistory(entry.url, entry.title).catch(() => {});
}, 1200);

export function loadMeta(tab, url) {
  if (isInternal(url)) return;
  api
    .meta(url)
    .then((meta) => {
      if (tab.url !== url && tab.url !== meta.url) return;
      if (meta.title) tab.title = meta.title.slice(0, 200);
      if (meta.favicon) tab.favicon = meta.favicon;
      emit('tabs');
      persistTabs();
    })
    .catch(() => {});
}

function onFrameLoad(tab, iframe) {
  clearTimeout(tabTimers.get(tab.id));
  tab.loading = false;
  progress.done();
  try {
    const doc = iframe.contentDocument;
    if (doc && doc.body) {
      const isErr = /ByAzen не смог открыть страницу/.test(doc.title || '') || doc.querySelector('.card') && doc.querySelector('script')?.textContent?.includes('naverror');
      if (!isErr && doc.title) tab.title = doc.title.slice(0, 200);
      const link = doc.querySelector("link[rel~='icon'], link[rel='shortcut icon']");
      if (link?.href) tab.favicon = link.href;
      if (!isErr) hideVeil();
    }
  } catch {
    /* strict isolation или direct-режим: читаем только то, что доступно */
  }
  emit('tabs');
  persistTabs();
}

/* ----------------------------- сообщения из фрейма ----------------------------- */

window.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.__byazen !== 1) return;
  const frame = [...frames.values()].find((f) => f.contentWindow === event.source);
  if (!frame) return;
  const tab = tabById(frame.dataset.tab);
  if (!tab) return;
  const payload = data.payload;

  switch (data.type) {
    case 'navigate': {
      const url = typeof payload === 'string' ? payload : payload?.url;
      if (!url) break;
      if (looksLikeDownload(url)) break;
      navigate(tab, url);
      break;
    }
    case 'open': {
      const url = typeof payload === 'string' ? payload : payload?.url;
      const foreground = typeof payload === 'object' ? payload.foreground !== false : true;
      if (url) addTab(url, { background: !foreground });
      break;
    }
    case 'url': {
      const url = String(payload || '');
      const real = url.startsWith('http') ? url : targetFromFrameUrl(url) || url;
      if (real && /^https?:/i.test(real)) {
        tab.url = real;
        tab.stack[tab.stackIndex] = real;
        emit('tabs');
        persistTabs();
      }
      break;
    }
    case 'title': {
      const t = String(payload || '').trim();
      if (t && tab.title !== t) {
        tab.title = t.slice(0, 200);
        emit('tabs');
      }
      break;
    }
    case 'anchor': {
      const hash = String(payload || '');
      try {
        const u = new URL(tab.url);
        u.hash = hash;
        tab.url = u.href;
        tab.stack[tab.stackIndex] = tab.url;
        emit('tabs');
      } catch {
        /* noop */
      }
      break;
    }
    case 'naverror': {
      const info = payload || {};
      showVeil({
        tone: 'error',
        title: info.code === 'BLOCKED_HOST' || info.code === 'BLOCKED_IP' ? 'Адрес заблокирован защитой' : 'Страница не открылась',
        code: info.code,
        url: info.url || tab.url,
        body: info.message || 'Прокси-движок не смог получить ответ.',
        actions: [
          { label: 'Открыть напрямую', primary: true, icon: 'external', onClick: () => openExternal(info.url || tab.url) },
          { label: 'Режим «Напрямую»', icon: 'layers', onClick: () => setTabMode(tab, 'direct') },
          { label: 'Ещё раз', icon: 'reload', onClick: () => navigate(tab, info.url || tab.url, { pushStack: false, force: true }) },
        ],
      });
      break;
    }
    case 'post-blocked':
      toast('POST-форма: прокси умеет только GET. Откройте сайт напрямую.', {
        action: { label: 'Напрямую', onClick: () => openExternal(typeof payload === 'string' ? payload : tab.url) },
      });
      break;
    case 'toast':
      toast(String(payload || ''));
      break;
    case 'ready':
      break;
    default:
      break;
  }
});

export function setTabMode(tab = activeTab(), mode) {
  if (!tab || isInternal(tab.url)) return;
  tab.mode = mode;
  const iframe = frames.get(tab.id);
  if (iframe) iframe.setAttribute('src', mode === 'direct' ? tab.url : proxySrc(tab.url));
  toast(mode === 'direct' ? 'Режим «напрямую»: сайт сам решает, показывать ли себя во фрейме' : 'Режим прокси: фрейм-ограничения снимаются', { kind: 'info' });
  emit('tabs');
}

export function setZoom(value) {
  const z = Number(value) || 1;
  for (const f of frames.values()) f.style.zoom = String(z);
}

/** Прячет/показывает iframe вкладок; мусорные фреймы удалённых вкладок выкидывает. */
export function syncFrames(activeId) {
  for (const [id, frame] of frames) {
    const tab = tabById(id);
    if (!tab) {
      frame.remove();
      frames.delete(id);
      continue;
    }
    const visible = id === activeId && !isInternal(tab.url);
    frame.classList.toggle('active', visible);
    frame.classList.toggle('idle', !visible);
  }
}

export function closeBackgroundTabs() {
  const active = activeTab();
  for (const t of [...state.tabs]) {
    if (t.id !== active?.id && frames.has(t.id)) destroyFrame(t.id);
  }
  toast('Фоновые страницы выгружены из памяти', { kind: 'ok' });
}

export { prettyUrl, hostOf };
