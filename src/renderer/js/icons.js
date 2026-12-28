/* ByAzen — inline icon sprite (stroke icons, 24x24 grid). */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});

  const strokeIcons = {
    search:
      '<circle cx="10.8" cy="10.8" r="6.6"/><path d="M15.7 15.7 21 21"/>',
    go: '<path d="M20.6 12a8.6 8.6 0 1 1-2.6-6.1"/><path d="M20.9 4v4.6h-4.6"/>',
    back: '<path d="M14.5 5 7.5 12l7 7"/>',
    forward: '<path d="M9.5 5l7 7-7 7"/>',
    reload:
      '<path d="M20.6 12a8.6 8.6 0 1 1-2.6-6.1"/><path d="M20.9 4v4.6h-4.6"/>',
    stop: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    home: '<path d="M4 11.6 12 4.4l8 7.2"/><path d="M6.4 10.4V20h11.2v-9.6"/>',
    star: '<path d="m12 3.9 2.6 5.3 5.9.85-4.3 4.15 1.05 5.85L12 17.3l-5.25 2.75L7.8 14.2 3.5 10.05l5.9-.85z"/>',
    plus: '<path d="M12 4.6v14.8M4.6 12h14.8"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    min: '<path d="M5 12h14"/>',
    max: '<rect x="5.2" y="5.2" width="13.6" height="13.6" rx="1.4"/>',
    restore:
      '<rect x="4.4" y="7.6" width="12" height="12" rx="1.4"/><path d="M8.4 5.2h10.2a.6.6 0 0 1 .6.6v10"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    download:
      '<path d="M12 3.8v11.4"/><path d="m7.4 10.9 4.6 4.6 4.6-4.6"/><path d="M4.6 19.4h14.8"/>',
    history:
      '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3.3 2"/>',
    bookmark: '<path d="M6.4 4h11.2v16.2L12 15.9l-5.6 4.3z"/>',
    pencil:
      '<path d="M4 20l.9-3.7L15.6 5.6a1.6 1.6 0 0 1 2.3 0l1.6 1.6a1.6 1.6 0 0 1 0 2.3L8.8 20.2 5.1 21z"/><path d="M14.4 7.4l2.9 2.9"/>',
    gear:
      '<circle cx="12" cy="12" r="3.1"/><path d="M12 3.3v2.1M12 18.6v2.1M4.7 7.8l1.8 1M17.5 15.2l1.8 1M4.7 16.2l1.8-1M17.5 8.8l1.8-1M3.3 12h2.1M18.6 12h2.1"/>',
    video:
      '<rect x="2.8" y="7.2" width="11.2" height="9.6" rx="2.2"/><path d="M14 11.9l6.2-3.5v7.2L14 12.1z"/>',
    messenger:
      '<path d="M12 3.6c-4.75 0-8.6 3.42-8.6 7.64 0 2.4 1.18 4.53 3.02 5.92V21l2.94-1.62c.84.23 1.72.36 2.64.36 4.75 0 8.6-3.42 8.6-7.64S16.75 3.6 12 3.6z"/><path d="m9.1 12.9 3.7-4-1.05 3.05h3.2L11.2 16l1.02-3.1z"/>',
    globe:
      '<circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8"/><path d="M12 3.6c2.3 2.3 3.5 5.3 3.5 8.4s-1.2 6.1-3.5 8.4c-2.3-2.3-3.5-5.3-3.5-8.4s1.2-6.1 3.5-8.4z"/>',
    code: '<path d="M9.2 8.2 5 12l4.2 3.8M14.8 8.2 19 12l-4.2 3.8"/>',
    cloud:
      '<path d="M7.2 18.4h9.9a3.85 3.85 0 0 0 .4-7.68A6.1 6.1 0 0 0 6 11.7a3.4 3.4 0 0 0 1.2 6.7z"/>',
    trash:
      '<path d="M4.8 6.8h14.4"/><path d="M9.2 6.8V4.6h5.6v2.2"/><path d="M6.4 6.8 7.4 20h9.2l1-13.2"/><path d="M10.4 10.6v5.6M13.6 10.6v5.6"/>',
    external:
      '<path d="M13.6 4.4h6v6"/><path d="m19.6 4.4-7.8 7.8"/><path d="M18 14v5.6H4.4V6h5.6"/>',
    lock:
      '<rect x="5.2" y="10.4" width="13.6" height="9.4" rx="2"/><path d="M8.4 10.4V7.9a3.6 3.6 0 0 1 7.2 0v2.5"/>',
    info: '<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5.4"/><path d="M12 7.9v.1"/>',
    folder:
      '<path d="M3.6 7.4a2 2 0 0 1 2-2h3.5l2 2.2h7.3a2 2 0 0 1 2 2v8.2a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2z"/>',
    check: '<path d="m5 12.4 4.6 4.6L19 6.6"/>',
    'chevron-down': '<path d="m6.5 9.5 5.5 5.4 5.5-5.4"/>',
    'chevron-up': '<path d="m6.5 14.5 5.5-5.4 5.5 5.4"/>',
    'chevron-left': '<path d="M14.5 6.5 9 12l5.5 5.5"/>',
    'chevron-right': '<path d="M9.5 6.5 15 12l-5.5 5.5"/>',
    music: '<circle cx="7" cy="17.4" r="2.8"/><circle cx="17.6" cy="15.2" r="2.8"/><path d="M9.8 17.4V7.2l10.6-2v10"/>',
    mail: '<rect x="3.4" y="5.6" width="17.2" height="12.8" rx="2"/><path d="m4.4 7.4 7.6 5.8 7.6-5.8"/>',
    cart: '<circle cx="9.4" cy="19" r="1.5"/><circle cx="17.4" cy="19" r="1.5"/><path d="M3.4 4.6h2.3l2.5 10.2h9.9l2.2-7.6H6.6"/>',
    sliders:
      '<path d="M4.6 8.2h14.8M4.6 15.8h14.8"/><circle cx="9.4" cy="8.2" r="2.1"/><circle cx="15.2" cy="15.8" r="2.1"/>',
    keyboard:
      '<rect x="2.8" y="6.4" width="18.4" height="11.2" rx="2.2"/><path d="M6.4 10h.1M9.8 10h.1M13.2 10h.1M16.6 10h.1M6.4 13.4h.1M9.8 13.4h.1M13.2 13.4h.1M16.6 13.4h.1M8.4 16h7.2"/>',
    shield:
      '<path d="M12 3.4 4.8 6v6c0 4 3 7.2 7.2 8.6 4.2-1.4 7.2-4.6 7.2-8.6V6z"/>',
    eye: '<path d="M2.8 12S6.2 6.4 12 6.4 21.2 12 21.2 12 17.8 17.6 12 17.6 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.9"/>',
    sparkle:
      '<path d="M12 3.6l1.7 4.9 4.9 1.7-4.9 1.7L12 16.8l-1.7-4.9L5.4 10.2l4.9-1.7z"/><path d="M18.4 16.2l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  };

  const fillIcons = {
    'star-fill':
      '<path d="m12 3.9 2.6 5.3 5.9.85-4.3 4.15 1.05 5.85L12 17.3l-5.25 2.75L7.8 14.2 3.5 10.05l5.9-.85z"/>',
  };

  function sprite() {
    const parts = ['<svg id="bz-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">'];
    for (const [name, body] of Object.entries(strokeIcons)) {
      parts.push(
        `<symbol id="i-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</symbol>`,
      );
    }
    for (const [name, body] of Object.entries(fillIcons)) {
      parts.push(
        `<symbol id="i-${name}" viewBox="0 0 24 24" fill="currentColor" stroke="none">${body}</symbol>`,
      );
    }
    parts.push('</svg>');
    return parts.join('');
  }

  BZ.icon = function icon(name, className) {
    return `<svg class="i${className ? ' ' + className : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  };

  BZ.mountSprite = function mountSprite() {
    const holder = document.getElementById('sprite');
    if (holder) holder.innerHTML = sprite();
  };

  /** Replace every empty [data-mark] placeholder with the inline brand glyph. */
  BZ.refreshMarks = function refreshMarks(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-mark]').forEach((node) => {
      if (node.firstElementChild) return;
      node.innerHTML = BZ.mark('');
    });
  };

  /** The brand glyph as inline SVG so it picks up currentColor. */
  BZ.mark = function mark(className) {
    return `<svg class="mark${className ? ' ' + className : ''}" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" aria-hidden="true">
      <line x1="16" y1="14" x2="16" y2="86"/><line x1="16" y1="14" x2="84" y2="86"/><line x1="16" y1="50" x2="50" y2="50"/><line x1="84" y1="50" x2="84" y2="86"/>
    </svg>`;
  };
})();
