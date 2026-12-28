/* ByAzen — the "Customize" drawer: wallpaper, new tab toggles, shortcuts. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const { escapeHtml, toast } = BZ.util;
  const icon = (...args) => BZ.icon(...args);

  const WALLPAPERS = [
    { id: 'default', name: 'Starlight', style: "url('../../assets/wallpaper.jpg') left center/cover no-repeat" },
    { id: 'ink', name: 'Ink', style: 'linear-gradient(138deg, #34343c 0%, #16161b 42%, #08080a 100%)' },
    { id: 'midnight', name: 'Midnight', style: 'radial-gradient(125% 95% at 76% 8%, #45454f 0%, #1a1a21 42%, #06060a 100%)' },
    { id: 'obsidian', name: 'Obsidian', style: 'radial-gradient(120% 80% at 50% 0%, #16161a 0%, #08080a 55%, #040405 100%)' },
  ];

  const ICON_CHOICES = [
    'globe', 'video', 'messenger', 'code', 'cloud', 'music', 'mail', 'cart',
    'star', 'sparkle', 'folder', 'home', 'bookmark', 'info',
  ];

  let isOpen = false;
  const drawer = () => document.getElementById('drawer');
  const scrim = () => document.getElementById('scrim');
  const host = () => document.getElementById('drawerBody');

  const toggleRow = (key, label, checked) => `
    <div class="drawer-toggle">
      <span>${escapeHtml(label)}</span>
      <label class="switch switch--sm">
        <input type="checkbox" data-toggle="${key}" ${checked ? 'checked' : ''} />
        <span class="switch-track"></span>
      </label>
    </div>`;

  function shortcutRow(shortcut) {
    return `<div class="shortcut-row" data-id="${shortcut.id}">
      <button class="shortcut-icon-btn" data-cycle-icon title="Click to change the icon">${icon(shortcut.icon || 'globe')}</button>
      <div class="shortcut-fields">
        <input class="input input--sm" data-field="name" value="${escapeHtml(shortcut.name)}" placeholder="Name" spellcheck="false" />
        <input class="input input--sm" data-field="url" value="${escapeHtml(shortcut.url)}" placeholder="https://example.com" spellcheck="false" />
      </div>
      <button class="row-delete icon-btn" data-remove="${shortcut.id}" title="Remove shortcut">${icon('close')}</button>
    </div>`;
  }

  function render() {
    const settings = BZ.store.settings();
    const shortcuts = BZ.store.state.shortcuts;
    const container = host();
    if (!container) return;

    container.innerHTML = `
      <section class="drawer-section">
        <h3>Wallpaper</h3>
        <div class="wall-grid">
          ${WALLPAPERS.map(
            (preset) => `<button class="wall ${settings.wallpaper === preset.id ? 'is-active' : ''}" data-wallpaper="${preset.id}" title="${preset.name}" style="background:${preset.style}"><span>${preset.name}</span></button>`,
          ).join('')}
          <button class="wall wall--custom ${settings.wallpaper === 'custom' ? 'is-active' : ''}" data-wallpaper="custom" title="Your image"
            ${settings.wallpaperImage ? `style="background-image:url('${settings.wallpaperImage}');background-size:cover;background-position:center"` : ''}>
            ${settings.wallpaperImage ? '' : icon('plus')}
            <span>${settings.wallpaperImage ? 'Your image' : 'Upload'}</span>
          </button>
        </div>
        <input type="file" id="wallFile" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden />
        <label class="slider-row">
          <span>Dim</span>
          <input type="range" id="dimRange" min="0" max="85" step="1" value="${Number(settings.wallpaperDim) || 0}" />
          <b id="dimValue">${Number(settings.wallpaperDim) || 0}%</b>
        </label>
      </section>

      <section class="drawer-section">
        <h3>New tab</h3>
        ${toggleRow('showClock', 'Clock', settings.showClock)}
        ${toggleRow('clock24h', '24-hour clock', settings.clock24h)}
        ${toggleRow('stars', 'Starfield', settings.stars)}
        ${toggleRow('showShortcuts', 'Shortcuts', settings.showShortcuts)}
        ${toggleRow('animations', 'Animations', settings.animations)}
      </section>

      <section class="drawer-section" id="shortcutSection">
        <h3>Shortcuts <span class="count">${shortcuts.length}/12</span></h3>
        <div class="shortcut-list">${shortcuts.map(shortcutRow).join('')}</div>
        <button class="btn btn--ghost btn--block" data-action="add-shortcut" ${shortcuts.length >= 12 ? 'disabled' : ''}>${icon('plus')} Add shortcut</button>
      </section>

      <p class="drawer-hint">${BZ.platform.isElectron ? 'Everything is stored locally on this computer.' : 'Preview build — settings are saved in this browser.'}</p>
    `;

    BZ.refreshMarks && BZ.refreshMarks(container);
  }

  /* Event wiring is delegated once: the drawer body itself never changes. */
  function bindHost(container) {
    container.addEventListener('change', (event) => {
      const fileInput = event.target.closest('#wallFile');
      if (fileInput) {
        const file = fileInput.files && fileInput.files[0];
        if (file) loadImage(file);
        fileInput.value = '';
        return;
      }

      const toggle = event.target.closest('[data-toggle]');
      if (toggle) {
        BZ.store.setSetting(toggle.dataset.toggle, toggle.checked);
        return;
      }

      const field = event.target.closest('[data-field]');
      if (field) {
        const row = field.closest('.shortcut-row');
        const shortcut = BZ.store.state.shortcuts.find((item) => item.id === row.dataset.id);
        if (!shortcut) return;
        const value = field.value.trim();
        if (field.dataset.field === 'url') {
          const parsed = BZ.omnibox.parse(value || 'https://example.com');
          BZ.store.updateShortcut(shortcut.id, { url: parsed.url });
        } else if (value) {
          BZ.store.updateShortcut(shortcut.id, { [field.dataset.field]: value });
        }
      }
    });

    container.addEventListener('input', (event) => {
      const range = event.target.closest('#dimRange');
      if (!range) return;
      const label = container.querySelector('#dimValue');
      if (label) label.textContent = `${range.value}%`;
      BZ.store.setSetting('wallpaperDim', Number(range.value));
    });

    container.addEventListener('click', (event) => {
      const wall = event.target.closest('[data-wallpaper]');
      if (wall) {
        if (wall.dataset.wallpaper === 'custom') {
          const input = container.querySelector('#wallFile');
          if (input) input.click();
          return;
        }
        BZ.store.setSetting('wallpaper', wall.dataset.wallpaper);
        container.querySelectorAll('.wall').forEach((node) => node.classList.toggle('is-active', node === wall));
        return;
      }

      const cycle = event.target.closest('[data-cycle-icon]');
      if (cycle) {
        const row = cycle.closest('.shortcut-row');
        const shortcut = BZ.store.state.shortcuts.find((item) => item.id === row.dataset.id);
        if (!shortcut) return;
        const index = ICON_CHOICES.indexOf(shortcut.icon);
        const next = ICON_CHOICES[(index + 1) % ICON_CHOICES.length];
        BZ.store.updateShortcut(shortcut.id, { icon: next });
        cycle.innerHTML = icon(next);
        return;
      }

      const remove = event.target.closest('[data-remove]');
      if (remove) {
        BZ.store.removeShortcut(remove.dataset.remove);
        render();
        return;
      }

      if (event.target.closest('[data-action="add-shortcut"]')) {
        if (BZ.store.state.shortcuts.length >= 12) return;
        BZ.store.addShortcut({ name: 'New', url: 'https://example.com', icon: 'globe' });
        render();
      }
    });
  }

  function loadImage(file) {
    if (!file.type.startsWith('image/')) {
      toast('That file is not an image', { icon: 'info' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const maxWidth = 1920;
        const maxHeight = 1080;
        const ratio = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * ratio));
        canvas.height = Math.max(1, Math.round(image.height * ratio));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        let dataUrl;
        try {
          dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        } catch {
          toast('Could not read that image', { icon: 'info' });
          return;
        }
        BZ.store.setSetting('wallpaperImage', dataUrl);
        BZ.store.setSetting('wallpaper', 'custom');
        render();
        toast('Wallpaper updated', { icon: 'check' });
      };
      image.onerror = () => toast('Could not read that image', { icon: 'info' });
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function open(options = {}) {
    if (!host() || !drawer()) return;
    render();
    drawer().hidden = false;
    scrim().hidden = false;
    isOpen = true;
    requestAnimationFrame(() => {
      drawer().classList.add('is-open');
      scrim().classList.add('is-open');
    });
    document.body.classList.add('drawer-open');
    if (options.focus === 'shortcuts') {
      setTimeout(() => {
        const section = document.getElementById('shortcutSection');
        if (section) section.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 220);
    }
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    drawer().classList.remove('is-open');
    scrim().classList.remove('is-open');
    document.body.classList.remove('drawer-open');
    setTimeout(() => {
      if (isOpen) return;
      drawer().hidden = true;
      scrim().hidden = true;
    }, 240);
  }

  function toggle() {
    if (isOpen) close();
    else open();
  }

  BZ.customize = { open, close, toggle, isOpen: () => isOpen };

  function bindChrome() {
    const closeButton = document.getElementById('drawerClose');
    if (closeButton) closeButton.addEventListener('click', close);
    const backdrop = document.getElementById('scrim');
    if (backdrop) backdrop.addEventListener('click', close);
    const container = host();
    if (container) bindHost(container);
  }

  BZ.store.subscribe((kind) => {
    if (!isOpen) return;
    if (kind === 'shortcuts' || kind === 'external') render();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindChrome);
  } else {
    bindChrome();
  }
})();
