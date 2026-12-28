'use strict';
/* ByAzen — DARK / MINIMAL / FOCUS
   A real desktop browser (Electron <webview> tabs) with a monochrome
   new-tab page. State is kept locally via the main process (or
   localStorage when the renderer is opened in a plain browser). */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const api = window.byazen && window.byazen.isElectron ? window.byazen : null;
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
const KBD_LABEL = IS_MAC ? '⌘K' : 'Ctrl K';
document.body.classList.toggle('electron', !!api);

let _uid = 0;
const uid = () => `t${Date.now().toString(36)}${(_uid++).toString(36)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ------------------------------------------------------------------ icons */
const svg = (inner, filled = false) =>
  `<svg viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const I = {
  back: svg('<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>'),
  forward: svg('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'),
  reload: svg('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>'),
  home: svg('<path d="m3 11 9-8 9 8"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  star: svg('<path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>'),
  shield: svg('<path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/><path d="m9 11.5 2 2 4-4.5"/>'),
  puzzle: svg('<path d="M14 3a1 1 0 0 1 1 1v2a2 2 0 0 0 2 2h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-2a2 2 0 0 0-2 2v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-2a2 2 0 0 0-2-2H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h2a2 2 0 0 0 2-2V4a1 1 0 0 1 1-1h5Z"/>'),
  panel: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9.5 4v16"/>'),
  grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  bookmark: svg('<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>'),
  history: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'),
  download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  gear: svg('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  dots: svg('<circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.7 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/>'),
  doc: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6M9 17h6"/>'),
  play: svg('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5L10 15.5z" fill="currentColor" stroke="none"/>'),
  sliders: svg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1.5 14h5M9.5 8h5M17.5 16h5"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  square: svg('<rect x="7" y="7" width="10" height="10" rx="1.5"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 21c.8-3.8 3.8-5.5 7.5-5.5s6.7 1.7 7.5 5.5"/>'),
  external: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>'),
  folder: svg('<path d="M3 5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  chevD: svg('<path d="m6 9 6 6 6-6"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L6 21"/>'),
  expand: svg('<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M16 21h3a2 2 0 0 1 2-2v-3"/><path d="M8 21H5a2 2 0 0 0-2-2v-3"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
};
const logoSVG = () =>
  `<svg viewBox="0 0 120 100" aria-hidden="true"><path d="M60 4 L14 96 L34 96 L60 44 Z" fill="url(#lgL)"/><path d="M60 4 L106 96 L86 96 L60 44 Z" fill="url(#lgR)"/><path d="M60 4 L106 96 L94 96 L60 28 Z" fill="#fff" opacity="0.16"/><path d="M46 64 L75 64 L81 77 L52 77 Z" fill="url(#lgB)"/></svg>`;

/* ------------------------------------------------------------------ state */
const KINDS = ['newtab', 'web', 'image', 'history', 'bookmarks', 'downloads', 'settings', 'about', 'search'];
const PAGE_TITLES = {
  newtab: 'New Tab', history: 'History', bookmarks: 'Bookmarks', downloads: 'Downloads',
  settings: 'Settings', about: 'About ByAzen', search: 'Search', image: 'Image',
};
const DEFAULT_SETTINGS = { engine: 'byazen', homepage: 'byazen://newtab', showBookmarksBar: false, focusMode: false, autoHideSidebar: true };
const ENGINES = ['byazen', 'duckduckgo', 'google', 'bing'];

let bookmarks = [];
let history = [];
let settings = { ...DEFAULT_SETTINGS };
let closedStack = [];
let downloadsCache = [];
let appInfo = null;

function sanitizeSeed(t) {
  if (!t || typeof t !== 'object') return { kind: 'newtab', url: 'byazen://newtab', title: 'New Tab', query: '' };
  let kind = KINDS.includes(t.kind) ? t.kind : null;
  const url = String(t.url || '');
  if (!kind) {
    if (/^byazen:\/\/(history|bookmarks|downloads|settings|about|search)/i.test(url)) kind = url.split('://')[1].split('?')[0].toLowerCase();
    else if (/^https?:\/\//i.test(url)) kind = 'web';
    else kind = 'newtab';
  }
  if (!KINDS.includes(kind)) kind = 'newtab';
  let finalUrl = url;
  if (kind === 'web' && !/^https?:\/\//i.test(finalUrl)) finalUrl = /^[\w.-]+/.test(finalUrl) ? `https://${finalUrl}` : 'https://duckduckgo.com';
  if (kind !== 'web' && kind !== 'image' && !/^byazen:\/\//i.test(finalUrl)) finalUrl = `byazen://${kind === 'newtab' ? 'newtab' : kind}${kind === 'search' ? '?q=' + encodeURIComponent(t.query || '') : ''}`;
  if (kind === 'web' && isImageUrl(finalUrl)) kind = 'image';
  const title = kind === 'image' && !String(t.title || '').trim() ? imageName(finalUrl) : String(t.title || PAGE_TITLES[kind] || 'New Tab');
  return { kind, url: finalUrl, title, query: String(t.query || ''), searchMode: t.searchMode === 'images' ? 'images' : 'all' };
}

function sanitizeState(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  bookmarks = (Array.isArray(r.bookmarks) ? r.bookmarks : []).filter((b) => b && /^https?:\/\//i.test(b.url || '')).map((b) => ({ url: b.url, title: String(b.title || b.url) }));
  history = (Array.isArray(r.history) ? r.history : []).filter((h) => h && /^https?:\/\//i.test(h.url || '')).slice(0, 500).map((h) => ({ url: h.url, title: String(h.title || h.url), time: Number(h.time) || Date.now() }));
  settings = { ...DEFAULT_SETTINGS, ...(r.settings && typeof r.settings === 'object' ? r.settings : {}) };
  if (!ENGINES.includes(settings.engine)) settings.engine = 'byazen';
  if (typeof settings.homepage !== 'string' || !settings.homepage.trim()) settings.homepage = 'byazen://newtab';
  if (typeof settings.autoHideSidebar !== 'boolean') settings.autoHideSidebar = true;
  delete settings.showSidebar; // legacy v2.0.0 key, replaced by autoHideSidebar
  closedStack = (Array.isArray(r.closedTabs) ? r.closedTabs : []).slice(0, 10).map(sanitizeSeed);
  const seeds = (Array.isArray(r.tabs) && r.tabs.length ? r.tabs : [{ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }]).map(sanitizeSeed);
  const activeIndex = Number.isInteger(r.activeIndex) && r.activeIndex >= 0 && r.activeIndex < seeds.length ? r.activeIndex : 0;
  return { seeds, activeIndex };
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data = {
      version: 2,
      tabs: tabs.map((t) => ({ kind: t.kind, url: t.url, title: t.title, query: t.query || '', searchMode: t.searchMode || 'all' })),
      activeIndex: Math.max(0, tabs.findIndex((t) => t.id === activeId)),
      bookmarks, history, settings, closedTabs: closedStack,
    };
    if (api) api.state.write(data).catch(() => {});
    else { try { localStorage.setItem('byazen-state-v2', JSON.stringify(data)); } catch {} }
  }, 250);
}

async function loadState() {
  if (api) {
    try {
      const raw = await Promise.race([api.state.read(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500))]);
      return sanitizeState(raw);
    } catch { return sanitizeState(null); }
  }
  try { return sanitizeState(JSON.parse(localStorage.getItem('byazen-state-v2') || 'null')); }
  catch { return sanitizeState(null); }
}

/* ------------------------------------------------------------------ urls */
function looksLikeUrl(s) {
  if (!s || /\s/.test(s)) return false;
  if (/^https?:\/\//i.test(s)) return true;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/i.test(s)) return true;
  return /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(s);
}
function searchSeed(q) {
  const query = String(q || '').trim();
  if (!query) return { kind: 'newtab', url: 'byazen://newtab', title: 'New Tab', query: '' };
  switch (settings.engine) {
    case 'google': return { kind: 'web', url: `https://www.google.com/search?q=${encodeURIComponent(query)}`, title: `${query} — Google`, query };
    case 'bing': return { kind: 'web', url: `https://www.bing.com/search?q=${encodeURIComponent(query)}`, title: `${query} — Bing`, query };
    case 'duckduckgo': return { kind: 'web', url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`, title: `${query} — DuckDuckGo`, query };
    default: return { kind: 'search', url: `byazen://search?q=${encodeURIComponent(query)}`, title: `${query} — ByAzen Search`, query };
  }
}
function resolveInput(input) {
  const s = String(input || '').trim();
  if (!s) return { kind: 'newtab', url: 'byazen://newtab', title: 'New Tab', query: '' };
  if (/^byazen:\/\//i.test(s)) {
    const rest = s.slice('byazen://'.length);
    const [pathPart, qs] = rest.split('?');
    const seg = (pathPart.split('/')[0] || 'newtab').toLowerCase();
    if (seg === 'search') {
      const q = new URLSearchParams(qs || '').get('q') || '';
      return { kind: 'search', url: `byazen://search?q=${encodeURIComponent(q)}`, title: q ? `${q} — ByAzen Search` : 'Search', query: q };
    }
    if (KINDS.includes(seg) && seg !== 'web' && seg !== 'image') return { kind: seg, url: `byazen://${seg}`, title: PAGE_TITLES[seg], query: '' };
    return { kind: 'newtab', url: 'byazen://newtab', title: 'New Tab', query: '' };
  }
  if (/^(about|chrome):/i.test(s)) return { kind: 'about', url: 'byazen://about', title: PAGE_TITLES.about, query: '' };
  if (looksLikeUrl(s)) {
    const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    let title = url;
    try { title = new URL(url).hostname.replace(/^www\./, ''); } catch {}
    if (isImageUrl(url)) return { kind: 'image', url, title: imageName(url), query: '' };
    return { kind: 'web', url, title, query: '' };
  }
  return searchSeed(s);
}
function hostOf(url) { try { return new URL(url).hostname; } catch { return ''; } }
function isImageUrl(url) {
  try { return /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i.test(new URL(url).pathname); }
  catch { return /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)(\?|#|$)/i.test(url || ''); }
}
function imageName(url) {
  try {
    const parts = decodeURIComponent(new URL(url).pathname).split('/').filter(Boolean);
    return parts.pop() || hostOf(url) || url;
  } catch { return url || 'Image'; }
}
function faviconUrl(url) { const h = hostOf(url); return h ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(h)}&sz=64` : ''; }
function favLetter(url) { const h = hostOf(url).replace(/^www\./, ''); return (h[0] || 'A').toUpperCase(); }
function favImg(url) {
  const f = faviconUrl(url);
  return `<span class="fav-wrap"><span class="fav-letter">${esc(favLetter(url))}</span>${f ? `<img data-fav src="${esc(f)}" alt="" loading="lazy">` : ''}</span>`;
}
document.addEventListener('error', (e) => {
  if (e.target && e.target.tagName === 'IMG' && e.target.hasAttribute('data-fav')) e.target.remove();
}, true);

/* ------------------------------------------------------------------ tabs */
let tabs = [];
let activeId = null;
const activeTab = () => tabs.find((t) => t.id === activeId) || tabs[0] || null;
const viewsEl = $('#views');

const HAS_WV = (() => { try { const el = document.createElement('webview'); return typeof el.loadURL === 'function'; } catch { return false; } })();

function loadFrame(tab) {
  if (!tab.frame || !tab.url) return;
  try { if (tab.frame.getAttribute('src') !== tab.url) tab.frame.src = tab.url; } catch {}
  const a = tab.frame.closest('.web-frame-wrap')?.querySelector('.web-frame-hint a');
  if (a) a.href = tab.url;
}
function wvNavigate(tab, url) {
  tab.url = url;
  if (tab.frame) { loadFrame(tab); return; }
  if (!tab.wv) return;
  try { if (tab.wv.loadURL) tab.wv.loadURL(url); else tab.wv.setAttribute('src', url); }
  catch { try { tab.wv.setAttribute('src', url); } catch {} }
}
function wvCall(tab, method, ...args) {
  if (!tab) return undefined;
  if (tab.frame) { // plain-browser preview fallback
    try {
      const cw = tab.frame.contentWindow;
      if (method === 'goBack') cw.history.back();
      else if (method === 'goForward') cw.history.forward();
      else if (method === 'reload') { try { cw.location.reload(); } catch { loadFrame(tab); } }
      else if (method === 'stopFinding') { /* iframes have no find API in preview */ }
    } catch {}
    return undefined;
  }
  if (!tab.wv) return undefined;
  try {
    if (typeof tab.wv[method] === 'function') return tab.wv[method](...args);
    const wc = tab.wv.getWebContents && tab.wv.getWebContents();
    const nh = wc && wc.navigationHistory;
    if (nh && typeof nh[method] === 'function') return nh[method](...args);
  } catch {}
  return undefined;
}

function newtabHTML() {
  const tiles = [
    { label: 'ByAzen', icon: I.globe, url: 'https://duckduckgo.com' },
    { label: 'Docs', icon: I.doc, url: 'https://developer.mozilla.org' },
    { label: 'Watch', icon: I.play, url: 'https://www.youtube.com' },
    { label: 'Discover', icon: I.grid, url: 'https://en.wikipedia.org' },
  ];
  return `<section class="newtab">
    <div class="nt-center">
      <div class="nt-logo">${logoSVG()}</div>
      <h1 class="nt-title">ByAzen</h1>
      <div class="nt-sub">BROWSE BEYOND.</div>
      <form class="nt-search" autocomplete="off">${I.search}
        <input class="nt-search-input" type="text" placeholder="Search or enter a URL" spellcheck="false" autocomplete="off" aria-label="Search or enter a URL">
        <span class="nt-kbd">${esc(KBD_LABEL)}</span>
      </form>
      <div class="tiles">${tiles.map((t) => `<button class="tile" data-open-url="${esc(t.url)}" title="${esc(t.url)}">${t.icon}<span>${esc(t.label)}</span></button>`).join('')}</div>
    </div>
    <footer class="nt-foot">
      <div class="nt-date-block"><div class="nt-date"></div><div class="nt-greet"></div></div>
      <div class="nt-foot-right">
        <div class="nt-motto">Less noise.<br>More focus.</div>
        <button class="nt-sliders" title="Settings" aria-label="Settings">${I.sliders}</button>
      </div>
    </footer>
  </section>`;
}

function buildTabElement(tab) {
  if (tab.kind === 'web') {
    if (HAS_WV) {
      const wv = document.createElement('webview');
      wv.classList.add('tab-view', 'webview');
      wv.setAttribute('src', tab.url);
      wv.setAttribute('allowpopups', '');
      tab.wv = wv;
      wv.addEventListener('did-start-loading', () => { tab.loading = true; renderTabs(); showLoadbar(true, tab); });
      wv.addEventListener('did-stop-loading', () => { tab.loading = false; renderTabs(); showLoadbar(false, tab); updateNavButtons(); });
      wv.addEventListener('did-navigate', (e) => onWebNavigate(tab, e.url));
      wv.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) onWebNavigate(tab, e.url); });
      wv.addEventListener('page-title-updated', (e) => {
        tab.title = e.title || tab.title;
        if (tab.id === activeId) { renderTabs(); document.title = `${tab.title} — ByAzen`; }
        updateLastHistoryTitle(tab.url, tab.title);
      });
      wv.addEventListener('page-favicon-updated', (e) => { tab.favicon = (e.favicons && e.favicons[0]) || ''; renderTabs(); });
      wv.addEventListener('found-in-page', (e) => {
        const r = e.result || {};
        $('#findCount').textContent = findInput.value ? (r.matches ? `${r.activeMatchOrdinal || 0} / ${r.matches}` : 'Not found') : '';
      });
      return wv;
    }
    const el = document.createElement('div');
    el.className = 'tab-view';
    el.innerHTML = `<div class="web-frame-wrap">
      <div class="web-frame-hint">${I.globe}<span>Preview: if the site blocks embedding, <a href="${esc(tab.url)}" target="_blank" rel="noreferrer">open it externally</a> — in the desktop app every site opens in full.</span></div>
      <iframe class="web-frame" title="${esc(tab.title || tab.url)}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation" referrerpolicy="no-referrer"></iframe>
    </div>`;
    tab.frame = $('iframe', el);
    tab.frame.addEventListener('load', () => { tab.loading = false; renderTabs(); updateNavButtons(); });
    return el;
  }
  const el = document.createElement('div');
  el.className = 'tab-view';
  if (tab.kind === 'newtab') {
    el.innerHTML = newtabHTML();
    $('.nt-search', el).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = $('.nt-search-input', el).value;
      if (tab.id === activeId) navigateInput(v); else openInputInNewTab(v);
    });
    $('.nt-sliders', el).addEventListener('click', () => openPage('settings'));
    $$('.tile', el).forEach((b) => b.addEventListener('click', () => navigateInput(b.dataset.openUrl)));
    updateGreeting(el);
  } else if (tab.kind === 'image') {
    tab.el = el;
    el.innerHTML = `<div class="image-viewer" tabindex="0" aria-label="Image viewer">
      <div class="iv-stage"><img class="iv-img" alt="" draggable="false">
        <div class="iv-error" hidden>${I.image}<p>Could not load this image.</p><button class="btn" data-iv="open">${I.external} Open original</button></div>
      </div>
      <div class="iv-info"></div>
      <div class="iv-bar">
        <button data-iv="zoomout" title="Zoom out (-)" aria-label="Zoom out">${I.minus}</button>
        <span class="iv-pct">100%</span>
        <button data-iv="zoomin" title="Zoom in (+, or double-click)" aria-label="Zoom in">${I.plus}</button>
        <button data-iv="fit" title="Fit to screen (0)" aria-label="Fit to screen">${I.square}</button>
        <span class="iv-sep"></span>
        <button data-iv="full" title="Fullscreen" aria-label="Fullscreen">${I.expand}</button>
        <button data-iv="open" title="Open original" aria-label="Open original">${I.external}</button>
        <button data-iv="download" title="Download (no folder choice)" aria-label="Download image">${I.download}</button>
        <button data-iv="copyimage" title="Copy image" aria-label="Copy image">${I.image}</button>
        <button data-iv="copy" title="Copy image link" aria-label="Copy image link">${I.link}</button>
      </div>
    </div>`;
    renderImageViewer(tab);
  } else {
    el.innerHTML = `<div class="page-view"><div class="page-inner"></div></div>`;
    tab.el = el; // page renderers look the tab element up via tab.el
    renderPage(tab);
  }
  return el;
}

function createTab(seedInput, { activate = true } = {}) {
  const seed = seedInput && seedInput.kind ? seedInput : resolveInput(seedInput);
  const tab = { id: uid(), kind: seed.kind, url: seed.url, title: seed.title || PAGE_TITLES[seed.kind] || 'New Tab', query: seed.query || '', searchMode: seed.searchMode || 'all', loading: false, favicon: '', pageQuery: '', el: null, wv: null, frame: null, _enter: true };
  tab.el = buildTabElement(tab);
  tabs.push(tab);
  viewsEl.appendChild(tab.el);
  if (activate) activateTab(tab.id);
  else { renderTabs(); save(); }
  return tab;
}

function convertTab(tab, seedInput) {
  const seed = seedInput && seedInput.kind ? seedInput : resolveInput(seedInput);
  if (tab.el) tab.el.remove();
  tab.kind = seed.kind; tab.url = seed.url; tab.title = seed.title || PAGE_TITLES[seed.kind] || 'New Tab';
  tab.query = seed.query || ''; tab.searchMode = seed.searchMode || tab.searchMode || 'all';
  tab.favicon = ''; tab.wv = null; tab.frame = null; tab.loading = false;
  tab.el = buildTabElement(tab);
  viewsEl.appendChild(tab.el);
  tab.el.classList.add('active');
  loadFrame(tab); // preview iframe loads only once its tab is visible (saves CPU/network)
  renderTabs(); renderChrome(); save();
  if (seed.kind === 'web' && HAS_WV) setTimeout(() => updateNavButtons(), 50);
  return tab;
}

function finalizeCloseTab(tab) {
  if (!tab) return;
  const idx = tabs.findIndex((t) => t.id === tab.id);
  if (idx < 0) return;
  if (tab._iv && tab._iv.ro) { try { tab._iv.ro.disconnect(); } catch {} }
  closedStack.unshift({ kind: tab.kind, url: tab.url, title: tab.title, query: tab.query || '', searchMode: tab.searchMode || 'all' });
  closedStack = closedStack.slice(0, 10);
  tabs.splice(idx, 1);
  if (tab.el) tab.el.remove();
  tabsSig = ''; // force strip rebuild so layout/indicator settle after shrink
  if (!tabs.length) { createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }); return; }
  if (activeId === tab.id) activateTab(tabs[Math.min(idx, tabs.length - 1)].id);
  else { renderTabs(); save(); }
}
function closeTab(tab) {
  if (!tab || tab._closing) return;
  const stripEl = $(`.tab[data-tab="${tab.id}"]`, tabsEl);
  if (!stripEl) { finalizeCloseTab(tab); return; }
  tab._closing = true;
  stripEl.style.width = `${stripEl.offsetWidth}px`;
  stripEl.style.flex = '0 0 0px';
  stripEl.style.paddingLeft = '0px';
  stripEl.style.paddingRight = '0px';
  requestAnimationFrame(() => stripEl.classList.add('tab-closing'));
  setTimeout(() => finalizeCloseTab(tab), 190);
}

function activateTab(id, { focusNewtab = false } = {}) {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;
  activeId = id;
  tabs.forEach((t) => t.el && t.el.classList.toggle('active', t.id === id));
  loadFrame(tab);
  if (tab.kind !== 'newtab' && tab.kind !== 'web' && tab.kind !== 'image') renderPage(tab);
  renderTabs(); renderChrome(); save();
  document.title = tab.kind === 'newtab' ? 'ByAzen' : `${tab.title} — ByAzen`;
  if (focusNewtab && tab.kind === 'newtab') { const i = $('.nt-search-input', tab.el); if (i) i.focus(); }
  updateNavButtons();
}

function openPage(kind) {
  const existing = tabs.find((t) => t.kind === kind);
  if (existing) { activateTab(existing.id); return existing; }
  return createTab({ kind, url: `byazen://${kind}`, title: PAGE_TITLES[kind], query: '' });
}
function navigateInput(input, tab = activeTab()) {
  if (!tab) return;
  const seed = resolveInput(input);
  if (seed.kind === 'web' && tab.kind === 'web') {
    tab.url = seed.url; tab.title = seed.title; tab.query = seed.query || '';
    wvNavigate(tab, seed.url); renderTabs(); renderChrome(); save(); return;
  }
  if (seed.kind === tab.kind && seed.kind === 'search') {
    tab.query = seed.query; tab.url = seed.url; tab.title = seed.title;
    renderPage(tab); renderTabs(); renderChrome(); save(); return;
  }
  convertTab(tab, seed);
}
function openInputInNewTab(input) {
  const seed = resolveInput(input);
  return createTab(seed);
}
function openUrlSmart(url) {
  if (/^byazen:\/\//i.test(url)) { const s = resolveInput(url); if (s.kind === 'newtab') return createTab(s); if (s.kind !== 'web') return openPage(s.kind); }
  return openInputInNewTab(url);
}

/* history bookkeeping */
let lastHist = { url: '', time: 0 };
function addHistory(url, title) {
  if (!/^https?:\/\//i.test(url)) return;
  const now = Date.now();
  if (history[0] && history[0].url === url && now - lastHist.time < 1500 && lastHist.url === url) {
    history[0].time = now; if (title && title !== url) history[0].title = title;
  } else {
    history.unshift({ url, title: title && title !== url ? title : (hostOf(url) || url), time: now });
    history = history.slice(0, 500);
  }
  lastHist = { url, time: now };
  save();
}
function updateLastHistoryTitle(url, title) {
  const h = history.find((x) => x.url === url);
  if (h && title) { h.title = title; save(); }
}
function onWebNavigate(tab, url) {
  if (!url || url === 'about:blank') return;
  tab.url = url;
  if (isImageUrl(url)) { convertTab(tab, { kind: 'image', url, title: imageName(url), query: '' }); return; }
  if (tab.id === activeId) renderChrome();
  renderTabs();
  addHistory(url, tab.title);
  updateNavButtons();
}

/* ------------------------------------------------------------------ chrome rendering */
const tabsEl = $('#tabs');
function tabIconHTML(tab) {
  if (tab.loading) return '<span class="tab-spinner"></span>';
  if (tab.kind === 'web') {
    if (tab.favicon) return `<span class="tab-favicon"><img data-fav src="${esc(tab.favicon)}" alt=""></span>`;
    return `<span class="tab-favicon">${favImg(tab.url)}</span>`;
  }
  if (tab.kind === 'image') return `<span class="tab-favicon">${favImg(tab.url)}</span>`;
  if (tab.kind === 'newtab') return `<span class="tab-favicon">${logoSVG()}</span>`;
  const icons = { history: I.history, bookmarks: I.bookmark, downloads: I.download, settings: I.gear, about: I.globe, search: I.search };
  return `<span class="tab-favicon">${icons[tab.kind] || I.globe}</span>`;
}
function positionTabIndicator() {
  const ind = $('#tabIndicator');
  const act = $('.tab.active', tabsEl);
  if (!ind) return;
  if (!act) { ind.style.opacity = '0'; return; }
  ind.style.opacity = '1';
  ind.style.width = `${act.offsetWidth}px`;
  ind.style.transform = `translateX(${act.offsetLeft}px)`;
}
let tabsSig = '';
function renderTabs() {
  // Skip the DOM rebuild when nothing visible changed (navigation/title events
  // fire in bursts) — fewer layout/paint cycles, less CPU.
  const sig = tabs.map((t) => [t.id, t.title, t.loading ? 'L' : '', t.favicon || '', t.id === activeId ? 'A' : ''].join('|')).join(';;');
  if (sig === tabsSig) return;
  tabsSig = sig;
  const enterId = (tabs.find((t) => t._enter) || {}).id || '';
  tabs.forEach((t) => { t._enter = false; });
  tabsEl.innerHTML = tabs.map((t) => `
    <div class="tab ${t.id === activeId ? 'active' : ''} ${t.loading ? 'loading' : ''} ${t.id === enterId ? 'tab-enter' : ''}" role="tab" data-tab="${t.id}" title="${esc(t.title)}">
      ${tabIconHTML(t)}<span class="tab-title">${esc(t.title || 'New Tab')}</span>
      <button class="tab-close" data-close="${t.id}" title="Close tab" aria-label="Close tab">${I.close}</button>
    </div>`).join('');
  $$('.tab', tabsEl).forEach((el) => {
    el.addEventListener('click', (e) => { if (!e.target.closest('[data-close]')) activateTab(el.dataset.tab); });
    el.addEventListener('auxclick', (e) => { if (e.button === 1) closeTab(tabs.find((t) => t.id === el.dataset.tab)); });
  });
  $$('[data-close]', tabsEl).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); closeTab(tabs.find((t) => t.id === b.dataset.close)); }));
  positionTabIndicator();
}
tabsEl.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

const loadbar = document.createElement('div');
loadbar.className = 'loadbar';
function showLoadbar(on, tab) {
  if (!tab || tab.id !== activeId) return;
  if (!loadbar.parentNode) $('.stage').appendChild(loadbar);
  loadbar.style.width = on ? '72%' : '100%';
  if (!on) setTimeout(() => { loadbar.style.width = '0'; }, 180);
}

function isBookmarked(url) { return bookmarks.some((b) => b.url === url); }
function displayUrl(tab) {
  if (!tab) return '';
  if (tab.kind === 'search') return tab.query || 'byazen://search';
  if (tab.kind === 'web' || tab.kind === 'image') return tab.url;
  return `byazen://${tab.kind}`;
}
function renderChrome() {
  const tab = activeTab();
  const omni = $('#omniInput');
  if (document.activeElement !== omni && tab) omni.value = displayUrl(tab);
  $('#omniStar').classList.toggle('active', !!(tab && (tab.kind === 'web' || tab.kind === 'image') && isBookmarked(tab.url)));
  $('#omniLock').innerHTML = tab && (tab.kind === 'web' || tab.kind === 'image') ? I.lock : I.globe;
  $$('.side-btn').forEach((b) => b.classList.remove('active'));
  const map = { newtab: '#sideHome', bookmarks: '#sideBookmarks', history: '#sideHistory', downloads: '#sideDownloads', settings: '#sideSettings' };
  if (tab && map[tab.kind]) { const b = $(map[tab.kind]); if (b) b.classList.add('active'); }
  $('#sideFocus').classList.toggle('active', !!settings.focusMode);
  renderBookmarksBar();
  updateNavButtons();
}
function updateNavButtons() {
  const tab = activeTab();
  const isWeb = !!(tab && tab.kind === 'web' && (tab.wv || tab.frame));
  let back = false, fwd = false;
  if (tab && tab.frame) { back = true; fwd = false; }
  if (isWeb) {
    try { back = !!(tab.wv.canGoBack && tab.wv.canGoBack()); } catch {}
    try { fwd = !!(tab.wv.canGoForward && tab.wv.canGoForward()); } catch {}
    if (!back) { try { const nh = tab.wv.getWebContents?.()?.navigationHistory; back = !!(nh && nh.canGoBack()); } catch {} }
    if (!fwd) { try { const nh = tab.wv.getWebContents?.()?.navigationHistory; fwd = !!(nh && nh.canGoForward()); } catch {} }
  }
  $('#navBack').disabled = !back;
  $('#navForward').disabled = !fwd;
  $('#navReload').disabled = !(tab && (tab.kind === 'web' || tab.kind !== 'newtab'));
}
function renderBookmarksBar() {
  const bar = $('#bookmarksBar');
  const show = !!settings.showBookmarksBar && !settings.focusMode;
  bar.hidden = !show;
  if (!show) return;
  bar.innerHTML = bookmarks.length
    ? bookmarks.map((b, i) => `<button class="bm-chip" data-bm="${i}" title="${esc(b.url)}">${favImg(b.url)}<span>${esc(b.title || hostOf(b.url))}</span></button>`).join('')
    : '<span style="font-size:12px;color:var(--muted)">No bookmarks yet — press Ctrl+D on any page</span>';
  $$('[data-bm]', bar).forEach((chip) => chip.addEventListener('click', () => navigateInput(bookmarks[Number(chip.dataset.bm)].url)));
}

/* ------------------------------------------------------------------ greeting */
function greetingFor(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return 'Good night.';
  if (h < 12) return 'Good morning.';
  if (h < 18) return 'Good afternoon.';
  return 'Good evening.';
}
function updateGreeting(scope = document) {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  $$('.nt-date', scope).forEach((el) => { el.textContent = dateStr; });
  $$('.nt-greet', scope).forEach((el) => { el.textContent = greetingFor(now); });
}
setInterval(() => { if (!document.hidden) updateGreeting(); }, 30000);

/* ------------------------------------------------------------------ internal pages */
function fmtTime(t) {
  const d = new Date(t), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (sameDay) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function fmtBytes(n) {
  if (!n) return '—';
  const u = ['B', 'KB', 'MB', 'GB']; let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
}
function pageShell(tab, { title, sub = '', actions = '', body = '' }) {
  const inner = $('.page-inner', tab.el);
  inner.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">${esc(title)}</h1>${sub ? `<p class="page-sub">${esc(sub)}</p>` : ''}</div><div>${actions}</div></div>
    ${body}`;
}


function renderImageViewer(tab) {
  const viewer = $('.image-viewer', tab.el);
  const stage = $('.iv-stage', tab.el);
  const img = $('.iv-img', tab.el);
  const errBox = $('.iv-error', tab.el);
  if (!viewer || !stage || !img) return;
  const pct = $('.iv-pct', tab.el);
  const info = $('.iv-info', tab.el);
  const iv = tab._iv || (tab._iv = { scale: 1, x: 0, y: 0, fit: 1, natW: 0, natH: 0, drag: null, animT: null, ro: null });
  if (iv.ro) { try { iv.ro.disconnect(); } catch {} }
  const apply = () => {
    img.style.transform = `translate(${iv.x}px, ${iv.y}px) scale(${iv.scale})`;
    if (pct) pct.textContent = `${Math.round(iv.scale * 100)}%`;
  };
  const clampPan = () => {
    const sw = stage.clientWidth || 1, sh = stage.clientHeight || 1;
    const w = iv.natW * iv.scale, h = iv.natH * iv.scale;
    iv.x = w <= sw ? (sw - w) / 2 : Math.min(0, Math.max(sw - w, iv.x));
    iv.y = h <= sh ? (sh - h) / 2 : Math.min(0, Math.max(sh - h, iv.y));
  };
  const animate = (on) => {
    stage.classList.toggle('anim', on);
    clearTimeout(iv.animT);
    if (on) iv.animT = setTimeout(() => stage.classList.remove('anim'), 320);
  };
  const zoomTo = (ns, cx, cy, anim = false) => {
    if (!iv.natW) return;
    ns = Math.max(0.02, Math.min(8, ns));
    if (cx == null) { cx = stage.clientWidth / 2; cy = stage.clientHeight / 2; }
    const k = ns / iv.scale;
    iv.x = cx - (cx - iv.x) * k;
    iv.y = cy - (cy - iv.y) * k;
    iv.scale = ns;
    animate(anim);
    clampPan(); apply();
  };
  const fit = (anim = true) => {
    if (!iv.natW) return;
    iv.fit = Math.min((stage.clientWidth - 40) / iv.natW, (stage.clientHeight - 40) / iv.natH);
    zoomTo(iv.fit, null, null, anim);
  };
  const openOriginal = () => { if (api) api.shell.openExternal(tab.url); else window.open(tab.url, '_blank', 'noopener'); };
  img.onload = () => {
    iv.natW = img.naturalWidth || 1;
    iv.natH = img.naturalHeight || 1;
    if (errBox) errBox.hidden = true;
    img.style.display = '';
    if (info) info.textContent = `${imageName(tab.url)} · ${iv.natW}×${iv.natH}`;
    fit(false);
  };
  img.onerror = () => {
    img.style.display = 'none';
    if (errBox) errBox.hidden = false;
    if (info) info.textContent = imageName(tab.url);
  };
  img.removeAttribute('src');
  iv.natW = 0; iv.scale = 1; iv.x = 0; iv.y = 0; iv.drag = null;
  if (errBox) errBox.hidden = true;
  img.alt = imageName(tab.url);
  img.src = tab.url;
  if (img.complete && img.naturalWidth) queueMicrotask(() => { if (img.onload) img.onload(); });
  stage.onwheel = (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomTo(iv.scale * Math.exp(-e.deltaY * 0.0012), e.clientX - r.left, e.clientY - r.top, false);
  };
  stage.onpointerdown = (e) => {
    if (e.target.closest('button')) return;
    viewer.focus({ preventScroll: true });
    iv.drag = { x: e.clientX, y: e.clientY, ox: iv.x, oy: iv.y };
    try { stage.setPointerCapture(e.pointerId); } catch {}
    stage.classList.add('dragging');
    animate(false);
  };
  stage.onpointermove = (e) => {
    if (!iv.drag) return;
    iv.x = iv.drag.ox + (e.clientX - iv.drag.x);
    iv.y = iv.drag.oy + (e.clientY - iv.drag.y);
    clampPan(); apply();
  };
  const endDrag = () => { iv.drag = null; stage.classList.remove('dragging'); };
  stage.onpointerup = endDrag;
  stage.onpointercancel = endDrag;
  stage.ondblclick = (e) => {
    if (!iv.natW) return;
    const r = stage.getBoundingClientRect();
    const target = Math.abs(iv.scale - iv.fit) < 0.01 ? 1 : iv.fit;
    zoomTo(target, e.clientX - r.left, e.clientY - r.top, true);
  };
  viewer.onkeydown = (e) => {
    if (e.key === '+' || e.key === '=') zoomTo(iv.scale * 1.25, null, null, true);
    else if (e.key === '-') zoomTo(iv.scale / 1.25, null, null, true);
    else if (e.key === '0') fit(true);
  };
  const bar = $('.iv-bar', tab.el);
  if (bar) bar.onclick = (e) => {
    const b = e.target.closest('[data-iv]');
    if (!b) return;
    const act = b.dataset.iv;
    if (act === 'zoomin') zoomTo(iv.scale * 1.3, null, null, true);
    else if (act === 'zoomout') zoomTo(iv.scale / 1.3, null, null, true);
    else if (act === 'fit') fit(true);
    else if (act === 'full') {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else viewer.requestFullscreen();
      } catch {}
    } else if (act === 'open') openOriginal();
    else if (act === 'download') downloadFile(tab.url);
    else if (act === 'copyimage') copyImageToClipboard(tab.url).then((ok) => toast(ok ? 'Image copied to clipboard' : 'Copy failed — try Open original'));
    else if (act === 'copy') {
      if (navigator.clipboard) navigator.clipboard.writeText(tab.url).then(() => toast('Image link copied')).catch(() => toast('Copy failed'));
      else toast('Copy unavailable here');
    }
  };
  if (errBox) {
    const ob = $('[data-iv="open"]', errBox);
    if (ob) ob.onclick = openOriginal;
  }
  if (typeof ResizeObserver !== 'undefined') {
    iv.ro = new ResizeObserver(() => {
      if (!iv.natW) return;
      // A background tab measured 0x0 at load time: refit once it gets a real size.
      if (stage.clientWidth > 100 && iv.fit <= 0.02) fit(false);
      else { clampPan(); apply(); }
    });
    iv.ro.observe(stage);
  }
}

function renderPage(tab) {
  if (!tab || tab.kind === 'web' || tab.kind === 'newtab') return;
  if (tab.kind === 'image') return renderImageViewer(tab);
  if (tab.kind === 'history') return renderHistoryPage(tab);
  if (tab.kind === 'bookmarks') return renderBookmarksPage(tab);
  if (tab.kind === 'downloads') return renderDownloadsPage(tab);
  if (tab.kind === 'settings') return renderSettingsPage(tab);
  if (tab.kind === 'about') return renderAboutPage(tab);
  if (tab.kind === 'search') return renderSearchPage(tab);
}

function renderHistoryPage(tab) {
  pageShell(tab, {
    title: 'History', sub: history.length ? `${history.length} visited page${history.length === 1 ? '' : 's'} — stored only on this device` : 'Pages you visit will appear here.',
    actions: history.length ? `<button class="btn danger" id="clearHistoryBtn">${I.trash} Clear history</button>` : '',
    body: `<div class="page-search">${I.search}<input id="historySearch" type="text" placeholder="Search history" value="${esc(tab.pageQuery || '')}" spellcheck="false"></div><div class="row-list" id="historyList"></div>`,
  });
  const renderList = () => {
    const q = (tab.pageQuery || '').toLowerCase();
    const list = history.filter((h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q));
    $('#historyList', tab.el).innerHTML = list.length ? list.map((h, pos) => {
      const idx = history.indexOf(h);
      return `<div class="row" style="animation:viewIn .3s ${Math.min(pos * 30, 240)}ms backwards" data-url="${esc(h.url)}" title="${esc(h.url)}">
        <span class="row-icon">${favImg(h.url)}</span>
        <span class="row-main"><span class="row-title">${esc(h.title || h.url)}</span><span class="row-sub">${esc(h.url)}</span></span>
        <span class="row-meta">${fmtTime(h.time)}</span>
        <span class="row-actions"><button class="mini-btn" data-copy="${idx}" title="Copy link" aria-label="Copy link">${I.copy}</button><button class="mini-btn" data-del="${idx}" title="Remove">${I.close}</button></span></div>`;
    }).join('') : `<div class="empty-state">${I.history}<br>${q ? 'Nothing matches your search.' : 'No history yet.<br>Browse something — it will show up here.'}</div>`;
    $$('#historyList .row', tab.el).forEach((row) => row.addEventListener('click', (e) => {
      if (e.target.closest('[data-del],[data-copy]')) return;
      navigateInput(row.dataset.url);
    }));
    $$('#historyList [data-copy]', tab.el).forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const h = history[Number(b.dataset.copy)];
      if (h && (await copyText(h.url))) toast('Link copied');
    }));
    $$('#historyList [data-del]', tab.el).forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      history.splice(Number(b.dataset.del), 1); save(); renderPage(tab); toast('Removed from history');
    }));
  };
  renderList();
  const input = $('#historySearch', tab.el);
  input.addEventListener('input', () => { tab.pageQuery = input.value; renderList(); });
  const clearBtn = $('#clearHistoryBtn', tab.el);
  if (clearBtn) clearBtn.addEventListener('click', () => confirmModal('Clear history?', 'All visited pages stored locally will be permanently deleted.', 'Clear history', () => { history = []; save(); renderPage(tab); toast('History cleared'); }));
}

function renderBookmarksPage(tab) {
  pageShell(tab, {
    title: 'Bookmarks', sub: bookmarks.length ? `${bookmarks.length} saved page${bookmarks.length === 1 ? '' : 's'}` : 'Press Ctrl+D on any page to save it here.',
    body: `<div class="row-list" id="bmList"></div>`,
  });
  const listEl = $('#bmList', tab.el);
  listEl.innerHTML = bookmarks.length ? bookmarks.map((b, i) => `
    <div class="row" style="animation:viewIn .3s ${Math.min(i * 30, 240)}ms backwards" data-url="${esc(b.url)}" title="${esc(b.url)}">
      <span class="row-icon">${favImg(b.url)}</span>
      <span class="row-main"><span class="row-title">${esc(b.title || b.url)}</span><span class="row-sub">${esc(b.url)}</span></span>
      <span class="row-actions"><button class="mini-btn" data-copy="${i}" title="Copy link" aria-label="Copy link">${I.copy}</button><button class="mini-btn" data-del="${i}" title="Remove bookmark">${I.close}</button></span>
    </div>`).join('')
    : `<div class="empty-state">${I.bookmark}<br>No bookmarks yet.<br>Open a page and press Ctrl+D.</div>`;
  $$('.row', listEl).forEach((row) => row.addEventListener('click', (e) => { if (!e.target.closest('[data-del]')) navigateInput(row.dataset.url); }));
  $$('[data-copy]', listEl).forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const bkm = bookmarks[Number(b.dataset.copy)];
    if (bkm && (await copyText(bkm.url))) toast('Link copied');
  }));
  $$('[data-del]', listEl).forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); bookmarks.splice(Number(b.dataset.del), 1); save(); renderChrome(); renderPage(tab); toast('Bookmark removed');
  }));
}

function renderDownloadsPage(tab) {
  pageShell(tab, {
    title: 'Downloads', sub: 'Files you download in ByAzen.',
    actions: downloadsCache.length ? `<button class="btn" id="clearDlBtn">Clear finished</button>` : '',
    body: `<div class="row-list" id="dlList"></div>`,
  });
  const renderList = () => {
    const listEl = $('#dlList', tab.el);
    if (!listEl) return;
    listEl.innerHTML = downloadsCache.length ? downloadsCache.map((d) => {
      const pct = d.total ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
      const state = d.state === 'completed' ? 'Completed' : d.state === 'progressing' ? `Downloading… ${pct}%` : d.state;
      return `<div class="row" style="cursor:default">
        <span class="row-icon">${I.download}</span>
        <span class="row-main"><span class="row-title">${esc(d.filename || 'Download')}</span>
        <span class="row-sub">${esc(d.savePath || d.url || '')}</span>
        ${d.state === 'progressing' ? `<span class="progress"><span class="progress-bar" style="width:${pct}%"></span></span>` : ''}
        </span>
        <span class="row-meta">${state}<br>${fmtBytes(d.received)}${d.total ? ' / ' + fmtBytes(d.total) : ''}</span>
        <span class="row-actions">
          ${d.state === 'completed' ? `<button class="mini-btn" data-open="${esc(d.id)}" title="Open file">${I.external}</button><button class="mini-btn" data-reveal="${esc(d.id)}" title="Show in folder">${I.folder}</button>` : ''}
          <button class="mini-btn" data-copyurl="${esc(d.url || '')}" title="Copy download link" aria-label="Copy download link">${I.copy}</button>
          ${d.savePath ? `<button class="mini-btn" data-copypath="${esc(d.savePath)}" title="Copy file path" aria-label="Copy file path">${I.link}</button>` : ''}
          <button class="mini-btn" data-remove="${esc(d.id)}" title="Remove from list">${I.close}</button>
        </span></div>`;
    }).join('') : `<div class="empty-state">${I.download}<br>No downloads yet.<br>Files you save from the web will appear here.</div>`;
    if (api) {
      $$('[data-open]', listEl).forEach((b) => b.addEventListener('click', () => api.downloads.open(b.dataset.open)));
      $$('[data-reveal]', listEl).forEach((b) => b.addEventListener('click', () => api.downloads.reveal(b.dataset.reveal)));
      $$('[data-remove]', listEl).forEach((b) => b.addEventListener('click', () => api.downloads.remove(b.dataset.remove)));
    }
    $$('[data-copyurl]', listEl).forEach((b) => b.addEventListener('click', async () => { if (await copyText(b.dataset.copyurl)) toast('Link copied'); }));
    $$('[data-copypath]', listEl).forEach((b) => b.addEventListener('click', async () => { if (await copyText(b.dataset.copypath)) toast('Path copied'); }));
  };
  renderList();
  tab._renderDownloads = renderList;
  const clearBtn = $('#clearDlBtn', tab.el);
  if (clearBtn && api) clearBtn.addEventListener('click', () => api.downloads.clear());
}
function refreshDownloadsPages() {
  tabs.filter((t) => t.kind === 'downloads').forEach((t) => { if (t._renderDownloads) t._renderDownloads(); else renderPage(t); });
  const active = downloadsCache.filter((d) => d.state === 'progressing' || d.state === 'started').length;
  const badge = $('#dlBadge');
  badge.hidden = active === 0;
  badge.textContent = active;
}

function renderSettingsPage(tab) {
  const engNames = { byazen: 'ByAzen Search', duckduckgo: 'DuckDuckGo', google: 'Google', bing: 'Bing' };
  pageShell(tab, {
    title: 'Settings', sub: 'Dark, minimal, yours. Everything is stored only on this device.',
    body: `
    <div class="section-title">Search</div>
    <div class="card">
      <div class="card-row"><div><div class="label">Search engine</div><div class="hint">Used for text typed in the address bar.<br>ByAzen Search shows your local history &amp; bookmarks first, then clean web results — no ads.</div></div>
        <select class="select" id="setEngine">${ENGINES.map((e) => `<option value="${e}" ${settings.engine === e ? 'selected' : ''}>${engNames[e]}</option>`).join('')}</select></div>
      <div class="card-row"><div><div class="label">Home page</div><div class="hint">Opened by the Home button. Use byazen://newtab for the start page.</div></div>
        <input class="text-input" id="setHomepage" type="text" value="${esc(settings.homepage)}" spellcheck="false"></div>
    </div>
    <div class="section-title">Appearance</div>
    <div class="card">
      <div class="card-row"><div><div class="label">Focus mode</div><div class="hint">Hides the bars and sidebar. Move the pointer to the top or left edge to bring them back.</div></div>
        <button class="switch ${settings.focusMode ? 'on' : ''}" id="setFocus" aria-label="Focus mode"></button></div>
      <div class="card-row"><div><div class="label">Bookmarks bar</div><div class="hint">Show saved pages under the address bar. Shortcut: Ctrl+Shift+B.</div></div>
        <button class="switch ${settings.showBookmarksBar ? 'on' : ''}" id="setBmBar" aria-label="Bookmarks bar"></button></div>
      <div class="card-row"><div><div class="label">Auto-hide sidebar</div><div class="hint">The left panel slides away and reappears when you move the pointer to the left edge. Turn off to pin it.</div></div>
        <button class="switch ${settings.autoHideSidebar ? 'on' : ''}" id="setAutoSidebar" aria-label="Auto-hide sidebar"></button></div>
    </div>
    <div class="section-title">Privacy</div>
    <div class="card">
      <div class="card-row"><div><div class="label">Clear browsing data</div><div class="hint">Cookies, cache and site storage for the built-in browser engine.</div></div>
        <button class="btn danger" id="setClearData">${I.trash} Clear</button></div>
      <div class="card-row"><div><div class="label">Clear history</div><div class="hint">Deletes the locally stored list of visited pages.</div></div>
        <button class="btn danger" id="setClearHistory">${I.trash} Clear</button></div>
    </div>
    <div class="section-title">Extensions</div>
    <div class="card">
      <div class="card-row"><div><div class="label">Chrome extensions</div><div class="hint">Load an unpacked extension folder or a .crx file (Chrome Web Store → Developer mode → Load unpacked). Loaded extensions stay active after restart. Note: extension toolbar popups may not work in ByAzen yet.</div></div>
        <button class="btn" id="extAdd">${I.plus} Add extension</button></div>
      <div id="extList"><div class="card-row"><div><div class="hint">Loading…</div></div></div></div>
    </div>
    <div class="section-title">About</div>
    <div class="card">
      <div class="card-row"><div><div class="label">ByAzen</div><div class="hint" id="aboutVersionLine">BROWSE BEYOND. — dark, minimal, focused.</div></div>
        <button class="btn" id="setAbout">Open about page</button></div>
    </div>`,
  });
  $('#setEngine', tab.el).addEventListener('change', (e) => { settings.engine = e.target.value; save(); toast(`Search engine: ${engNames[settings.engine]}`); });
  $('#setHomepage', tab.el).addEventListener('change', (e) => {
    settings.homepage = e.target.value.trim() || 'byazen://newtab'; save(); toast('Home page saved');
  });
  const bindSwitch = (sel, key, after) => $(sel, tab.el).addEventListener('click', () => {
    settings[key] = !settings[key]; save(); $(sel, tab.el).classList.toggle('on', settings[key]); if (after) after();
  });
  bindSwitch('#setFocus', 'focusMode', applyPrefs);
  bindSwitch('#setBmBar', 'showBookmarksBar', applyPrefs);
  bindSwitch('#setAutoSidebar', 'autoHideSidebar', applyPrefs);
  $('#setClearData', tab.el).addEventListener('click', () => confirmModal('Clear browsing data?', 'Cookies, cache and stored site data will be deleted. You may be signed out of websites.', 'Clear data', async () => {
    if (api) await api.app.clearData().catch(() => {});
    toast('Browsing data cleared');
  }));
  $('#setClearHistory', tab.el).addEventListener('click', () => confirmModal('Clear history?', 'All locally stored visited pages will be permanently deleted.', 'Clear history', () => { history = []; save(); toast('History cleared'); }));
  $('#setAbout', tab.el).addEventListener('click', () => openPage('about'));
  const extList = $('#extList', tab.el);
  const refreshExtList = async () => {
    if (!extList) return;
    if (!api || !api.extensions) {
      extList.innerHTML = `<div class="card-row"><div><div class="hint">Extensions are available in the desktop app (.exe).</div></div></div>`;
      return;
    }
    let list = [];
    try { list = (await api.extensions.list()) || []; } catch {}
    if (!extList.isConnected) return;
    extList.innerHTML = list.length ? list.map((e) => `
      <div class="card-row"><div style="min-width:0"><div class="label">${esc(e.name)}</div><div class="hint ext-path">${esc(e.path)}${e.version ? ' · v' + esc(e.version) : ''}</div></div>
      <button class="mini-btn" data-ext-remove="${esc(e.id)}" title="Remove extension" aria-label="Remove extension">${I.close}</button></div>`).join('')
      : `<div class="card-row"><div><div class="hint">No extensions loaded yet.</div></div></div>`;
    $$('[data-ext-remove]', extList).forEach((b) => b.addEventListener('click', async () => {
      await api.extensions.remove(b.dataset.extRemove).catch(() => {});
      toast('Extension removed');
      refreshExtList();
    }));
  };
  refreshExtList();
  const extAdd = $('#extAdd', tab.el);
  if (extAdd) extAdd.addEventListener('click', async () => {
    if (!api || !api.extensions) { toast('Extensions are available in the desktop app'); return; }
    const res = await api.extensions.load().catch((e) => ({ ok: false, error: String(e) }));
    if (res && res.ok) { toast(`Extension loaded: ${res.extension ? res.extension.name : ''}`); refreshExtList(); }
    else if (res && !res.canceled) toast(`Could not load extension${res.error ? ': ' + res.error : ''}`);
  });
  if (appInfo) $('#aboutVersionLine', tab.el).textContent = `Version ${appInfo.version || ''} · Electron ${appInfo.electron || ''} · Chromium ${appInfo.chrome || ''}`;
}

function renderAboutPage(tab) {
  const inner = $('.page-inner', tab.el);
  inner.innerHTML = `<div class="about">
    ${logoSVG()}
    <h1>ByAzen</h1>
    <div class="sub">BROWSE BEYOND.</div>
    <p class="meta" id="aboutMeta">Dark / Minimal / Focus<br>Less noise. More focus.</p>
    <div class="row-btns">
      <button class="btn primary" id="aboutNewTab">${I.plus} New tab</button>
      <button class="btn" id="aboutGithub">${I.external} GitHub repository</button>
    </div></div>`;
  $('#aboutNewTab', tab.el).addEventListener('click', () => createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }, { activate: true }));
  $('#aboutGithub', tab.el).addEventListener('click', () => openInputInNewTab('https://github.com/gggvkvh405-rgb/ByAzenBr'));
  if (appInfo) $('#aboutMeta', tab.el).innerHTML = `Version ${esc(appInfo.version || '')} · Electron ${esc(appInfo.electron || '')} · Chromium ${esc(appInfo.chrome || '')}<br>Dark / Minimal / Focus — Less noise. More focus.`;
}

async function renderSearchImages(tab, q, resultsEl) {
  resultsEl.innerHTML = `<div class="image-grid" aria-busy="true">${'<div class="img-skeleton"></div>'.repeat(6)}</div><p class="page-sub" id="imgStatus" style="margin-top:6px">Searching images…</p>`;
  const status = $('#imgStatus', resultsEl);
  if (!api || !api.search || !api.search.images) {
    if (status) status.innerHTML = `Image search runs in the desktop app. <a href="#" id="ddgImagesFallback" style="color:#fff">Open this image search on DuckDuckGo →</a>`;
    const a = $('#ddgImagesFallback', resultsEl);
    if (a) a.addEventListener('click', (e) => { e.preventDefault(); navigateInput(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`, tab); });
    return;
  }
  try {
    const res = await api.search.images(q);
    if (!resultsEl.isConnected || tab.searchMode !== 'images') return;
    const list = (res && res.results) || [];
    resultsEl.innerHTML = list.length ? `<div class="image-grid">${list.map((r, i) => `
      <figure class="image-card" data-url="${esc(r.image || r.url)}" title="${esc(r.title || r.image || '')}" style="animation:viewIn .35s ${Math.min(i * 35, 350)}ms backwards">
        <img src="${esc(r.thumbnail || r.image)}" alt="${esc(r.title || '')}" loading="lazy" decoding="async">
        <figcaption class="image-meta"><div class="image-title">${esc(r.title || '')}</div><div class="image-source">${esc(r.source || hostOf(r.url || r.image))}</div></figcaption>
      </figure>`).join('')}</div>`
      : `<p class="page-sub">No images found for “${esc(q)}”.</p>`;
    $$('.image-card', resultsEl).forEach((card) => card.addEventListener('click', () => openInputInNewTab(card.dataset.url)));
  } catch {
    if (resultsEl.isConnected) resultsEl.innerHTML = `<p class="page-sub">Image search is unavailable right now (no connection?).</p>`;
  }
}

async function renderSearchPage(tab) {
  const q = tab.query || '';
  pageShell(tab, {
    title: 'Search', sub: 'ByAzen Search — your history & bookmarks first, then the web. No ads, no trackers.',
    actions: `<div class="seg" role="tablist" aria-label="Search mode">
      <button class="seg-btn ${tab.searchMode !== 'images' ? 'active' : ''}" data-mode="all" role="tab">${I.search} All</button>
      <button class="seg-btn ${tab.searchMode === 'images' ? 'active' : ''}" data-mode="images" role="tab">${I.image} Images</button>
    </div>`,
    body: `<form class="search-hero-input" id="searchForm">${I.search}<input id="searchInput" type="text" value="${esc(q)}" placeholder="Search the web" spellcheck="false" autocomplete="off"></form>
    <div id="searchResults"><p class="page-sub">Type above and press Enter.</p></div>`,
  });
  $$('.seg-btn', tab.el).forEach((b) => b.addEventListener('click', () => {
    if (tab.searchMode === b.dataset.mode) return;
    tab.searchMode = b.dataset.mode; save(); renderPage(tab);
    const i = $('#searchInput', tab.el); if (i && tab.id === activeId) { i.focus(); i.select(); }
  }));
  $('#searchForm', tab.el).addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#searchInput', tab.el).value.trim();
    if (v) navigateInput(v, tab);
  });
  if (!q.trim()) { const i = $('#searchInput', tab.el); if (tab.id === activeId) i.focus(); return; }
  const resultsEl = $('#searchResults', tab.el);
  if (tab.searchMode === 'images') { renderSearchImages(tab, q, resultsEl); return; }
  const ql = q.toLowerCase();
  const local = [
    ...bookmarks.filter((b) => b.title.toLowerCase().includes(ql) || b.url.toLowerCase().includes(ql)).map((b) => ({ ...b, tag: 'Bookmark' })),
    ...history.filter((h) => h.title.toLowerCase().includes(ql) || h.url.toLowerCase().includes(ql)).slice(0, 8).map((h) => ({ ...h, tag: 'History' })),
  ].filter((v, i, a) => a.findIndex((x) => x.url === v.url) === i).slice(0, 8);
  const resultHTML = (r, tag, i = 0) => `<div class="result" style="animation:viewIn .35s ${Math.min(i * 40, 320)}ms backwards" data-url="${esc(r.url)}" title="${esc(r.url)}">
      <div class="result-title">${esc(r.title || r.url)}${tag ? `<span class="local-tag">${esc(tag)}</span>` : ''}</div>
      <div class="result-url">${esc(r.url)}</div>
      ${r.snippet ? `<div class="result-snippet">${esc(r.snippet)}</div>` : ''}</div>`;
  const bindResults = (root) => $$('.result', root).forEach((el) => el.addEventListener('click', () => navigateInput(el.dataset.url, tab)));
  resultsEl.innerHTML = `${local.length ? `<div class="section-title">On this device</div>${local.map((h, i) => resultHTML(h, h.tag, i)).join('')}` : ''}<div id="webResults"><p class="page-sub" style="margin-top:18px">Searching the web…</p></div>`;
  bindResults(resultsEl);
  const webEl = $('#webResults', resultsEl);
  if (!api || !api.search || !api.search.web) {
    webEl.innerHTML = `<p class="page-sub" style="margin-top:18px">Web search runs in the desktop app. <a href="#" id="ddgFallback" style="color:#fff">Open this search on DuckDuckGo →</a></p>`;
    const a = $('#ddgFallback', webEl);
    if (a) a.addEventListener('click', (e) => { e.preventDefault(); navigateInput(`https://duckduckgo.com/?q=${encodeURIComponent(q)}`, tab); });
    return;
  }
  try {
    const res = await api.search.web(q);
    if (tab.el.isConnected === false || activeTab() !== tab && tab.kind !== 'search') { /* still fine */ }
    if (!$('#webResults', tab.el)) return;
    const list = (res && res.results) || [];
    $('#webResults', tab.el).innerHTML = list.length
      ? `<div class="section-title">From the web</div>${list.map((r, i) => resultHTML(r, '', i)).join('')}`
      : `<p class="page-sub" style="margin-top:18px">No web results found.</p>`;
    bindResults($('#webResults', tab.el));
  } catch {
    const w = $('#webResults', tab.el);
    if (w) w.innerHTML = `<p class="page-sub" style="margin-top:18px">Web search is unavailable right now (no connection?).</p>`;
  }
}

/* ------------------------------------------------------------------ omnibox suggestions */
const omniInput = $('#omniInput'), omniForm = $('#omniForm'), suggestEl = $('#suggest');
let suggestItems = [], suggestIndex = -1;
function hideSuggest() { suggestEl.hidden = true; suggestItems = []; suggestIndex = -1; }
function buildSuggestions(value) {
  const q = value.trim();
  const items = [];
  if (!q) return items;
  if (looksLikeUrl(q)) items.push({ type: 'url', title: q.replace(/^https?:\/\//i, ''), sub: 'Open URL', input: q, icon: I.globe });
  else items.push({ type: 'search', title: `Search for “${q}”`, sub: settings.engine === 'byazen' ? 'ByAzen Search' : settings.engine, input: q, icon: I.search });
  const ql = q.toLowerCase();
  const seen = new Set();
  const pushLocal = (url, title, kind) => {
    if (seen.has(url)) return; seen.add(url);
    items.push({ type: kind, title: title || url, sub: url, input: url, faviconFor: url });
  };
  bookmarks.filter((b) => b.title.toLowerCase().includes(ql) || b.url.toLowerCase().includes(ql)).slice(0, 3).forEach((b) => pushLocal(b.url, b.title, 'bookmark'));
  history.filter((h) => h.title.toLowerCase().includes(ql) || h.url.toLowerCase().includes(ql)).slice(0, 5).forEach((h) => pushLocal(h.url, h.title, 'history'));
  return items.slice(0, 7);
}
function showSuggest() {
  suggestItems = buildSuggestions(omniInput.value);
  suggestIndex = -1;
  if (!suggestItems.length) { hideSuggest(); return; }
  const omniRect = omniForm.getBoundingClientRect();
  suggestEl.style.left = `${omniRect.left}px`;
  suggestEl.style.top = `${omniRect.bottom + 8}px`;
  suggestEl.style.width = `${omniRect.width}px`;
  suggestEl.innerHTML = suggestItems.map((it, i) => `
    <div class="suggest-item" data-i="${i}" role="option">
      ${it.faviconFor ? favImg(it.faviconFor) : it.icon}
      <span class="suggest-text"><span class="suggest-title">${esc(it.title)}</span><br><span class="suggest-sub">${esc(it.sub)}</span></span>
    </div>`).join('');
  suggestEl.hidden = false;
  $$('.suggest-item', suggestEl).forEach((el) => el.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const it = suggestItems[Number(el.dataset.i)];
    hideSuggest(); navigateInput(it.input); omniInput.blur();
  }));
}
function moveSuggest(dir) {
  if (suggestEl.hidden || !suggestItems.length) return;
  suggestIndex = (suggestIndex + dir + suggestItems.length) % suggestItems.length;
  $$('.suggest-item', suggestEl).forEach((el, i) => el.classList.toggle('sel', i === suggestIndex));
}
omniInput.addEventListener('input', showSuggest);
omniInput.addEventListener('focus', () => { omniInput.select(); if (omniInput.value.trim()) showSuggest(); });
omniInput.addEventListener('blur', () => { setTimeout(() => { hideSuggest(); renderChrome(); }, 120); });
omniInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSuggest(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveSuggest(-1); }
  else if (e.key === 'Escape') { hideSuggest(); omniInput.blur(); }
});
omniForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const chosen = suggestIndex >= 0 ? suggestItems[suggestIndex].input : omniInput.value;
  hideSuggest(); navigateInput(chosen); omniInput.blur();
});

/* ------------------------------------------------------------------ find in page */
const findbar = $('#findbar'), findInput = $('#findInput');
function openFind() {
  const tab = activeTab();
  if (!tab || tab.kind !== 'web' || !tab.wv) { toast('Find in page works on web pages'); return; }
  findbar.hidden = false;
  findInput.focus(); findInput.select();
  if (findInput.value) doFind(true);
}
function closeFind() {
  const tab = activeTab();
  if (tab && tab.wv) wvCall(tab, 'stopFinding', 'clearSelection');
  findbar.hidden = true; findInput.value = ''; $('#findCount').textContent = '';
}
function doFind(forward = true) {
  const tab = activeTab();
  if (!tab || !tab.wv) return;
  const v = findInput.value;
  if (!v) { $('#findCount').textContent = ''; wvCall(tab, 'stopFinding', 'clearSelection'); return; }
  try { tab.wv.findInPage(v, { forward, findNext: true }); } catch {}
}
findInput.addEventListener('input', () => doFind(true));
findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); doFind(!e.shiftKey); }
  if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
});

/* ------------------------------------------------------------------ menu / toast / modal */
const menuEl = $('#menu');
function closeMenu() { menuEl.hidden = true; }
function toggleMenu() {
  if (!menuEl.hidden) { closeMenu(); return; }
  const items = [
    { icon: I.plus, label: 'New tab', kbd: 'Ctrl+T', fn: () => createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }, { activate: true }) },
    { icon: I.external, label: 'New window', kbd: 'Ctrl+N', fn: () => api ? api.window.newWindow() : toast('New window is available in the desktop app') },
    { sep: true },
    { icon: I.history, label: 'History', kbd: 'Ctrl+H', fn: () => openPage('history') },
    { icon: I.bookmark, label: 'Bookmarks', fn: () => openPage('bookmarks') },
    { icon: I.download, label: 'Downloads', kbd: 'Ctrl+J', fn: () => openPage('downloads') },
    { icon: I.search, label: 'Find in page', kbd: 'Ctrl+F', fn: openFind },
    { sep: true },
    { icon: I.link, label: 'Copy page link', fn: async () => { const t = activeTab(); if (t && (t.kind === 'web' || t.kind === 'image') && (await copyText(t.url))) toast('Link copied'); else toast('Nothing to copy on this page'); } },
    { icon: I.gear, label: 'Settings', kbd: 'Ctrl+,', fn: () => openPage('settings') },
    { icon: I.moon, label: settings.focusMode ? 'Exit focus mode' : 'Focus mode', fn: () => { settings.focusMode = !settings.focusMode; save(); applyPrefs(); } },
    { icon: I.globe, label: 'About ByAzen', fn: () => openPage('about') },
  ];
  if (api) items.push({ sep: true }, { icon: I.close, label: 'Quit ByAzen', fn: () => api.app.quit() });
  menuEl.innerHTML = items.map((it, i) => it.sep
    ? '<div class="menu-sep"></div>'
    : `<button class="menu-item" data-menu="${i}" role="menuitem">${it.icon}<span>${esc(it.label)}</span>${it.kbd ? `<span class="kbd">${esc(it.kbd)}</span>` : ''}</button>`).join('');
  const r = $('#btnMenu').getBoundingClientRect();
  menuEl.style.top = `${r.bottom + 8}px`;
  menuEl.style.right = `${document.documentElement.clientWidth - r.right}px`;
  menuEl.style.left = 'auto';
  menuEl.hidden = false;
  $$('[data-menu]', menuEl).forEach((b) => b.addEventListener('click', () => { closeMenu(); items[Number(b.dataset.menu)].fn(); }));
}
document.addEventListener('click', (e) => {
  if (!menuEl.hidden && !e.target.closest('#menu') && !e.target.closest('#btnMenu')) closeMenu();
  if (!suggestEl.hidden && !e.target.closest('#suggest') && !e.target.closest('#omniForm')) hideSuggest();
});

function legacyCopy(value) {
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
function copyText(text) {
  const value = String(text || '');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(value).then(() => true).catch(() => legacyCopy(value));
  }
  return Promise.resolve(legacyCopy(value));
}
async function copyImageToClipboard(url) {
  if (api && api.clipboard && api.clipboard.copyImage) {
    try { return !!(await api.clipboard.copyImage(url)); } catch { return false; }
  }
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('fetch failed');
    let blob = await resp.blob();
    if (blob.type !== 'image/png') {
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width; canvas.height = bmp.height;
      canvas.getContext('2d').drawImage(bmp, 0, 0);
      blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch { return false; }
}
async function downloadFile(url, filename) {
  if (api && api.downloads && api.downloads.download) {
    // Desktop app: main process saves straight into the system Downloads
    // folder with a unique sequential name — never a folder dialog.
    const ok = await api.downloads.download(url).catch(() => false);
    toast(ok ? 'Downloading — saved to your Downloads folder' : 'Download failed');
    return;
  }
  const name = filename || imageName(url);
  if (typeof fetch === 'function') {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(String(resp.status));
      const blob = await resp.blob();
      const obj = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = obj; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(obj), 5000);
      toast('Downloading…');
      return;
    } catch { /* fall through to the plain link below */ }
  }
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  toast('Opened in a new tab — use "Save image as…" there');
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; }, 2200);
  setTimeout(() => el.remove(), 2500);
}
function confirmModal(title, body, confirmLabel, onOk) {
  const modal = $('#modal');
  modal.innerHTML = `<div class="modal-box"><h3>${esc(title)}</h3><p>${esc(body)}</p>
    <div class="modal-btns"><button class="btn" id="modalCancel">Cancel</button><button class="btn primary" id="modalOk">${esc(confirmLabel)}</button></div></div>`;
  modal.hidden = false;
  const close = () => { modal.hidden = true; modal.innerHTML = ''; };
  $('#modalCancel', modal).addEventListener('click', close);
  $('#modalOk', modal).addEventListener('click', () => { close(); onOk && onOk(); });
  modal.onclick = (e) => { if (e.target === modal) close(); };
}

/* ------------------------------------------------------------------ actions */
function reloadActive() {
  const tab = activeTab(); if (!tab) return;
  if (tab.kind === 'web' && tab.wv) { try { tab.wv.reload(); } catch {} }
  else if (tab.kind === 'web' && tab.frame) wvCall(tab, 'reload');
  else if (tab.kind !== 'newtab') renderPage(tab);
  updateGreeting();
}
function focusAddress() {
  const tab = activeTab();
  if (tab && tab.kind === 'newtab') { const i = $('.nt-search-input', tab.el); if (i) { i.focus(); i.select(); return; } }
  omniInput.focus(); omniInput.select();
}
function toggleBookmark() {
  const tab = activeTab();
  if (!tab || (tab.kind !== 'web' && tab.kind !== 'image')) { toast('Bookmarks are available on web pages'); return; }
  const i = bookmarks.findIndex((b) => b.url === tab.url);
  if (i >= 0) { bookmarks.splice(i, 1); toast('Bookmark removed'); }
  else { bookmarks.unshift({ url: tab.url, title: tab.title || tab.url }); toast('Bookmarked'); }
  save(); renderChrome();
}
function moveTab(dir) {
  if (tabs.length < 2) return;
  const i = tabs.findIndex((t) => t.id === activeId);
  const next = tabs[(i + dir + tabs.length) % tabs.length];
  if (next) activateTab(next.id);
}
function reopenTab() {
  const seed = closedStack.shift();
  if (!seed) { toast('No closed tab to reopen'); return; }
  createTab(seed);
}
function doAction(action) {
  if (!action || typeof action !== 'string') return;
  if (action === 'tab:new') createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }, { activate: true, focusNewtab: true }) && $('.nt-search-input', activeTab()?.el || document)?.focus();
  else if (action === 'tab:close') closeTab(activeTab());
  else if (action === 'tab:reopen') reopenTab();
  else if (action === 'tab:next') moveTab(1);
  else if (action === 'tab:prev') moveTab(-1);
  else if (action.startsWith('tab:index:')) { const i = Number(action.split(':')[2]); if (tabs[i]) activateTab(tabs[i].id); }
  else if (action === 'window:new') { if (api) api.window.newWindow(); }
  else if (action === 'focus:address') focusAddress();
  else if (action === 'nav:reload') reloadActive();
  else if (action === 'nav:back') { const t = activeTab(); if (t) wvCall(t, 'goBack'); }
  else if (action === 'nav:forward') { const t = activeTab(); if (t) wvCall(t, 'goForward'); }
  else if (action === 'bookmark:add') toggleBookmark();
  else if (action === 'page:history') openPage('history');
  else if (action === 'page:downloads') openPage('downloads');
  else if (action === 'page:settings') openPage('settings');
  else if (action === 'bookmarks-bar:toggle') { settings.showBookmarksBar = !settings.showBookmarksBar; save(); applyPrefs(); }
  else if (action === 'find:open') openFind();
  else if (action === 'overlay:close') { closeMenu(); hideSuggest(); if (!findbar.hidden) closeFind(); }
}

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === 'Escape') { closeMenu(); hideSuggest(); if (!findbar.hidden) closeFind(); return; }
  if (mod && key === 't' && e.shiftKey) { e.preventDefault(); doAction('tab:reopen'); return; }
  if (mod && key === 't') { e.preventDefault(); createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }, { activate: true }); const i = $('.nt-search-input', activeTab()?.el || document); if (i) i.focus(); return; }
  if (mod && key === 'w') { e.preventDefault(); closeTab(activeTab()); return; }
  if (mod && key === 'n' && !e.shiftKey) { e.preventDefault(); if (api) api.window.newWindow(); return; }
  if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); moveTab(e.shiftKey ? -1 : 1); return; }
  if (mod && (key === 'l' || key === 'k')) { e.preventDefault(); focusAddress(); return; }
  if (mod && key === 'f') { e.preventDefault(); openFind(); return; }
  if (mod && key === 'd') { e.preventDefault(); toggleBookmark(); return; }
  if (mod && key === 'r') { e.preventDefault(); reloadActive(); return; }
  if (mod && key === 'h') { e.preventDefault(); openPage('history'); return; }
  if (mod && key === 'j') { e.preventDefault(); openPage('downloads'); return; }
  if (mod && key === ',' ) { e.preventDefault(); openPage('settings'); return; }
  if (mod && e.shiftKey && key === 'b') { e.preventDefault(); settings.showBookmarksBar = !settings.showBookmarksBar; save(); applyPrefs(); return; }
  if (mod && /^[1-9]$/.test(key)) { e.preventDefault(); const t = tabs[Number(key) - 1]; if (t) activateTab(t.id); return; }
  if (e.key === 'F5') { e.preventDefault(); reloadActive(); return; }
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); const t = activeTab(); if (t) wvCall(t, 'goBack'); return; }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); const t = activeTab(); if (t) wvCall(t, 'goForward'); return; }
});

/* ------------------------------------------------------------------ prefs */
function applyPrefs() {
  document.body.classList.toggle('focus', !!settings.focusMode);
  document.body.classList.toggle('auto-sidebar', !!settings.autoHideSidebar);
  document.body.classList.remove('no-sidebar');
  if (!settings.autoHideSidebar) document.body.classList.remove('sidebar-reveal');
  if (!settings.focusMode) document.body.classList.remove('focus-reveal');
  renderChrome(); renderTabs();
}

/* ------------------------------------------------------------------ wiring */
function setIcon(sel, html) { const el = $(sel); if (el) el.innerHTML = html; }
function initStaticIcons() {
  setIcon('#btnNewTab', I.plus);
  setIcon('#winMin', I.minus); setIcon('#winMax', I.square); setIcon('#winClose', I.close);
  setIcon('#navBack', I.back); setIcon('#navForward', I.forward); setIcon('#navReload', I.reload); setIcon('#navHome', I.home);
  setIcon('#omniStar', I.star); setIcon('#omniLock', I.globe);
  setIcon('#btnShield', I.shield); setIcon('#btnExtensions', I.puzzle); setIcon('#btnPanel', I.panel);
  setIcon('#btnAvatar', I.user); setIcon('#btnMenu', I.dots);
  setIcon('#sideLogo', logoSVG());
  setIcon('#sideHome', I.grid); setIcon('#sideBookmarks', I.bookmark); setIcon('#sideHistory', I.history);
  setIcon('#sideDownloads', `${I.download}<span class="side-badge" id="dlBadge" hidden></span>`);
  setIcon('#sideFocus', I.moon); setIcon('#sideSettings', I.gear);
  setIcon('#findIcon', I.search); setIcon('#findPrev', svg('<path d="m18 15-6-6-6 6"/>')); setIcon('#findNext', svg('<path d="m6 9 6 6 6-6"/>')); setIcon('#findClose', I.close);
}
function wireChrome() {
  $('#btnNewTab').addEventListener('click', () => { createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }); const i = $('.nt-search-input', activeTab()?.el || document); if (i) i.focus(); });
  $('#navBack').addEventListener('click', () => { const t = activeTab(); if (t) wvCall(t, 'goBack'); });
  $('#navForward').addEventListener('click', () => { const t = activeTab(); if (t) wvCall(t, 'goForward'); });
  $('#navReload').addEventListener('click', reloadActive);
  $('#navHome').addEventListener('click', () => navigateInput(settings.homepage || 'byazen://newtab'));
  $('#omniStar').addEventListener('click', toggleBookmark);
  $('#btnShield').addEventListener('click', () => { openPage('settings'); toast('Tracking protection is on'); });
  $('#btnExtensions').addEventListener('click', async () => {
    openPage('settings');
    if (api && api.extensions) {
      try {
        const list = (await api.extensions.list()) || [];
        toast(list.length ? `${list.length} extension(s) loaded` : 'Add Chrome extensions in Settings → Extensions');
      } catch {}
    }
  });
  $('#btnPanel').addEventListener('click', () => {
    settings.autoHideSidebar = !settings.autoHideSidebar; save(); applyPrefs();
    toast(settings.autoHideSidebar ? 'Sidebar auto-hide on — hover the left edge' : 'Sidebar pinned');
  });
  $('#btnAvatar').addEventListener('click', () => openPage('settings'));
  $('#btnMenu').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
  $('#sideLogo').addEventListener('click', () => createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }));
  $('#sideHome').addEventListener('click', () => { const t = activeTab(); if (t && t.kind === 'newtab') { const i = $('.nt-search-input', t.el); if (i) i.focus(); } else createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }); });
  $('#sideBookmarks').addEventListener('click', () => openPage('bookmarks'));
  $('#sideHistory').addEventListener('click', () => openPage('history'));
  $('#sideDownloads').addEventListener('click', () => openPage('downloads'));
  $('#sideSettings').addEventListener('click', () => openPage('settings'));
  $('#sideFocus').addEventListener('click', () => { settings.focusMode = !settings.focusMode; save(); applyPrefs(); toast(settings.focusMode ? 'Focus mode on — move pointer to the top edge to reveal the bars' : 'Focus mode off'); });
  window.addEventListener('resize', positionTabIndicator);
  $('#findPrev').addEventListener('click', () => doFind(false));
  $('#findNext').addEventListener('click', () => doFind(true));
  $('#findClose').addEventListener('click', closeFind);
  // focus-mode reveal zones
  const revealOn = () => document.body.classList.add('focus-reveal');
  const revealOff = () => document.body.classList.remove('focus-reveal');
  $('#focusZoneTop').addEventListener('mouseenter', revealOn);
  $('#focusZoneLeft').addEventListener('mouseenter', revealOn);
  $('#header').addEventListener('mouseleave', () => { if (settings.focusMode) revealOff(); });
  $('#sidebar').addEventListener('mouseleave', () => {
    document.body.classList.remove('sidebar-reveal');
    if (settings.focusMode) revealOff();
  });
  // auto-hide sidebar: hovers at the left edge slide the panel in
  const sidebarZone = $('#sidebarZone'), sidebarEl = $('#sidebar');
  if (sidebarZone && sidebarEl) {
    sidebarZone.addEventListener('mouseenter', () => document.body.classList.add('sidebar-reveal'));
    sidebarZone.addEventListener('mouseleave', (e) => {
      if (!(e.relatedTarget instanceof Node && sidebarEl.contains(e.relatedTarget))) document.body.classList.remove('sidebar-reveal');
    });
  }
  // window controls
  if (api) {
    $('#winMin').addEventListener('click', () => api.window.minimize());
    $('#winMax').addEventListener('click', async () => { await api.window.maximize(); setMaxIcon(await api.window.isMaximized()); });
    $('#winClose').addEventListener('click', () => api.window.close());
    api.window.onStateChange((s) => setMaxIcon(!!(s && s.maximized)));
    api.window.isMaximized().then((m) => setMaxIcon(!!m)).catch(() => {});
  }
}
function setMaxIcon(maxed) {
  const el = $('#winMax'); if (!el) return;
  el.innerHTML = maxed ? svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h2"/>') : I.square;
  el.title = maxed ? 'Restore' : 'Maximize';
}

/* ------------------------------------------------------------------ boot */
(async function boot() {
  initStaticIcons();
  const { seeds, activeIndex } = await loadState();
  seeds.forEach((s) => createTab(s, { activate: false }));
  if (!tabs.length) createTab({ kind: 'newtab', url: 'byazen://newtab', title: 'New Tab' }, { activate: false });
  wireChrome();
  applyPrefs();
  activateTab(tabs[Math.min(activeIndex, tabs.length - 1)].id);
  updateGreeting();

  if (api) {
    try { appInfo = await api.app.info(); } catch {}
    try {
      downloadsCache = (await api.downloads.list()) || [];
      api.downloads.onChanged((list) => { downloadsCache = list || []; refreshDownloadsPages(); });
      refreshDownloadsPages();
    } catch {}
    api.tabs.onOpenUrl((url) => openUrlSmart(url));
    api.tabs.onSearch((text) => { const t = activeTab(); if (t) navigateInput(text, t); else openInputInNewTab(text); });
    api.tabs.onShortcut((action) => doAction(action));
  }
})();
