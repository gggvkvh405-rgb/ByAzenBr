/** Точка входа ByAzen: загрузка состояния, поверхности окна, горячие клавиши. */
import { state, bootstrap, subscribe, emit, activeTab, get, setSetting } from './state.js';
import * as engine from './engine.js';
import { initChrome, renderTabs, renderToolbar, toggleBookmark } from './chrome.js';
import { initStart, paintWallpaper } from './start.js';
import { initPanels, openDrawer, openHelp, openSettings, openPageInfo, exitApp, toggleChrome } from './panels.js';
import { $, $$, toast, icon, esc } from './ui.js';
import { isInternal, prettyUrl } from './url.js';

const app = $('#app');

boot();

async function boot() {
  try {
    await bootstrap();
  } catch (err) {
    console.error('[byazen] bootstrap failed', err);
    document.body.insertAdjacentHTML(
      'beforeend',
      `<div class="boot-error"><b>ByAzen не смог загрузить состояние</b><p>${esc(err.message)}</p><button onclick="location.reload()">Повторить</button></div>`,
    );
    return;
  }

  document.documentElement.dataset.density = state.settings.ui?.density || 'comfortable';
  applyTheme();
  initChrome();
  initStart();
  initPanels();
  initWindowControls();
  initShortcuts();
  initChromeReveal();

  subscribe((scope) => {
    applySurface();
    if (scope === 'settings') {
      applyTheme();
      engine.setZoom(Number(get('browser.zoom', 1)) || 1);
    }
  });

  const saved = state.tabs.find((t) => t.url && !isInternal(t.url));
  if (saved && state.tabs.length) {
    // восстановленную вкладку загружаем лениво, чтобы не бить по сети на старте
    setTimeout(() => engine.navigate(saved, saved.url, { pushStack: false }), 400);
  }
  applySurface();
  renderTabs();
  renderToolbar();
  engine.setZoom(Number(get('browser.zoom', 1)) || 1);
  $('#startInput')?.setAttribute('placeholder', get('start.slogan', 'Search or enter address'));

  // ярлыки из manifest: /?newtab=1, /?open=bookmarks
  const params = new URLSearchParams(window.location.search || '');
  if (params.get('newtab')) engine.addTab('byazen://newtab');
  const openPanel = params.get('open');
  if (openPanel) setTimeout(() => openDrawer(openPanel), 260);

  const count = state.tabs.length;
  setTimeout(() => {
    toast(`ByAzen готов · вкладок: ${count} · подсказка: Ctrl+L — адрес, Ctrl+T — вкладка`, { timeout: 5200 });
  }, 700);
}

/* ---------------------------- поверхности ---------------------------- */

function applySurface() {
  const tab = activeTab();
  const surface = !tab || isInternal(tab.url) ? 'start' : 'page';
  if (app.dataset.surface !== surface) app.dataset.surface = surface;
  engine.syncFrames(tab?.id);
  document.title = `${tab?.title || 'ByAzen'} · ByAzen`;
}

function applyTheme() {
  import('./panels.js').then((m) => m.applyTheme(get('ui.theme', 'midnight')));
}

/* ---------------------------- «оконные» кнопки ---------------------------- */

function initWindowControls() {
  const desk = window.byazenDesktop; // есть только в Electron-режиме (desktop/main.cjs)
  for (const node of $$('.win-min')) node.addEventListener('click', () => (desk ? desk.minimize() : minimize()));
  for (const node of $$('.win-max')) node.addEventListener('click', () => (desk ? desk.maximize() : maximize()));
  for (const node of $$('.win-close')) node.addEventListener('click', () => (desk ? desk.close() : exitApp()));
  if (desk) {
    desk.on('newtab', () => engine.addTab());
    desk.on('closetab', () => engine.closeTab());
    desk.on('back', () => engine.goBack());
    desk.on('forward', () => engine.goForward());
  }
}

function minimize() {
  app.classList.add('minimized');
  $('#miniPill')?.classList.add('show');
}

function maximize() {
  const host = $('#viewport') || app;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else host.requestFullscreen?.().catch(() => toast('Полный экран недоступен в этом контексте'));
}

function initChromeReveal() {
  const edge = $('#chromeEdge');
  edge?.addEventListener('mouseenter', () => app.classList.add('chrome-open'));
  $('#chrome')?.addEventListener('mouseleave', () => {
    if (app.dataset.surface === 'start') app.classList.remove('chrome-open');
  });
  $('#miniPill')?.addEventListener('click', () => {
    app.classList.remove('minimized');
    $('#miniPill')?.classList.remove('show');
  });
  document.addEventListener('click', (e) => {
    if (app.classList.contains('minimized') && !e.target.closest('#miniPill')) {
      app.classList.remove('minimized');
      $('#miniPill')?.classList.remove('show');
    }
  });
}

/* ---------------------------- горячие клавиши ---------------------------- */

function initShortcuts() {
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    const mod = e.ctrlKey || e.metaKey;

    if (mod && !e.shiftKey && e.key.toLowerCase() === 't') {
      e.preventDefault();
      engine.addTab();
      return;
    }
    if (mod && e.key.toLowerCase() === 'w') {
      e.preventDefault();
      engine.closeTab();
      return;
    }
    if ((mod && e.key.toLowerCase() === 'l') || (e.altKey && e.key.toLowerCase() === 'd')) {
      e.preventDefault();
      focusAddress();
      return;
    }
    if (mod && (e.key === 'Tab' || e.key === '`')) {
      e.preventDefault();
      cycleTabs(e.shiftKey ? -1 : 1);
      return;
    }
    if (mod && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      const idx = Number(e.key) - 1;
      const tab = state.tabs[Math.min(idx, state.tabs.length - 1)];
      if (tab) engine.activateTab(tab.id);
      return;
    }
    if (mod && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      engine.reload(activeTab(), { hard: e.shiftKey });
      return;
    }
    if (e.key === 'F5') {
      e.preventDefault();
      engine.reload(activeTab(), { hard: e.shiftKey });
      return;
    }
    if (mod && e.key === ',') {
      e.preventDefault();
      openSettings();
      return;
    }
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      toggleBookmark();
      return;
    }
    if (mod && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      openDrawer('history');
      return;
    }
    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      openDrawer('bookmarks');
      return;
    }
    if (mod && e.key.toLowerCase() === 'j') {
      e.preventDefault();
      toggleChrome();
      return;
    }
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      import('./reader.js').then((m) => m.open());
      return;
    }
    if (mod && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      return import('./chrome.js').then((m) => m.zoomBy(0.1));
    }
    if (mod && e.key === '-') {
      e.preventDefault();
      return import('./chrome.js').then((m) => m.zoomBy(-0.1));
    }
    if (mod && e.key === '0') {
      e.preventDefault();
      setSetting('browser.zoom', 1);
      engine.setZoom(1);
      return renderToolbar();
    }
    if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      return engine.goBack();
    }
    if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      return engine.goForward();
    }
    if (e.key === 'Escape') {
      if (!$('#reader')?.hidden) return import('./reader.js').then((m) => m.close());
      const tab = activeTab();
      if (tab?.loading) return engine.stopLoading(tab);
      $('#popover').hidden = true;
      return;
    }
    if (e.key === 'Home' && !typing) {
      e.preventDefault();
      return engine.openInput(get('browser.homePage', 'byazen://newtab'));
    }
    if (e.key === 'F1') {
      e.preventDefault();
      return openHelp();
    }
    // «набери букву — сразу поиск» на стартовой
    if (!typing && app.dataset.surface === 'start' && !mod && !e.altKey && e.key.length === 1) {
      const input = $('#startInput');
      if (input) {
        input.focus();
        input.value += e.key;
        input.dispatchEvent(new Event('input'));
      }
    }
  });
}

export function focusAddress() {
  const tab = activeTab();
  if (tab && isInternal(tab.url)) {
    $('#startInput')?.focus();
  } else {
    const input = $('#omninput');
    input.focus();
    input.select();
  }
}

function cycleTabs(dir) {
  if (state.tabs.length < 2) return;
  const idx = state.tabs.findIndex((t) => t.id === state.activeTabId);
  const next = (idx + dir + state.tabs.length) % state.tabs.length;
  engine.activateTab(state.tabs[next].id);
  showSwitcher(next);
}

let switcherTimer = null;
function showSwitcher(index) {
  const host = $('#switcher');
  host.hidden = false;
  host.innerHTML = state.tabs
    .map(
      (t, i) => `<div class="sw${i === index ? ' on' : ''}"><span class="sw-n">${i + 1}</span><span class="sw-t">${esc(t.title || 'ByAzen')}</span></div>`,
    )
    .join('');
  clearTimeout(switcherTimer);
  switcherTimer = setTimeout(() => {
    host.hidden = true;
  }, 900);
}

window.addEventListener('beforeunload', () => {
  import('./state.js').then((m) => {
    m.persistTabs(true);
    if (m.get('privacy.clearOnExit')) {
      navigator.sendBeacon?.('/api/wipe', new Blob([JSON.stringify({ what: 'history', cookies: true })], { type: 'application/json' }));
    }
  });
});
