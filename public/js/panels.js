/** Панели ByAzen: закладки, история, загрузки, меню, настройки, кастомизация, справка. */
import { state, get, setSetting, emit, activeTab, subscribe } from './state.js';
import { api } from './api.js';
import * as engine from './engine.js';
import { $, $$, icon, esc, toast, modal, confirmDialog, timeAgo, fmtBytes, letterFavicon, debounce } from './ui.js';
import { prettyUrl, isInternal, safeExternal } from './url.js';
import { toggleBookmark } from './chrome.js';
import { paintWallpaper } from './start.js';

let drawerKind = null;
let drawerFilter = '';

export function initPanels() {
  const closeBtn = $('#drawerClose');
  closeBtn.innerHTML = icon('close');
  closeBtn.addEventListener('click', closeDrawer);
  $('#drawerSearch')?.setAttribute('placeholder', 'Фильтр по названию или адресу…');
  $('#drawerBackdrop').addEventListener('click', closeDrawer);
  $('#drawerSearch')?.addEventListener('input', (e) => {
    drawerFilter = e.target.value;
    renderDrawerBody();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#drawer').classList.contains('open')) closeDrawer();
  });
  window.addEventListener('click', (e) => {
    const pop = $('#popover');
    if (pop?.hidden) return;
    if (!pop.contains(e.target) && !e.target.closest('[data-pop]')) pop.hidden = true;
  });
  subscribe((scope) => {
    if (scope === 'history' && drawerKind === 'history') renderDrawerBody();
    if (scope === 'bookmarks' && drawerKind === 'bookmarks') renderDrawerBody();
    if (scope === 'downloads' && drawerKind === 'downloads') renderDrawerBody();
  });
}

/* ----------------------------- drawer ----------------------------- */

const DRAWERS = {
  bookmarks: { title: 'Закладки', icon: 'bookmark', tabs: true },
  history: { title: 'История', icon: 'clock', tabs: true },
  downloads: { title: 'Загрузки', icon: 'download', tabs: true },
};

export function openDrawer(kind) {
  if (kind === 'settings') return openSettings();
  if (kind === 'customize') return openCustomize();
  if (!DRAWERS[kind]) return;
  drawerKind = kind;
  drawerFilter = '';
  const drawer = $('#drawer');
  drawer.classList.add('open');
  $('#drawerBackdrop').hidden = false;
  $('#drawerSearch').value = '';
  renderDrawerHead();
  renderDrawerBody();
  requestAnimationFrame(() => drawer.classList.add('in'));
}

export function closeDrawer() {
  const drawer = $('#drawer');
  drawer.classList.remove('in');
  $('#drawerBackdrop').hidden = true;
  setTimeout(() => drawer.classList.remove('open'), 240);
  drawerKind = null;
}

function renderDrawerHead() {
  $('#drawerTabs').innerHTML = Object.entries(DRAWERS)
    .map(([id, cfg]) => `<button class="dtab${id === drawerKind ? ' active' : ''}" data-kind="${id}">${icon(cfg.icon)}<span>${cfg.title}</span></button>`)
    .join('');
  $('#drawerTabs').querySelectorAll('.dtab').forEach((b) => b.addEventListener('click', () => openDrawer(b.dataset.kind)));
  const title = $('#drawerTitle');
  if (title) title.textContent = DRAWERS[drawerKind].title;
}

function renderDrawerBody() {
  const body = $('#drawerBody');
  if (!body || !drawerKind) return;
  const q = drawerFilter.trim().toLowerCase();
  if (drawerKind === 'bookmarks') body.innerHTML = bookmarksHtml(q);
  if (drawerKind === 'history') body.innerHTML = historyHtml(q);
  if (drawerKind === 'downloads') body.innerHTML = downloadsHtml(q);
  bindDrawerBody(body);
  renderDrawerActions();
}

function renderDrawerActions() {
  const foot = $('#drawerFoot');
  const map = {
    bookmarks: [
      { label: 'Текущая страница', icon: 'star', onClick: () => toggleBookmark() },
      { label: 'Экспорт', icon: 'download', onClick: exportBookmarks },
      { label: 'Импорт', icon: 'layers', onClick: importBookmarks },
      { label: 'Удалить все', icon: 'trash', onClick: async () => { if (await confirmDialog({ message: 'Удалить все закладки?', confirmLabel: 'Удалить' })) { state.bookmarks = []; await api.wipe('bookmarks'); emit('bookmarks'); renderDrawerBody(); } } },
    ],
    history: [
      { label: 'Открыть всё заново', icon: 'reload', onClick: restoreSession },
      { label: 'Очистить историю', icon: 'trash', onClick: async () => { if (await confirmDialog({ message: 'Очистить всю историю?', confirmLabel: 'Очистить' })) { state.history = []; await api.clearHistory().catch(() => {}); emit('history'); renderDrawerBody(); } } },
    ],
    downloads: [
      { label: 'Папка загрузок', icon: 'external', onClick: () => toast('Файлы сохраняются системным браузером — посмотрите «Загрузки» в ОС') },
      { label: 'Очистить список', icon: 'trash', onClick: async () => { state.downloads = []; await api.clearDownloads().catch(() => {}); emit('downloads'); renderDrawerBody(); } },
    ],
  };
  foot.innerHTML = (map[drawerKind] || [])
    .map((a, i) => `<button class="btn btn-ghost" data-i="${i}">${icon(a.icon)}<span>${esc(a.label)}</span></button>`)
    .join('');
  const handlers = map[drawerKind] || [];
  foot.querySelectorAll('.btn').forEach((b) => b.addEventListener('click', () => handlers[Number(b.dataset.i)].onClick()));
}

function bookmarksHtml(q) {
  const list = state.bookmarks.filter((b) => !q || (b.title || '').toLowerCase().includes(q) || b.url.toLowerCase().includes(q));
  if (!list.length) return emptyState('star', q ? 'Ничего не найдено' : 'Закладок пока нет', q ? '' : 'Нажмите ★ в адресной строке или Ctrl+D');
  const groups = {};
  for (const b of list) (groups[b.group || 'Закладки'] ||= []).push(b);
  return Object.entries(groups)
    .map(
      ([group, items]) => `<section class="group"><h4>${esc(group)} <span>${items.length}</span></h4><ul>${items
        .map(
          (b) => `<li class="row-item" data-id="${b.id}" data-url="${esc(b.url)}">
            <img src="${esc(b.favicon || letterFavicon(b.url))}" alt="" onerror="this.src='${letterFavicon(b.url)}'">
            <span class="ri-main"><b>${esc(b.title || b.url)}</b><i>${esc(prettyUrl(b.url))}</i></span>
            <span class="ri-actions">
              <button data-act="newtab" title="В новой вкладке">${icon('plus')}</button>
              <button data-act="edit" title="Переименовать">${icon('pencil')}</button>
              <button data-act="del" title="Удалить">${icon('trash')}</button>
            </span></li>`,
        )
        .join('')}</ul></section>`,
    )
    .join('');
}

function historyHtml(q) {
  const list = state.history.filter((h) => !q || (h.title || '').toLowerCase().includes(q) || h.url.toLowerCase().includes(q));
  if (!list.length) return emptyState('clock', q ? 'Ничего не найдено' : 'История пуста', 'Выключено в настройках или ещё нечего показывать');
  const byDay = new Map();
  for (const h of list) {
    const key = dayLabel(h.ts || Date.now());
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(h);
  }
  return [...byDay.entries()]
    .slice(0, 30)
    .map(
      ([day, items]) => `<section class="group"><h4>${esc(day)} <span>${items.length}</span></h4><ul>${items
        .slice(0, 120)
        .map(
          (h) => `<li class="row-item" data-url="${esc(h.url)}" data-id="${h.id}">
          <span class="ri-time">${new Date(h.ts || Date.now()).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
          <img src="${esc(h.favicon || letterFavicon(h.url))}" alt="" onerror="this.src='${letterFavicon(h.url)}'">
          <span class="ri-main"><b>${esc(h.title || h.url)}</b><i>${esc(prettyUrl(h.url))}</i></span>
          <span class="ri-actions"><button data-act="newtab" title="В новой вкладке">${icon('plus')}</button><button data-act="del" title="Удалить">${icon('trash')}</button></span>
        </li>`,
        )
        .join('')}</ul></section>`,
    )
    .join('');
}

function downloadsHtml(q) {
  const list = state.downloads.filter((d) => !q || (d.filename || '').toLowerCase().includes(q) || (d.url || '').toLowerCase().includes(q));
  if (!list.length) return emptyState('download', 'Загрузок нет', 'ByAzen перехватывает файлы (pdf, zip, mp4…) и сохраняет их через систему');
  return `<ul>${list
    .map(
      (d) => `<li class="row-item" data-url="${esc(d.url)}" data-id="${d.id}">
        <span class="ri-kind">${icon(d.mime?.startsWith('image') ? 'image' : d.mime?.startsWith('video') ? 'video' : 'download')}</span>
        <span class="ri-main"><b>${esc(d.filename)}</b><i>${esc(engine.hostOf(d.url) || prettyUrl(d.url))} · ${d.bytes ? fmtBytes(d.bytes) : timeAgo(d.ts)}</i></span>
        <span class="ri-actions"><button data-act="open" title="Открыть">${icon('external')}</button><button data-act="copy" title="Скопировать ссылку">${icon('copy')}</button><button data-act="del">${icon('trash')}</button></span>
      </li>`,
    )
    .join('')}</ul>`;
}

function bindDrawerBody(body) {
  body.querySelectorAll('.row-item').forEach((li) => {
    li.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      const url = li.dataset.url;
      const id = li.dataset.id;
      if (!btn) return engine.openInput(url, e.ctrlKey || e.metaKey ? { newTab: true } : {});
      const act = btn.dataset.act;
      if (act === 'newtab') engine.addTab(url);
      if (act === 'del') {
        if (drawerKind === 'history') {
          state.history = state.history.filter((h) => h.id !== id);
          api.removeHistory(id).catch(() => {});
        }
        if (drawerKind === 'bookmarks') {
          state.bookmarks = state.bookmarks.filter((b) => b.id !== id);
          api.removeBookmark(id).catch(() => {});
          emit('bookmarks');
        }
        if (drawerKind === 'downloads') {
          state.downloads = state.downloads.filter((d) => d.id !== id);
          api.removeDownload(id).catch(() => {});
        }
        renderDrawerBody();
      }
      if (act === 'open') engine.openExternal(url);
      if (act === 'copy') navigator.clipboard?.writeText(url).then(() => toast('Ссылка скопирована', { timeout: 1600 }));
      if (act === 'edit') {
        const b = state.bookmarks.find((x) => x.id === id);
        const title = prompt('Название закладки', b?.title || '');
        if (title && b) {
          b.title = title;
          api.updateBookmark(b.id, { title }).catch(() => {});
          renderDrawerBody();
        }
      }
      e.stopPropagation();
    });
  });
}

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date(Date.now() - 864e5);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Сегодня';
  if (same(d, yest)) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
}

function emptyState(ic, title, hint) {
  return `<div class="empty"><span class="empty-icon">${icon(ic)}</span><b>${esc(title)}</b><p>${esc(hint || '')}</p></div>`;
}

function restoreSession() {
  const urls = state.history.slice(0, 12).map((h) => h.url);
  if (!urls.length) return toast('Нет недавних страниц');
  urls.forEach((u) => engine.addTab(u, { background: true }));
  toast(`Открыто вкладок: ${urls.length}`, { kind: 'ok' });
}

async function exportBookmarks() {
  const payload = { app: 'ByAzen', kind: 'bookmarks', exportedAt: new Date().toISOString(), items: state.bookmarks };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'byazen-bookmarks.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(`Экспортировано закладок: ${state.bookmarks.length}`, { kind: 'ok' });
}

function importBookmarks() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const items = Array.isArray(parsed) ? parsed : parsed.items || [];
      let added = 0;
      for (const it of items) {
        if (!it?.url) continue;
        const exists = state.bookmarks.some((b) => b.url === it.url);
        if (exists) continue;
        state.bookmarks.unshift({ id: `b_${Date.now().toString(36)}${added}`, url: it.url, title: it.title || it.url, group: it.group || 'Импорт', ts: Date.now(), favicon: it.favicon || '' });
        api.addBookmark(state.bookmarks[0]).catch(() => {});
        added += 1;
      }
      emit('bookmarks');
      renderDrawerBody();
      toast(`Импортировано: ${added}`, { kind: 'ok' });
    } catch (err) {
      toast(`Не удалось прочитать файл: ${err.message}`, { kind: 'error' });
    }
  };
  input.click();
}

/* ----------------------------- popover (меню, page info) ----------------------------- */

function popover(anchor, html, bind) {
  const pop = $('#popover');
  pop.innerHTML = html;
  pop.hidden = false;
  const rect = anchor.getBoundingClientRect();
  pop.style.top = `${Math.min(window.innerHeight - 320, rect.bottom + 8)}px`;
  pop.style.left = `${Math.max(12, Math.min(window.innerWidth - 300, rect.right - 260))}px`;
  bind?.(pop);
  return pop;
}

export function openMenu(anchor) {
  const tab = activeTab();
  const zoom = Math.round((Number(get('browser.zoom', 1)) || 1) * 100);
  const html = `<div class="menu">
    <button data-a="newtab">${icon('plus')}<span>Новая вкладка</span><kbd>Ctrl T</kbd></button>
    <button data-a="dup">${icon('copy')}<span>Дублировать вкладку</span></button>
    <div class="menu-sep"></div>
    <button data-a="history">${icon('clock')}<span>История</span><kbd>Ctrl H</kbd></button>
    <button data-a="bookmarks">${icon('bookmark')}<span>Закладки</span><kbd>Ctrl B</kbd></button>
    <button data-a="downloads">${icon('download')}<span>Загрузки</span></button>
    ${tab && !isInternal(tab.url) ? `<button data-a="reader">${icon('reader')}<span>Режим чтения</span></button>` : ''}
    <div class="menu-sep"></div>
    <div class="menu-zoom">
      <button data-a="zoomout">${icon('minus')}</button>
      <span>Масштаб <b>${zoom}%</b></span>
      <button data-a="zoomin">${icon('plus')}</button>
      <button data-a="zoomreset" class="menu-mini">Сброс</button>
    </div>
    <div class="menu-sep"></div>
    <button data-a="chrome">${icon('window')}<span>Скрыть/показать панели</span><kbd>Ctrl J</kbd></button>
    <button data-a="theme">${icon(state.settings.ui?.theme === 'paper' ? 'bolt' : 'incognito')}<span>Тема: ${esc(get('ui.theme', 'midnight'))}</span></button>
    <button data-a="customize">${icon('pencil')}<span>Персонализация</span></button>
    <button data-a="settings">${icon('cog')}<span>Настройки</span><kbd>Ctrl ,</kbd></button>
    <button data-a="help">${icon('alert')}<span>Справка и горячие клавиши</span></button>
    <div class="menu-sep"></div>
    <button data-a="closeall">${icon('trash')}<span>Закрыть другие вкладки</span></button>
    <button data-a="exit">${icon('close')}<span>Выйти из ByAzen</span></button>
  </div>`;
  popover(anchor, html, (pop) => {
    pop.querySelectorAll('[data-a]').forEach((b) =>
      b.addEventListener('click', async () => {
        pop.hidden = true;
        const a = b.dataset.a;
        if (a === 'newtab') engine.addTab();
        else if (a === 'dup') engine.addTab(activeTab()?.url);
        else if (a === 'history' || a === 'bookmarks' || a === 'downloads') openDrawer(a);
        else if (a === 'reader') import('./reader.js').then((m) => m.open());
        else if (a === 'zoomin') chromeZoom(0.1);
        else if (a === 'zoomout') chromeZoom(-0.1);
        else if (a === 'zoomreset') chromeZoom(0, true);
        else if (a === 'chrome') toggleChrome();
        else if (a === 'theme') cycleTheme();
        else if (a === 'customize') openCustomize();
        else if (a === 'settings') openDrawer('settings');
        else if (a === 'help') openHelp();
        else if (a === 'closeall') {
          const active = activeTab();
          for (const t of state.tabs) if (t.id !== active?.id) engine.destroyFrame(t.id);
          state.tabs = active ? [active] : [];
          emit('tabs');
          toast('Остальные вкладки закрыты');
        } else if (a === 'exit') exitApp();
      }),
    );
  });
}

function chromeZoom(delta, reset) {
  import('./chrome.js').then((m) => {
    if (reset) {
      setSetting('browser.zoom', 1);
      engine.setZoom(1);
    } else m.zoomBy(delta);
  });
}

export function openPageInfo() {
  const tab = activeTab();
  if (!tab || isInternal(tab.url)) return toast('Это внутренняя страница ByAzen');
  const host = engine.hostOf(tab.url);
  const secure = /^https:/i.test(tab.url);
  const html = `<div class="info">
    <div class="info-head"><img src="${esc(tab.favicon || letterFavicon(tab.url))}" alt=""><div><b>${esc(host)}</b><i>${esc(prettyUrl(tab.url)).slice(0, 90)}</i></div></div>
    <div class="info-grid">
      <span>Соединение</span><b>${secure ? 'HTTPS (защищено)' : 'HTTP (не защищено)'}</b>
      <span>Движок</span><b>${engine.engineMode() === 'proxy' ? 'Прокси ByAzen' : 'Напрямую (iframe)'}</b>
      <span>Изоляция</span><b>${get('browser.isolation', 'compat') === 'strict' ? 'strict (opaque origin)' : 'compat'}</b>
      <span>Коokies сайта</span><b>в памяти сервера</b>
    </div>
    <div class="info-actions">
      <button data-a="direct">${icon('external')}Напрямую</button>
      <button data-a="proxy">${icon('layers')}Через прокси</button>
      <button data-a="copy">${icon('copy')}Скопировать</button>
      <button data-a="reader">${icon('reader')}Читать</button>
    </div>
  </div>`;
  const anchor = $('#secChip');
  popover(anchor, html, (pop) => {
    pop.querySelectorAll('[data-a]').forEach((b) =>
      b.addEventListener('click', () => {
        pop.hidden = true;
        const a = b.dataset.a;
        if (a === 'direct') engine.openExternal(tab.url);
        if (a === 'proxy') engine.setTabMode(tab, 'proxy');
        if (a === 'copy') navigator.clipboard?.writeText(tab.url).then(() => toast('Адрес скопирован'));
        if (a === 'reader') import('./reader.js').then((m) => m.open(tab.url));
      }),
    );
  });
}

/* ----------------------------- настройки ----------------------------- */

export function openSettings() {
  const s = state.settings;
  const body = document.createElement('div');
  body.className = 'settings';
  body.innerHTML = `
    <nav class="settings-nav">
      ${[['appearance', 'window', 'Внешний вид'], ['start', 'image', 'Стартовая'], ['engine', 'layers', 'Движок'], ['privacy', 'shield', 'Приватность'], ['data', 'download', 'Данные'], ['about', 'alert', 'О браузере']]
        .map(([id, ic, label], i) => `<button class="snav${i === 0 ? ' active' : ''}" data-sec="${id}">${icon(ic)}<span>${label}</span></button>`)
        .join('')}
    </nav>
    <div class="settings-panes">
      ${paneAppearance(s)}
      ${paneStart(s)}
      ${paneEngine(s)}
      ${panePrivacy(s)}
      ${paneData(s)}
      ${paneAbout()}
    </div>`;

  const m = modal({ title: 'Настройки ByAzen', subtitle: 'Всё сохраняется на сервере и в localStorage', content: body, size: 'lg' });

  body.querySelectorAll('.snav').forEach((b) =>
    b.addEventListener('click', () => {
      body.querySelectorAll('.snav').forEach((x) => x.classList.toggle('active', x === b));
      body.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.dataset.sec === b.dataset.sec));
      body.querySelector('.settings-panes').scrollTop = 0;
    }),
  );
  bindSettings(body);
  return m;
}

function row(label, hint, control) {
  return `<label class="srow"><span class="srow-text"><b>${esc(label)}</b>${hint ? `<i>${esc(hint)}</i>` : ''}</span><span class="srow-ctl">${control}</span></label>`;
}
function sw(key, value) {
  return `<button class="switch${value ? ' on' : ''}" role="switch" aria-checked="${Boolean(value)}" data-sw="${key}"><i></i></button>`;
}
function sel(key, value, options) {
  return `<select data-sel="${key}">${options.map((o) => `<option value="${esc(o[0])}"${o[0] === value ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
}
function rng(key, value, min, max, step = 1, unit = '') {
  return `<span class="rng"><input type="range" data-rng="${key}" min="${min}" max="${max}" step="${step}" value="${value ?? min}"><output data-out="${key}">${value ?? min}${unit}</output></span>`;
}

function paneAppearance(s) {
  return `<section class="pane active" data-sec="appearance">
    <h3>Внешний вид</h3>
    ${row('Тема интерфейса', 'Color-scheme всей оболочки', sel('ui.theme', s.ui.theme, [['midnight', 'Midnight — чёрный/серебро'], ['graphite', 'Graphite — мягкий графит'], ['paper', 'Paper — светлая'], ['contrast', 'Noir HC — максимальный контраст']]))}
    ${row('Акцент', 'Подсветка фокуса и активных элементов', `<div class="chips">${(state.config?.accents || []).map((a) => `<button class="chip${s.ui.accent === a.id ? ' on' : ''}" data-accent="${a.id}" title="${a.label}"><i style="background:${a.value}"></i></button>`).join('')}</div>`)}
    ${row('Часы: секунды', 'Показывать секунды на стартовой', sw('ui.showClockSeconds', s.ui.showClockSeconds))}
    ${row('Часы: 24 часа', '', sw('ui.clock24', s.ui.clock24))}
    ${row('Язык дат', 'Формат дня недели и месяца', sel('ui.language', s.ui.language, [['ru', 'Русский'], ['en', 'English']]))}
    ${row('Плотность', 'Отступы панелей и вкладок', sel('ui.density', s.ui.density, [['comfortable', 'Comfortable'], ['compact', 'Compact']]))}
    ${row('Масштаб страниц', 'Zoom для всех вкладок', rng('browser.zoom', Math.round((s.browser.zoom || 1) * 100), 50, 200, 5, '%'))}
  </section>`;
}

function paneStart(s) {
  return `<section class="pane" data-sec="start">
    <h3>Стартовая страница</h3>
    ${row('Обои', '', `<div class="wall-grid">${(state.config?.wallpapers || [])
      .map(
        (w) => `<button class="wall${s.start.wallpaper === w.id ? ' on' : ''}" data-wall="${w.id}">
          ${w.file ? `<img src="/${w.file.replace(/\.jpg$/, '-thumb.jpg')}" alt="">` : `<span class="wall-css" data-css="${w.id}"></span>`}
          <i>${esc(w.label)}</i></button>`,
      )
      .join('')}<button class="wall wall-custom" data-wall="custom"><span>${icon('pencil')}</span><i>Свой URL</i></button></div>`)}
    ${row('Свой обои (URL или data-uri)', 'Вставляется как фон стартовой', `<input type="text" data-txt="start.customWallpaper" value="${esc(s.start.customWallpaper || '')}" placeholder="https://…">`)}
    ${row('Выравнивание блока поиска', 'Как на макете — справа, или по центру', sel('start.alignment', s.start.alignment, [['right', 'Справа'], ['center', 'По центру'], ['left', 'Слева']]))}
    ${row('Затемнение обоев', '', rng('start.dim', s.start.dim, 0, 70, 2, '%'))}
    ${row('Размытие обоев', '', rng('start.blur', s.start.blur, 0, 24, 1, 'px'))}
    ${row('Звёздное поле', 'Анимированные частицы поверх фона', sw('start.stars', s.start.stars))}
    ${row('Плотность звёзд', '', rng('start.starDensity', s.start.starDensity, 0.3, 2.4, 0.1, '×'))}
    ${row('Плитки категорий', 'Video / Messenger / Social / Code / Cloud', sw('start.showTiles', s.start.showTiles))}
    ${row('Стиль плиток', '', sel('start.tileStyle', s.start.tileStyle, [['circle', 'Круги как на макете'], ['card', 'Карточки']]))}
    ${row('Недавние сайты', '', sw('start.showRecent', s.start.showRecent))}
    ${row('Заметка на стартовой', '', sw('start.showNote', s.start.showNote))}
    ${row('Подпись в строке поиска', '', `<input type="text" data-txt="start.slogan" value="${esc(s.start.slogan)}">`)}
  </section>`;
}

function paneEngine(s) {
  return `<section class="pane" data-sec="engine">
    <h3>Движок просмотра</h3>
    <p class="pane-hint">ByAzen открывает сайты во встроенном viewport. Прокси-режим снимает X-Frame-Options/CSP и переписывает ссылки,
     режим «напрямую» отдаёт страницу как есть — там, где сайт разрешает фрейм, он работает на своих JS-мозгах.</p>
    ${row('Режим по умолчанию', '', sel('browser.engineMode', s.browser.engineMode, [['proxy', 'Прокси ByAzen (снимает блокировки фреймов)'], ['direct', 'Напрямую (iframe сайта)']]))}
    ${row('Изоляция фрейма', 'strict = непрозрачный origin, страницы не достанут до ваших данных', sel('browser.isolation', s.browser.isolation, [['compat', 'compat (совместимость)'], ['strict', 'strict (безопасность)']]))}
    ${row('Поисковик', '', sel('browser.searchEngine', s.browser.searchEngine, (state.config?.searchEngines || []).map((e) => [e.id, e.label])))}
    ${row('Подсказки поиска', 'Автодополнение от DuckDuckGo', sw('browser.searchSuggestions', s.browser.searchSuggestions))}
    ${row('HTTPS в приоритете', 'http:// → https:// автоматически', sw('browser.httpsFirst', s.browser.httpsFirst))}
    ${row('Вырезать utm/fbclid и прочее', '', sw('browser.stripTracking', s.browser.stripTracking))}
    ${row('Do-Not-Track', 'Заголовок DNT для upstream', sw('browser.doNotTrack', s.browser.doNotTrack))}
    ${row('Cookies сайтов', 'Хранятся в памяти сервера, не в вашем браузере', sw('browser.blockThirdPartyCookies', s.browser.blockThirdPartyCookies === false ? false : true))}
    ${row('User-Agent', 'Какой браузер притворяется ByAzen', sel('browser.userAgent', s.browser.userAgent, [['auto', 'Chrome 126 (desktop)'], ['mobile', 'Safari iPhone'], ['native', 'ByAzen/1.0']]))}
    ${row('Показывать картинки', 'Отключите для экономии трафика', sw('browser.images', s.browser.images))}
    ${row('Домашняя страница', '', `<input type="text" data-txt="browser.homePage" value="${esc(s.browser.homePage)}">`)}
  </section>`;
}

function panePrivacy(s) {
  return `<section class="pane" data-sec="privacy">
    <h3>Приватность и данные</h3>
    ${row('Сохранять историю', '', sw('privacy.history', s.privacy.history))}
    ${row('Запоминать вкладки', 'Восстановление сессии после перезагрузки', sw('privacy.persistTabs', s.privacy.persistTabs))}
    ${row('Чистить историю при выходе', '', sw('privacy.clearOnExit', s.privacy.clearOnExit))}
    ${row('Локальные адреса', 'Разрешить прокси ходить на localhost/внутренние IP (для разработчиков)', sw('browser.allowLocal', s.browser.allowLocal))}
    <div class="sstats">
      <div><b data-count="history">${state.history.length}</b><span>строк истории</span></div>
      <div><b data-count="bookmarks">${state.bookmarks.length}</b><span>закладок</span></div>
      <div><b data-count="downloads">${state.downloads.length}</b><span>загрузок</span></div>
      <div><b data-count="tabs">${state.tabs.length}</b><span>открытых вкладок</span></div>
    </div>
    <div class="sbtns">
      <button class="btn" data-clear="history">${icon('clock')}История</button>
      <button class="btn" data-clear="bookmarks">${icon('bookmark')}Закладки</button>
      <button class="btn" data-clear="downloads">${icon('download')}Загрузки</button>
      <button class="btn" data-clear="tabs">${icon('layers')}Вкладки</button>
      <button class="btn" data-clear="cookies">${icon('shield')}Cookies сайтов</button>
      <button class="btn btn-danger" data-clear="all">${icon('trash')}Стереть всё</button>
    </div>
  </section>`;
}

function paneData(s) {
  return `<section class="pane" data-sec="data">
    <h3>Резервные копии</h3>
    <p class="pane-hint">История, закладки, настройки и вкладки — это один JSON-файл на сервере (<code>data/store.json</code>). Здесь можно выгрузить его к себе.</p>
    <div class="sbtns">
      <button class="btn" data-io="export">${icon('download')}Экспорт всего</button>
      <button class="btn" data-io="import">${icon('layers')}Импорт</button>
      <button class="btn" data-io="defaults">${icon('reload')}Сбросить настройки</button>
    </div>
    <h3>Стартовые плитки</h3>
    <p class="pane-hint">Редактор плиток — в панели «Персонализация».</p>
    <div class="sbtns"><button class="btn" data-io="tiles">${icon('grid')}Открыть редактор плиток</button></div>
  </section>`;
}

function paneAbout() {
  return `<section class="pane" data-sec="about">
    <h3>ByAzen ${esc(state.config?.version || '1.0')}</h3>
    <div class="about-grid">
      <div class="about-logo">${icon('home')}</div>
      <p>Монохромный браузер с тёмной стартовой страницей. Вкладки, умная строка, прокси-движок, закладки,
      история, загрузки, режим чтения, персонализация обоев и плиток.</p>
      <ul class="about-list">
        <li><b>Ядро</b><span>Node.js ${'>='}18.17, ноль зависимостей. Прокси + статика + JSON API в одном файле.</span></li>
        <li><b>Интерфейс</b><span>Vanilla JS (ES-модули), Canvas, CSS custom properties. Без фреймворков и сборки.</span></li>
        <li><b>Безопасность</b><span>SSRF-guard (никаких localhost/169.254/приватных IP), изоляция фреймов, cookies вне браузера.</span></li>
        <li><b>Ограничение</b><span>Прокси переписывает HTML/CSS и ссылки; тяжёлые SPA с сложным JS могут работать частично.</span></li>
      </ul>
      <div class="sbtns"><button class="btn" data-io="health">${icon('wifi')}Статус сервера</button><button class="btn" data-io="help">${icon('alert')}Горячие клавиши</button></div>
    </div>
  </section>`;
}

function bindSettings(body) {
  body.querySelectorAll('[data-sw]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const key = btn.dataset.sw;
      const next = !get(key, false);
      setSetting(key, next);
      btn.classList.toggle('on', next);
      btn.setAttribute('aria-checked', String(next));
      if (key.startsWith('browser.')) afterEngineChange(key, next);
      if (key.startsWith('start.')) paintWallpaper();
      if (key === 'privacy.persistTabs' && !next) toast('Сессия вкладок больше не сохраняется');
    }),
  );

  body.querySelectorAll('[data-sel]').forEach((input) =>
    input.addEventListener('change', () => {
      let value = input.value;
      if (input.dataset.sel === 'browser.zoom') value = Number(value);
      setSetting(input.dataset.sel, value);
      if (input.dataset.sel === 'ui.theme') applyTheme(value);
      if (input.dataset.sel === 'browser.engineMode' || input.dataset.sel === 'browser.isolation') afterEngineChange(input.dataset.sel, value);
      if (input.dataset.sel === 'ui.density') document.documentElement.dataset.density = value;
      if (input.dataset.sel === 'browser.zoom') engine.setZoom(Number(value) / 100);
    }),
  );

  body.querySelectorAll('[data-rng]').forEach((input) => {
    const out = body.querySelector(`[data-out="${input.dataset.rng}"]`);
    input.addEventListener('input', () => {
      let value = Number(input.value);
      if (out) out.textContent = input.value + (input.dataset.rng === 'browser.zoom' ? '%' : input.dataset.rng === 'start.blur' ? 'px' : input.dataset.rng === 'start.starDensity' ? '×' : '%');
      if (input.dataset.rng === 'browser.zoom') {
        setSetting('browser.zoom', value / 100, { persist: false });
        return engine.setZoom(value / 100);
      }
      setSetting(input.dataset.rng, value, { persist: false });
      if (input.dataset.rng.startsWith('start.')) paintWallpaper();
    });
    input.addEventListener('change', () => {
      const key = input.dataset.rng;
      const value = key === 'browser.zoom' ? Number(input.value) / 100 : Number(input.value);
      setSetting(key, value);
    });
  });

  body.querySelectorAll('[data-txt]').forEach((input) =>
    input.addEventListener('change', () => {
      setSetting(input.dataset.txt, input.value.trim());
      paintWallpaper();
      if (input.dataset.txt === 'start.slogan') $('#startInput')?.setAttribute('placeholder', input.value.trim() || 'Search or enter address');
    }),
  );

  body.querySelectorAll('[data-accent]').forEach((chip) =>
    chip.addEventListener('click', () => {
      body.querySelectorAll('[data-accent]').forEach((c) => c.classList.toggle('on', c === chip));
      setSetting('ui.accent', chip.dataset.accent);
      applyTheme(get('ui.theme', 'midnight'));
    }),
  );

  body.querySelectorAll('[data-wall]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = btn.dataset.wall;
      if (id === 'custom') {
        const url = prompt('URL картинки для обоев:');
        if (url) setSetting('start.customWallpaper', url);
        return paintWallpaper();
      }
      setSetting('start.customWallpaper', '');
      setSetting('start.wallpaper', id);
      body.querySelectorAll('[data-wall]').forEach((c) => c.classList.toggle('on', c === btn));
      paintWallpaper();
    }),
  );

  body.querySelectorAll('[data-clear]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const what = btn.dataset.clear;
      if (what === 'all' && !(await confirmDialog({ message: 'Стереть историю, закладки, загрузки и вкладки? Настройки останутся.', confirmLabel: 'Стереть всё' }))) return;
      if (what === 'cookies') {
        await api.clearCookies().catch(() => {});
        return toast('Cookies сайтов очищены', { kind: 'ok' });
      }
      await api.wipe(what).catch(() => {});
      if (what === 'history') state.history = [];
      if (what === 'bookmarks') state.bookmarks = [];
      if (what === 'downloads') state.downloads = [];
      if (what === 'tabs') {
        state.tabs = [];
        const { newTabObject } = await import('./state.js');
        state.tabs.push(newTabObject());
        state.activeTabId = state.tabs[0].id;
      }
      emit(what === 'tabs' ? 'tabs' : what);
      emit('all');
      const counter = body.querySelector(`[data-count="${what}"]`);
      if (counter) counter.textContent = '0';
      toast(`Очищено: ${what}`, { kind: 'ok' });
    }),
  );

  body.querySelectorAll('[data-io]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const kind = btn.dataset.io;
      if (kind === 'export') {
        const data = await api.state().catch(() => state);
        const blob = new Blob([JSON.stringify({ app: 'ByAzen', version: 1, exportedAt: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'byazen-backup.json';
        a.click();
        toast('Резервная копия сохранена', { kind: 'ok' });
      } else if (kind === 'import') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            const parsed = JSON.parse(await file.text());
            const d = parsed.data || parsed;
            for (const [group, values] of Object.entries(d.settings || {})) {
              for (const [k, v] of Object.entries(values)) setSetting(`${group}.${k}`, v);
            }
            applyTheme(d.settings?.ui?.theme || 'midnight');
            if (Array.isArray(d.bookmarks)) {
              state.bookmarks = d.bookmarks;
              emit('bookmarks');
            }
            if (Array.isArray(d.tiles)) state.tiles = d.tiles;
            if (Array.isArray(d.history)) state.history = d.history;
            emit('all');
            toast('Данные восстановлены из копии', { kind: 'ok' });
          } catch (err) {
            toast(`Импорт не удался: ${err.message}`, { kind: 'error' });
          }
        };
        input.click();
      } else if (kind === 'defaults') {
        if (!(await confirmDialog({ message: 'Вернуть настройки по умолчанию?', confirmLabel: 'Сбросить' }))) return;
        const fresh = state.config?.defaultSettings;
        for (const [group, values] of Object.entries(fresh)) for (const [k, v] of Object.entries(values)) setSetting(`${group}.${k}`, v);
        applyTheme(fresh.ui.theme);
        paintWallpaper();
        emit('all');
        toast('Настройки сброшены', { kind: 'ok' });
      } else if (kind === 'tiles') openCustomize();
      else if (kind === 'health') {
        const h = await api.health().catch((e) => ({ ok: false, message: e.message }));
        toast(`Сервер: ${h.ok ? 'online' : 'offline'} · история ${h.history ?? state.history.length} · cookies ${h.cookies ?? '—'}`, { timeout: 6000 });
      } else if (kind === 'help') openHelp();
    }),
  );
}

function afterEngineChange(key, value) {
  if (key === 'browser.isolation') engine.refreshSandbox();
  if (key === 'browser.engineMode') {
    const tab = activeTab();
    if (tab && !isInternal(tab.url)) engine.setTabMode(tab, value);
  }
  if (key === 'browser.images') toast('Перезагрузите страницу, чтобы применилось', { action: { label: 'Перезагрузить', onClick: () => engine.reload() } });
}

export function applyTheme(theme) {
  const accent = (state.config?.accents || []).find((a) => a.id === get('ui.accent', 'silver'))?.value || '#e6e8ec';
  document.documentElement.dataset.theme = theme || get('ui.theme', 'midnight');
  document.documentElement.style.setProperty('--accent', accent);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'paper' ? '#f4f5f7' : '#05070a');
}

/* ----------------------------- персонализация ----------------------------- */

export function openCustomize() {
  const s = state.settings;
  const body = document.createElement('div');
  body.className = 'customize';
  body.innerHTML = `
    <h3>Обои</h3>
    <div class="cz-walls">${(state.config?.wallpapers || [])
      .map(
        (w) => `<button class="cz-wall${s.start.wallpaper === w.id ? ' on' : ''}" data-wall="${w.id}">
          ${w.file ? `<img src="/${w.file.replace(/\.jpg$/, '-thumb.jpg')}" alt="">` : `<span class="wall-css" data-css="${w.id}"></span>`}<i>${esc(w.label)}</i></button>`,
      )
      .join('')}</div>
    <input class="cz-custom" type="text" placeholder="Свой URL обоев…" value="${esc(s.start.customWallpaper || '')}">
    <h3>Компоновка</h3>
    <div class="cz-seg">${[['left', 'Слева'], ['center', 'Центр'], ['right', 'Справа']]
      .map(([v, l]) => `<button class="seg${s.start.alignment === v ? ' on' : ''}" data-align="${v}">${l}</button>`)
      .join('')}</div>
    <div class="cz-sliders">
      ${row('Затемнение', '', rng('start.dim', s.start.dim, 0, 70, 2, '%'))}
      ${row('Размытие', '', rng('start.blur', s.start.blur, 0, 24, 1, 'px'))}
      ${row('Звёзды', '', sw('start.stars', s.start.stars))}
    </div>
    <h3>Плитки категорий</h3>
    <div class="cz-tiles" id="czTiles"></div>
    <button class="btn" data-add-tile>${icon('plus')}<span>Добавить плитку</span></button>
    <div class="cz-presets">
      <button class="btn btn-ghost" data-preset="default">Как на макете</button>
      <button class="btn btn-ghost" data-preset="work">Работа</button>
      <button class="btn btn-ghost" data-preset="media">Медиа</button>
      <button class="btn btn-ghost" data-preset="clean">Только поиск</button>
    </div>
    <h3>Быстрая тема</h3>
    <div class="cz-seg">${(state.config?.themes || []).map((t) => `<button class="seg${s.ui.theme === t.id ? ' on' : ''}" data-theme="${t.id}" title="${esc(t.hint)}">${esc(t.label)}</button>`).join('')}</div>`;

  modal({ title: 'Персонализация', subtitle: 'Стартовая страница под вас', content: body, size: 'lg' });
  bindSettings(body);
  renderTileEditor();

  body.querySelectorAll('[data-align]').forEach((b) =>
    b.addEventListener('click', () => {
      body.querySelectorAll('[data-align]').forEach((x) => x.classList.toggle('on', x === b));
      setSetting('start.alignment', b.dataset.align);
      paintWallpaper();
    }),
  );
  body.querySelectorAll('[data-theme]').forEach((b) =>
    b.addEventListener('click', () => {
      body.querySelectorAll('[data-theme]').forEach((x) => x.classList.toggle('on', x === b));
      setSetting('ui.theme', b.dataset.theme);
      applyTheme(b.dataset.theme);
    }),
  );
  body.querySelector('.cz-custom')?.addEventListener('change', (e) => {
    setSetting('start.customWallpaper', e.target.value.trim());
    paintWallpaper();
  });
  body.querySelector('[data-add-tile]')?.addEventListener('click', () => {
    state.tiles.push({ id: `t_${Date.now().toString(36)}`, label: 'Новое', icon: 'globe', url: 'https://example.com' });
    emit('tiles');
    api.saveTiles(state.tiles).catch(() => {});
    renderTileEditor();
  });
  body.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', async () => {
      const tiles = await presetTiles(b.dataset.preset);
      state.tiles = tiles;
      setSetting('start.showTiles', tiles.length > 0);
      emit('tiles');
      api.saveTiles(state.tiles).catch(() => {});
      renderTileEditor();
      toast('Плитки обновлены', { kind: 'ok' });
    }),
  );
}

async function presetTiles(kind) {
  const all = state.config?.defaultTiles || [];
  if (kind === 'default') return structuredClone(all);
  if (kind === 'clean') return [];
  if (kind === 'work')
    return [
      { id: 'mail', label: 'Mail', icon: 'chat', url: 'https://mail.yandex.ru' },
      { id: 'drive', label: 'Drive', icon: 'cloud', url: 'https://drive.google.com' },
      { id: 'code', label: 'Code', icon: 'code', url: 'https://github.com' },
      { id: 'docs', label: 'Docs', icon: 'reader', url: 'https://developer.mozilla.org' },
      { id: 'news', label: 'News', icon: 'globe', url: 'https://news.ycombinator.com' },
    ];
  return [
    { id: 'video', label: 'Video', icon: 'video', url: 'https://www.youtube.com' },
    { id: 'music', label: 'Music', icon: 'chat', url: 'https://soundcloud.com' },
    { id: 'cloud', label: 'Archive', icon: 'cloud', url: 'https://archive.org' },
    { id: 'images', label: 'Images', icon: 'image', url: 'https://openverse.org' },
    { id: 'maps', label: 'Maps', icon: 'globe', url: 'https://www.openstreetmap.org' },
  ];
}

function renderTileEditor() {
  const host = $('#czTiles');
  if (!host) return;
  const iconNames = ['video', 'chat', 'globe', 'code', 'cloud', 'search', 'reader', 'image', 'star', 'bolt', 'grid', 'pin'];
  host.innerHTML = state.tiles
    .map(
      (t, i) => `<div class="cz-tile" data-i="${i}">
        <span class="cz-orb">${icon(t.icon || 'globe')}</span>
        <input class="cz-label" type="text" value="${esc(t.label)}" placeholder="Название">
        <input class="cz-url" type="text" value="${esc(t.url)}" placeholder="https://…">
        <select class="cz-icon">${iconNames.map((n) => `<option${n === t.icon ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <button class="cz-del" title="Удалить">${icon('trash')}</button>
      </div>`,
    )
    .join('');
  host.querySelectorAll('.cz-tile').forEach((rowEl) => {
    const i = Number(rowEl.dataset.i);
    const commit = debounce(() => {
      emit('tiles');
      api.saveTiles(state.tiles).catch(() => {});
    }, 400);
    rowEl.querySelector('.cz-label').addEventListener('input', (e) => {
      state.tiles[i].label = e.target.value;
      commit();
    });
    rowEl.querySelector('.cz-url').addEventListener('input', (e) => {
      state.tiles[i].url = e.target.value;
      commit();
    });
    rowEl.querySelector('.cz-icon').addEventListener('change', (e) => {
      state.tiles[i].icon = e.target.value;
      rowEl.querySelector('.cz-orb').innerHTML = icon(e.target.value);
      commit();
    });
    rowEl.querySelector('.cz-del').addEventListener('click', () => {
      state.tiles.splice(i, 1);
      emit('tiles');
      api.saveTiles(state.tiles).catch(() => {});
      renderTileEditor();
    });
  });
}

/* ----------------------------- справка / выход ----------------------------- */

const SHORTCUTS = [
  ['Ctrl T', 'Новая вкладка'],
  ['Ctrl W', 'Закрыть вкладку'],
  ['Ctrl L / Alt D', 'Фокус в умную строку'],
  ['Ctrl Tab / Ctrl Shift Tab', 'Следующая / предыдущая вкладка'],
  ['Ctrl 1…9', 'Перейти к вкладке №'],
  ['Ctrl R / F5', 'Обновить · Shift+Ctrl+R — жёстко'],
  ['Alt ←/→', 'Назад / вперёд'],
  ['Esc', 'Остановить загрузку / закрыть панель'],
  ['Ctrl D', 'В закладки'],
  ['Ctrl H / Ctrl B / Ctrl J', 'История / Закладки / Показать-скрыть панели'],
  ['Ctrl ,', 'Настройки'],
  ['Ctrl +/-', 'Масштаб страницы'],
  ['Ctrl F', 'Режим чтения'],
  ['Home', 'Домашняя страница'],
];

export function openHelp() {
  const html = `<div class="help">
    <p class="pane-hint">ByAzen ${esc(state.config?.version || '')} — оболочка браузера на Node.js. Как это работает и чего ждать от движка.</p>
    <h3>Горячие клавиши</h3>
    <table class="keys"><tbody>${SHORTCUTS.map(([k, v]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
    <h3>Режимы движка</h3>
    <ul class="bul">
      <li><b>Прокси</b> — страница проходит через сервер: снимаются X-Frame-Options/CSP, ссылки и картинки переписываются на /proxy/…, cookies живут в памяти сервера. Лучше всего работают статические сайты, документация, вики, форумы, поисковики.</li>
      <li><b>Напрямую</b> — iframe грузит сайт сам. Если сайт не запрещает встраивание, это самый «настоящий» режим: работают его JS и сессии в вашем же браузере.</li>
      <li>Тяжёлые SPA (видеохостинги, веб-мессенджеры) через прокси могут работать частично — для них есть кнопка «Открыть напрямую» и подсказка в шторке.</li>
    </ul>
    <h3>Что где хранится</h3>
    <ul class="bul">
      <li>История, закладки, вкладки, загрузки, настройки — <code>data/store.json</code> на сервере + зеркало в localStorage.</li>
      <li>Cookie просматриваемых сайтов — только в памяти Node-процесса, очищаются по <i>Настройки → Данные → Cookies</i> или рестартом.</li>
    </ul>
  </div>`;
  modal({ title: 'Справка ByAzen', content: html, size: 'lg' });
}

export function exitApp() {
  const app = $('#app');
  app.classList.add('exiting');
  setTimeout(() => {
    document.body.innerHTML = `<div class="exit-card">
      <div class="exit-mark">${icon('home')}</div>
      <h1>ByAzen закрыт</h1>
      <p>Сессия сохранена: ${state.tabs.length} вкладок, ${state.history.length} записей истории.</p>
      <button onclick="location.reload()">Снова запустить</button>
    </div>`;
  }, 260);
}

export function toggleChrome() {
  document.documentElement.classList.toggle('chrome-hidden');
}

function cycleTheme() {
  const themes = state.config?.themes || [{ id: 'midnight' }, { id: 'paper' }];
  const idx = themes.findIndex((t) => t.id === get('ui.theme'));
  const next = themes[(idx + 1) % themes.length].id;
  setSetting('ui.theme', next);
  applyTheme(next);
  toast(`Тема: ${next}`, { timeout: 1400 });
}

export { DRAWERS };
