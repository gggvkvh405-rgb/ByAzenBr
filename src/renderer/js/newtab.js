/* ByAzen — the new tab page: wallpaper, clock, search, shortcuts, stars. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, clockTimeString, dateString, debounce } = BZ.util;
  const icon = (...args) => BZ.icon(...args);

  const WALLPAPER_PRESETS = {
    default: 'url("../../assets/wallpaper.jpg") center/cover no-repeat',
    ink: 'linear-gradient(138deg, #34343c 0%, #16161b 42%, #08080a 100%)',
    midnight: 'radial-gradient(125% 95% at 76% 8%, #45454f 0%, #1a1a21 42%, #06060a 100%)',
    obsidian: 'radial-gradient(120% 80% at 50% 0%, #16161a 0%, #08080a 55%, #040405 100%)',
  };

  let nodes = {};
  let stars = [];
  let starCtx = null;
  let starFrame = null;
  let lastTick = 0;

  const byId = (id) => document.getElementById(id);

  function applyAppearance() {
    const settings = BZ.store.settings();
    const bg = nodes.bg;

    if (settings.wallpaper === 'custom' && settings.wallpaperImage) {
      bg.style.background = `url("${settings.wallpaperImage}") center/cover no-repeat`;
    } else {
      bg.style.background = WALLPAPER_PRESETS[settings.wallpaper] || WALLPAPER_PRESETS.default;
    }

    document.documentElement.style.setProperty('--nt-dim', String((Number(settings.wallpaperDim) || 0) / 100));
    document.body.classList.toggle('hide-clock', !settings.showClock);
    document.body.classList.toggle('hide-shortcuts', !settings.showShortcuts);
    document.body.classList.toggle('no-animations', !settings.animations);

    if (nodes.canvas) {
      nodes.canvas.style.opacity = settings.stars ? '1' : '0';
      if (settings.stars) setupStars();
    }
  }

  function renderShortcuts() {
    const settings = BZ.store.settings();
    const host = nodes.shortcuts;
    if (!host) return;
    host.hidden = !settings.showShortcuts;
    host.innerHTML = BZ.store.state.shortcuts
      .map(
        (shortcut) => `
        <button class="shortcut" data-url="${escapeHtml(shortcut.url)}" data-id="${shortcut.id}" title="${escapeHtml(shortcut.name + ' — ' + shortcut.url)}">
          <span class="shortcut-circle">${icon(shortcut.icon || 'globe')}</span>
          <span class="shortcut-name">${escapeHtml(shortcut.name)}</span>
        </button>`,
      )
      .join('');
  }

  function tick(force) {
    if (!nodes.time) return;
    const now = new Date();
    if (!force && now - lastTick < 900) return;
    lastTick = now.getTime();
    const use24h = BZ.store.settings().clock24h;
    nodes.time.textContent = clockTimeString(now, use24h);
    nodes.date.textContent = dateString(now);
  }

  /* --------------------------------------------------------------- stars */

  function setupStars() {
    const canvas = nodes.canvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (!width || !height) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    starCtx = canvas.getContext('2d');
    if (!starCtx) return;
    starCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.min(220, Math.round((width * height) / 9000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.15 + 0.25,
      base: Math.random() * 0.5 + 0.25,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.9 + 0.25,
      drift: (Math.random() - 0.5) * 0.6,
    }));

    if (!starFrame) starFrame = requestAnimationFrame(drawStars);
  }

  function drawStars(time) {
    starFrame = requestAnimationFrame(drawStars);
    if (!starCtx || !stars.length) return;
    const active = document.body.classList.contains('is-newtab');
    const enabled = BZ.store.settings().stars && BZ.store.settings().animations;
    if (!active || !enabled || document.hidden) {
      if (!enabled) starCtx.clearRect(0, 0, starCtx.canvas.width, starCtx.canvas.height);
      return;
    }
    const width = starCtx.canvas.width;
    const height = starCtx.canvas.height;
    starCtx.clearRect(0, 0, width, height);
    const seconds = time / 1000;
    for (const star of stars) {
      const twinkle = star.base + Math.sin(seconds * star.speed + star.phase) * 0.32;
      starCtx.beginPath();
      starCtx.arc(star.x, star.y, Math.max(0.15, star.r), 0, Math.PI * 2);
      starCtx.fillStyle = `rgba(255,255,255,${Math.max(0, Math.min(1, twinkle))})`;
      starCtx.fill();
      star.x += star.drift * 0.06;
      if (star.x < -4) star.x = starCtx.canvas.clientWidth + 4;
      if (star.x > starCtx.canvas.clientWidth + 4) star.x = -4;
    }
  }

  /* ---------------------------------------------------------------- init */

  function init() {
    nodes = {
      bg: byId('ntBg'),
      canvas: byId('ntStars'),
      time: byId('clockTime'),
      date: byId('clockDate'),
      shortcuts: byId('shortcuts'),
      searchIcon: byId('ntSearchIcon'),
      go: byId('ntGo'),
      menuButton: byId('ntMenu'),
      customize: byId('btnCustomize'),
      settings: byId('btnSettings'),
      brand: byId('ntBrand'),
      search: byId('ntForm'),
      input: byId('ntInput'),
    };

    BZ.refreshMarks(document.getElementById('newtab'));
    nodes.searchIcon.innerHTML = icon('search');
    nodes.go.innerHTML = icon('go');
    nodes.menuButton.innerHTML = icon('menu');
    nodes.customize.innerHTML = `${icon('pencil')}<span>Customize</span>`;
    nodes.settings.innerHTML = `${icon('gear')}<span>Settings</span>`;

    nodes.customize.addEventListener('click', () => BZ.customize.open());
    nodes.settings.addEventListener('click', () => BZ.nav.open('byazen://settings'));
    nodes.menuButton.addEventListener('click', (event) => {
      event.stopPropagation();
      if (BZ.app && BZ.app.toggleMenu) BZ.app.toggleMenu(nodes.menuButton);
    });
    nodes.brand.addEventListener('click', (event) => {
      event.preventDefault();
      BZ.nav.open('byazen://newtab');
    });

    nodes.shortcuts.addEventListener('click', (event) => {
      const button = event.target.closest('[data-url]');
      if (!button) return;
      if (event.metaKey || event.ctrlKey) BZ.nav.open(button.dataset.url, { newTab: true });
      else BZ.nav.open(button.dataset.url);
    });

    nodes.shortcuts.addEventListener(
      'auxclick',
      (event) => {
        if (event.button !== 1) return;
        const button = event.target.closest('[data-url]');
        if (!button) return;
        event.preventDefault();
        BZ.nav.open(button.dataset.url, { newTab: true });
      },
      true,
    );

    nodes.shortcuts.addEventListener('contextmenu', (event) => {
      const button = event.target.closest('[data-url]');
      if (!button) return;
      event.preventDefault();
      BZ.customize.open({ focus: 'shortcuts' });
      BZ.util.toast('Edit shortcuts in Customize', { icon: 'pencil' });
    });

    applyAppearance();
    renderShortcuts();
    tick(true);
    setInterval(() => tick(false), 1000);

    window.addEventListener('resize', debounce(() => setupStars(), 220));

    BZ.store.subscribe((kind) => {
      if (kind === 'settings' || kind === 'external') applyAppearance();
      if (kind === 'shortcuts' || kind === 'external') renderShortcuts();
    });

    BZ.tabs.onChange(() => {
      const tab = BZ.nav.active();
      if (tab && tab.page === 'newtab') {
        tick(true);
        setupStars();
      }
    });

    window.addEventListener('load', () => setupStars());
  }

  BZ.newtab = {
    init,
    refresh() {
      applyAppearance();
      renderShortcuts();
      tick(true);
      setupStars();
    },
  };
})();
