/** Стартовая страница: часы, звёздное поле, обои, плитки, поиск — как на макете. */
import { state, activeTab, get, subscribe, setSetting } from './state.js';
import * as engine from './engine.js';
import { api } from './api.js';
import { $, $$, icon, esc, toast, letterFavicon, debounce } from './ui.js';
import { prettyUrl, isInternal } from './url.js';

const DAYS_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONS_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS_RU = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
const MONS_RU = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export function initStart() {
  const cz = $('#btnCustomize');
  const st = $('#btnSettings');
  if (cz) cz.innerHTML = `${icon('pencil')}<span>Customize</span>`;
  if (st) st.innerHTML = `${icon('cog')}<span>Settings</span>`;
  paintWallpaper();
  renderTiles();
  tickClock();
  setInterval(tickClock, 1000);
  initStarfield();
  initSearchPill();
  initNote();

  $('#btnCustomize')?.addEventListener('click', () => import('./panels.js').then((m) => m.openCustomize()));
  $('#btnSettings')?.addEventListener('click', () => import('./panels.js').then((m) => m.openDrawer('settings')));
  $('#startRefresh')?.addEventListener('click', () => {
    paintWallpaper();
    initStarfield(true);
    toast('Стартовая обновлена', { timeout: 1400 });
  });
  subscribe((scope) => {
    if (scope === 'settings') paintWallpaper();
    if (scope === 'tiles' || scope === 'boot') renderTiles();
    if (scope === 'history') renderRecent();
  });
  window.addEventListener('resize', debounce(() => initStarfield(true), 250));
}

/* ----------------------------- часы ----------------------------- */

function tickClock() {
  const now = new Date();
  const lang = get('ui.language', 'ru');
  const h24 = get('ui.clock24', true);
  const secs = get('ui.showClockSeconds', false);
  const hh = h24 ? String(now.getHours()).padStart(2, '0') : String(((now.getHours() + 11) % 12) + 1);
  const time = [hh, String(now.getMinutes()).padStart(2, '0'), secs ? String(now.getSeconds()).padStart(2, '0') : null]
    .filter(Boolean)
    .join(':');
  const date =
    lang === 'en'
      ? `${DAYS_EN[now.getDay()]}, ${MONS_EN[now.getMonth()]} ${now.getDate()}`
      : `${DAYS_RU[now.getDay()]}, ${now.getDate()} ${MONS_RU[now.getMonth()]}`;
  const t = $('#clockTime');
  const d = $('#clockDate');
  if (t) t.textContent = time;
  if (d) d.textContent = date;
  document.title = `${activeTab()?.title || 'ByAzen'} — ByAzen`;
}

/* ----------------------------- обои ----------------------------- */

export function paintWallpaper() {
  const layer = $('#startImg');
  const root = $('#start');
  if (!layer || !root) return;
  const id = get('start.wallpaper', 'manga-noir');
  const custom = (get('start.customWallpaper', '') || '').trim();
  const cfg = (state.config?.wallpapers || []).find((w) => w.id === id);
  const blur = Number(get('start.blur', 0)) || 0;
  const dim = Number(get('start.dim', 18)) || 0;
  const align = get('start.alignment', 'right');

  root.dataset.wallpaper = custom ? 'custom' : id;
  root.dataset.align = align;
  root.style.setProperty('--wall-dim', `${dim}%`);
  root.style.setProperty('--wall-blur', `${blur}px`);
  root.classList.toggle('wall-css', !custom && (!cfg || cfg.kind !== 'image'));

  const src = custom || cfg?.file;
  if (src) {
    layer.style.backgroundImage = `url("${/^https?:|^data:/.test(src) ? src : '/' + src.replace(/^\//, '')}")`;
  } else {
    layer.style.backgroundImage = '';
  }
  root.classList.toggle('stars-on', get('start.stars', true) !== false);
}

/* ----------------------------- звёзды ----------------------------- */

let stars = [];
let raf = 0;

export function initStarfield(force = false) {
  const canvas = $('#stars');
  if (!canvas) return;
  const enabled = get('start.stars', true) !== false;
  let ctx = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  if (force) stars = [];
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!enabled) {
    ctx.clearRect(0, 0, w, h);
    cancelAnimationFrame(raf);
    return;
  }
  const density = Number(get('start.starDensity', 1)) || 1;
  const target = Math.round((w * h) / 9000 * density);
  while (stars.length < target) {
    stars.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.1 + 0.25,
      a: Math.random(),
      s: Math.random() * 0.012 + 0.002,
      drift: Math.random() * 0.05 + 0.01,
    });
  }
  stars.length = target;
  cancelAnimationFrame(raf);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    for (const st of stars) {
      st.a += st.s;
      const alpha = 0.25 + Math.abs(Math.sin(st.a)) * 0.75;
      if (!reduce) {
        st.y -= st.drift;
        if (st.y < -2) st.y = h + 2;
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(draw);
  };
  draw();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelAnimationFrame(raf);
  else if (get('start.stars', true) !== false) initStarfield();
});

/* ----------------------------- плитки ----------------------------- */

export function renderTiles() {
  const host = $('#tiles');
  if (!host) return;
  const tiles = state.tiles || [];
  const show = get('start.showTiles', true) !== false;
  host.hidden = !show;
  host.dataset.style = get('start.tileStyle', 'circle');
  host.innerHTML = tiles
    .map(
      (t, i) => `<button class="tile" data-i="${i}" title="${esc(t.label)} → ${esc(t.url)}">
        <span class="tile-orb">${icon(t.icon || 'globe')}</span>
        <span class="tile-label">${esc(t.label)}</span>
      </button>`,
    )
    .join('');
  host.querySelectorAll('.tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tile = state.tiles[Number(btn.dataset.i)];
      if (!tile) return;
      const tab = activeTab();
      engine.openInput(tile.url, { tabId: tab?.id });
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const tile = state.tiles[Number(btn.dataset.i)];
      if (tile) engine.addTab(tile.url, { background: true });
    });
  });
  renderRecent();
}

function renderRecent() {
  const host = $('#recentRow');
  if (!host) return;
  const show = get('start.showRecent', false);
  host.hidden = !show;
  if (!show) return;
  const items = state.history.slice(0, 8);
  host.innerHTML = items.length
    ? `<span class="recent-label">Недавнее</span>` +
      items
        .map(
          (h) => `<button class="recent-chip" data-url="${esc(h.url)}">
            <img src="${esc(h.favicon || letterFavicon(h.url))}" alt="" onerror="this.src='${letterFavicon(h.url)}'">
            <span>${esc((h.title || prettyUrl(h.url)).slice(0, 34))}</span>
          </button>`,
        )
        .join('')
    : `<span class="recent-label">История пуста — начните с плиток ниже</span>`;
  host.querySelectorAll('.recent-chip').forEach((chip) =>
    chip.addEventListener('click', () => engine.openInput(chip.dataset.url)),
  );
}

/* ----------------------------- поиск ----------------------------- */

function initSearchPill() {
  const input = $('#startInput');
  const box = $('#startSuggest');
  const form = $('#searchPill');
  if (!input || !form) return;

  let items = [];
  let index = -1;

  const fill = (list) => {
    items = list;
    index = -1;
    box.classList.toggle('open', list.length > 0);
    box.innerHTML = list
      .map((s, i) => {
        const ic = { history: 'clock', bookmark: 'bookmark', search: 'search', site: 'globe' }[s.type] || 'search';
        return `<button class="suggestion" data-i="${i}"><span class="sg-icon">${icon(ic)}</span>
          <span class="sg-main"><span class="sg-title">${s.type === 'search' ? `Искать «${esc(s.text)}»` : esc(s.text || s.url)}</span>
          <span class="sg-url">${esc(prettyUrl(s.url))}</span></span><span class="sg-note">${esc(s.note || '')}</span></button>`;
      })
      .join('');
  };

  const ask = debounce(async (q) => {
    if (!q.trim()) {
      const recents = state.history.slice(0, 6).map((h) => ({ type: 'history', text: h.title, url: h.url, note: 'Недавнее' }));
      return fill(recents);
    }
    try {
      fill(await api.suggest(q));
    } catch {
      const tpl = (state.config?.searchEngines || []).find((e) => e.id === get('browser.searchEngine'))?.template;
      const url = (tpl || 'https://duckduckgo.com/?q={query}').replace('{query}', encodeURIComponent(q));
      fill([{ type: 'search', text: q, url, note: 'Поиск' }]);
    }
  }, 170);

  input.addEventListener('input', () => ask(input.value));
  input.addEventListener('focus', () => {
    $('#start').classList.add('searching');
    ask(input.value);
  });
  input.addEventListener('blur', () => setTimeout(() => $('#start').classList.remove('searching'), 200));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      index = (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length);
      [...box.children].forEach((c, i) => c.classList.toggle('sel', i === index));
    } else if (e.key === 'Escape') {
      input.value = '';
      box.classList.remove('open');
      input.blur();
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const chosen = index >= 0 ? items[index] : null;
    const value = chosen?.url || input.value.trim();
    if (!value) return;
    box.classList.remove('open');
    const tab = activeTab();
    const url = engine.openInput(value, { tabId: tab?.id, newTab: Boolean(e.ctrlKey || e.metaKey) && tab && !isInternal(tab.url) });
    if (url) {
      input.value = '';
      input.blur();
    }
  });

  box.addEventListener('mousedown', (e) => {
    const row = e.target.closest('.suggestion');
    if (!row) return;
    e.preventDefault();
    const item = items[Number(row.dataset.i)];
    if (item) {
      engine.openInput(item.url);
      box.classList.remove('open');
      input.value = '';
    }
  });
}

/* ----------------------------- заметка ----------------------------- */

function initNote() {
  const note = $('#startNote');
  if (!note) return;
  note.value = get('start.note', '') || '';
  const sync = () => {
    setSetting('start.showNote', get('start.showNote') || note.value.trim().length > 0);
    setSetting('start.note', note.value.slice(0, 400));
  };
  note.addEventListener('input', debounce(sync, 600));
  const applyVisibility = () => {
    note.hidden = get('start.showNote', false) === false;
  };
  applyVisibility();
  subscribe((scope) => scope === 'settings' && applyVisibility());
}
