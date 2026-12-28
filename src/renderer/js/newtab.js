/* ByAzen — the new tab page: sky, animated character, snow, clock, search. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, clockTimeString, dateString, debounce, hostOf } = BZ.util;
  const icon = (...args) => BZ.icon(...args);
  const t = (key, vars) => BZ.t(key, vars);

  /* Wallpaper presets. `girl` decides where the hero panel lands: with an
   * illustrated character the panel sits on the right, on gradient themes it
   * glides to the middle. `animated` marks the presets that can host the
   * blinking cut-out layer. */
  const WALLPAPERS = {
    default: {
      name: 'Starlight',
      girl: true,
      animated: true,
      background:
        'radial-gradient(125% 95% at 74% 6%, #2c2c38 0%, #17171f 40%, #0b0b10 70%, #050507 100%)',
    },
    portrait: {
      name: 'Portrait',
      girl: true,
      animated: false,
      background: 'url("../../assets/wallpaper.jpg") center/cover no-repeat',
    },
    ink: {
      name: 'Ink',
      girl: false,
      animated: false,
      background: 'linear-gradient(138deg, #34343c 0%, #16161b 42%, #08080a 100%)',
    },
    midnight: {
      name: 'Midnight',
      girl: false,
      animated: false,
      background: 'radial-gradient(125% 95% at 76% 8%, #45454f 0%, #1a1a21 42%, #06060a 100%)',
    },
    obsidian: {
      name: 'Obsidian',
      girl: false,
      animated: false,
      background: 'radial-gradient(120% 80% at 50% 0%, #16161a 0%, #08080a 55%, #040405 100%)',
    },
  };

  const SNOW_DENSITY = { 0: 0, 1: 120, 2: 200, 3: 280 };

  let nodes = {};
  let stars = [];
  let flakes = [];
  let ctxStars = null;
  let ctxSnow = null;
  let frame = null;
  let lastTick = 0;
  let lastTime = 0;
  let blinkTimer = null;
  let pointerX = 0;
  let pointerY = 0;
  let parallaxFrame = null;
  let snowSprite = null;
  let currentPreset = WALLPAPERS.default;

  /* Default shortcut names follow the interface language until the user
   * renames a shortcut — then their own text always wins. */
  const SHORTCUT_KEYS = {
    'youtube.com': 'shortcut.video',
    'web.telegram.org': 'shortcut.messenger',
    'instagram.com': 'shortcut.social',
    'github.com': 'shortcut.code',
    'drive.google.com': 'shortcut.cloud',
  };
  const SHORTCUT_EN = {
    'shortcut.video': 'Video',
    'shortcut.messenger': 'Messenger',
    'shortcut.social': 'Social',
    'shortcut.code': 'Code',
    'shortcut.cloud': 'Cloud',
  };

  function shortcutLabel(shortcut) {
    const key = SHORTCUT_KEYS[hostOf(shortcut.url)];
    if (!key) return shortcut.name;
    const translated = t(key);
    const original = SHORTCUT_EN[key];
    if (!shortcut.name || shortcut.name === original || shortcut.name === translated) return translated;
    return shortcut.name;
  }

  const byId = (id) => document.getElementById(id);
  const animationsOn = () => Boolean(BZ.store.settings().animations);

  /* --------------------------------------------------------------- look */

  function applyAppearance() {
    const settings = BZ.store.settings();
    const wallpaperId =
      settings.wallpaper === 'custom' && settings.wallpaperImage ? 'custom' : settings.wallpaper;
    const preset =
      wallpaperId === 'custom'
        ? { name: 'Custom', girl: false, animated: false, background: `url("${settings.wallpaperImage}") center/cover no-repeat` }
        : WALLPAPERS[wallpaperId] || WALLPAPERS.default;
    currentPreset = preset;

    if (nodes.bg) nodes.bg.style.background = preset.background;

    const body = document.body;
    const girlLayer = Boolean(preset.animated) && Boolean(settings.girl);
    body.classList.toggle('wall-has-girl', Boolean(preset.girl));
    body.classList.toggle('wall-no-girl', !preset.girl);
    body.classList.toggle('girl-on', girlLayer);
    body.classList.toggle('starlight', Boolean(preset.animated));
    body.classList.toggle('hide-clock', !settings.showClock);
    body.classList.toggle('hide-shortcuts', !settings.showShortcuts);
    body.classList.toggle('no-animations', !settings.animations);
    body.classList.toggle('snow-on', Boolean(settings.snow) && Boolean(settings.snowIntensity));
    body.classList.toggle('snow-off', !settings.snow || !settings.snowIntensity);

    document.documentElement.style.setProperty('--nt-dim', String((Number(settings.wallpaperDim) || 0) / 100));

    if (nodes.stars) nodes.stars.style.opacity = settings.stars ? '1' : '0';
    if (nodes.snow) nodes.snow.style.opacity = settings.snow ? '1' : '0';

    if (girlLayer) startBlinking();
    else stopBlinking();
    if (girlLayer && animationsOn()) startParallax();
    else stopParallax();

    setupSky(true);
  }

  /* ----------------------------------------------------------- shortcuts */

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
          <span class="shortcut-name">${escapeHtml(shortcutLabel(shortcut))}</span>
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

  /* ---------------------------------------------------------- character */

  function startBlinking() {
    if (blinkTimer) return;
    const blink = () => {
      if (!nodes.girl || document.hidden || !animationsOn()) {
        blinkTimer = setTimeout(blink, 2600);
        return;
      }
      nodes.girl.classList.add('is-blinking');
      setTimeout(() => {
        if (nodes.girl) nodes.girl.classList.remove('is-blinking');
      }, 130);
      // Every third blink is a soft double blink — looks more alive.
      const double = Math.random() < 0.32;
      if (double) {
        setTimeout(() => {
          if (!nodes.girl || !animationsOn()) return;
          nodes.girl.classList.add('is-blinking');
          setTimeout(() => nodes.girl && nodes.girl.classList.remove('is-blinking'), 110);
        }, 260);
      }
      blinkTimer = setTimeout(blink, 3200 + Math.random() * 4200 + (double ? 1600 : 0));
    };
    blinkTimer = setTimeout(blink, 1800 + Math.random() * 2000);
  }

  function stopBlinking() {
    if (blinkTimer) {
      clearTimeout(blinkTimer);
      blinkTimer = null;
    }
    if (nodes.girl) nodes.girl.classList.remove('is-blinking');
  }

  function startParallax() {
    if (nodes.girl && !nodes.girl.dataset.parallax) {
      nodes.girl.dataset.parallax = '1';
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    }
  }

  function stopParallax() {
    if (nodes.girl && nodes.girl.dataset.parallax) {
      delete nodes.girl.dataset.parallax;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      if (nodes.girlSway) nodes.girlSway.style.transform = '';
    }
  }

  function onPointerMove(event) {
    pointerX = event.clientX / Math.max(1, window.innerWidth) - 0.5;
    pointerY = event.clientY / Math.max(1, window.innerHeight) - 0.5;
    if (parallaxFrame) return;
    parallaxFrame = requestAnimationFrame(() => {
      parallaxFrame = null;
      if (!nodes.girlSway || !animationsOn()) return;
      nodes.girlSway.style.transform = `translate3d(${(-pointerX * 14).toFixed(2)}px, ${(-pointerY * 9).toFixed(2)}px, 0)`;
    });
  }

  function onPointerLeave() {
    pointerX = 0;
    pointerY = 0;
    if (nodes.girlSway) nodes.girlSway.style.transform = '';
  }

  /* ------------------------------------------------------ sky + snow */

  function setupSky(force) {
    const starsCanvas = nodes.stars;
    const snowCanvas = nodes.snow;
    if (!starsCanvas || !snowCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = starsCanvas.clientWidth || window.innerWidth;
    const height = starsCanvas.clientHeight || window.innerHeight;
    if (!width || !height) return;

    if (force || !stars.length) {
      for (const canvas of [starsCanvas, snowCanvas]) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctxStars = starsCanvas.getContext('2d');
      ctxSnow = snowCanvas.getContext('2d');
      if (!ctxStars || !ctxSnow) return;
      ctxStars.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxSnow.setTransform(dpr, 0, 0, dpr, 0, 0);

      const starCount = Math.min(240, Math.round((width * height) / 8200));
      stars = Array.from({ length: starCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.0 + 0.22,
        base: Math.random() * 0.5 + 0.22,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 0.9 + 0.25,
        drift: (Math.random() - 0.5) * 0.5,
      }));

      flakes = Array.from({ length: 320 }, () => makeFlake(width, height, true));
      buildSnowSprite();
      ctxSnow.clearRect(0, 0, width, height);
    }

    if (!frame) {
      lastTime = 0;
      frame = requestAnimationFrame(loop);
    }
  }

  /* A soft round sprite beats hundreds of hard-edged arcs. */
  function buildSnowSprite() {
    if (snowSprite) return snowSprite;
    const sprite = document.createElement('canvas');
    sprite.width = 32;
    sprite.height = 32;
    const context = sprite.getContext('2d');
    if (!context) return null;
    const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,0.98)');
    gradient.addColorStop(0.32, 'rgba(255,255,255,0.8)');
    gradient.addColorStop(0.62, 'rgba(255,255,255,0.24)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 32);
    snowSprite = sprite;
    return snowSprite;
  }

  function makeFlake(width, height, anywhere) {
    const depth = Math.random();
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10 - Math.random() * 40,
      r: 0.45 + depth ** 1.6 * 2.5,
      vy: 9 + depth * 30,
      vx: -5 + Math.random() * 10,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.3 + Math.random() * 0.8,
      alpha: 0.14 + depth * 0.46,
    };
  }

  function loop(time) {
    frame = requestAnimationFrame(loop);
    const dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0.016;
    lastTime = time;

    const settings = BZ.store.settings();
    const newtabVisible = document.body.classList.contains('is-newtab') && !document.hidden;
    const starsOn = settings.stars && settings.animations && newtabVisible;
    const snowOn = settings.snow && settings.animations && newtabVisible;

    if (ctxStars) {
      const width = ctxStars.canvas.clientWidth;
      const height = ctxStars.canvas.clientHeight;
      ctxStars.clearRect(0, 0, width, height);
      if (starsOn) {
        const seconds = time / 1000;
        for (const star of stars) {
          const twinkle = star.base + Math.sin(seconds * star.speed + star.phase) * 0.3;
          ctxStars.beginPath();
          ctxStars.arc(star.x, star.y, Math.max(0.15, star.r), 0, Math.PI * 2);
          ctxStars.fillStyle = `rgba(255,255,255,${Math.max(0, Math.min(1, twinkle))})`;
          ctxStars.fill();
          star.x += star.drift * 0.06;
          if (star.x < -4) star.x = width + 4;
          if (star.x > width + 4) star.x = -4;
        }
      }
    }

    if (ctxSnow) {
      const width = ctxSnow.canvas.clientWidth;
      const height = ctxSnow.canvas.clientHeight;
      const density = SNOW_DENSITY[Math.max(0, Math.min(3, Number(settings.snowIntensity) || 0))] || 0;
      if (!snowOn || !density) {
        ctxSnow.clearRect(0, 0, width, height);
      } else {
        ctxSnow.clearRect(0, 0, width, height);
        ctxSnow.globalAlpha = 1;
        for (let i = 0; i < flakes.length; i += 1) {
          const flake = flakes[i];
          if (i >= density) continue;
          flake.sway += flake.swaySpeed * dt;
          flake.y += flake.vy * dt;
          flake.x += (flake.vx + Math.sin(flake.sway) * 9) * dt;
          if (flake.y - flake.r > height + 12) {
            flakes[i] = makeFlake(width, height, false);
            continue;
          }
          if (flake.x < -20) flake.x = width + 20;
          if (flake.x > width + 20) flake.x = -20;
          const size = flake.r * 5.6;
          ctxSnow.globalAlpha = flake.alpha;
          if (snowSprite) {
            ctxSnow.drawImage(snowSprite, flake.x - size / 2, flake.y - size / 2, size, size);
          } else {
            ctxSnow.beginPath();
            ctxSnow.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
            ctxSnow.fillStyle = 'rgba(255,255,255,1)';
            ctxSnow.fill();
          }
        }
        ctxSnow.globalAlpha = 1;
      }
    }
  }

  /* ---------------------------------------------------------------- init */

  function init() {
    nodes = {
      bg: byId('ntBg'),
      stars: byId('ntStars'),
      snow: byId('ntSnow'),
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
      girl: byId('ntGirl'),
      girlSway: byId('ntGirlSway'),
    };

    BZ.refreshMarks(document.getElementById('newtab'));
    nodes.searchIcon.innerHTML = icon('search');
    nodes.go.innerHTML = icon('go');
    nodes.menuButton.innerHTML = icon('menu');

    const paintFooter = () => {
      nodes.customize.innerHTML = `${icon('pencil')}<span>${escapeHtml(t('newtab.customize'))}</span>`;
      nodes.settings.innerHTML = `${icon('gear')}<span>${escapeHtml(t('newtab.settings'))}</span>`;
    };
    paintFooter();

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
      BZ.util.toast(t('newtab.shortcutsHint'), { icon: 'pencil' });
    });

    applyAppearance();
    renderShortcuts();
    tick(true);
    setInterval(() => tick(false), 1000);

    window.addEventListener('resize', debounce(() => setupSky(false), 220));

    BZ.store.subscribe((kind) => {
      if (kind === 'settings' || kind === 'external') {
        applyAppearance();
        paintFooter();
        renderShortcuts();
      }
      if (kind === 'shortcuts' || kind === 'external') renderShortcuts();
    });

    BZ.tabs.onChange(() => {
      const tab = BZ.nav.active();
      if (tab && tab.page === 'newtab') {
        tick(true);
        setupSky(true);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) setupSky(true);
    });

    window.addEventListener('load', () => setupSky(true));
  }

  BZ.newtab = {
    init,
    presets: WALLPAPERS,
    refresh() {
      applyAppearance();
      renderShortcuts();
      tick(true);
      setupSky(true);
    },
  };
})();
