/* ByAzen — shared UI helpers. */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});
  const icon = (...args) => BZ.icon(...args);

  const escapeHtml = (value = '') =>
    String(value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character]);

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  function prettyUrl(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'byazen:') return `byazen://${parsed.hostname}${parsed.pathname}`.replace(/\/$/, '');
      const host = parsed.host;
      const path = parsed.pathname === '/' ? '' : parsed.pathname;
      return `${host}${path}${parsed.search}${parsed.hash}`;
    } catch {
      return url || '';
    }
  }

  const letterFor = (title, url) => {
    const source = (title || hostOf(url) || '?').trim();
    return escapeHtml(source[0] ? source[0].toUpperCase() : '?');
  };

  /**
   * Favicon markup. ByAzen never asks a third party for icons: it uses the icon
   * the site itself provides and otherwise falls back to a monogram tile.
   */
  function favicon(item, size = 16, extraClass = '') {
    const title = typeof item === 'string' ? item : item && (item.title || item.url);
    const url = typeof item === 'string' ? item : item && item.url;
    const realSrc = (item && typeof item === 'object' && item.favicon) || '';
    const dim = `${Math.round(size * 0.62)}px`;
    if (!realSrc) {
      return `<span class="favicon favicon--letter ${extraClass}" style="--fav-size:${size}px;--fav-letter:${dim}">${letterFor(title, url)}</span>`;
    }
    return `<span class="favicon ${extraClass}" style="--fav-size:${size}px;--fav-letter:${dim}" data-letter="${letterFor(title, url)}">
      <img src="${escapeHtml(realSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" />
    </span>`;
  }

  function timeString(date, use24h = true) {
    const options = { hour: '2-digit', minute: '2-digit', hour12: !use24h };
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }

  function dateString(date) {
    const locale = (BZ.i18n && BZ.i18n.activeCode()) || undefined;
    return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(date);
  }

  function clockTimeString(date, use24h = true) {
    if (use24h) {
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
    const hours = date.getHours() % 12 || 12;
    return `${hours}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  function dayLabel(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    const sameDay = (a, b) => a.toDateString() === b.toDateString();
    if (sameDay(date, today)) return BZ.t('time.today');
    if (sameDay(date, yesterday)) return BZ.t('time.yesterday');
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }).format(date);
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  }

  function debounce(fn, delay = 150) {
    let timer = null;
    return (...args) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, delay);
    };
  }

  /* ------------------------------------------------------------- toasts */

  function toast(message, options = {}) {
    const host = document.getElementById('toasts');
    if (!host) return;
    const node = document.createElement('div');
    node.className = 'toast';
    node.innerHTML = `${options.icon ? icon(options.icon, 'toast-icon') : ''}<span>${escapeHtml(message)}</span>${
      options.action ? `<button class="toast-action">${escapeHtml(options.action.label)}</button>` : ''
    }`;
    if (options.action && typeof options.action.onClick === 'function') {
      node.querySelector('.toast-action').addEventListener('click', () => {
        options.action.onClick();
        dismiss();
      });
    }
    host.appendChild(node);
    requestAnimationFrame(() => node.classList.add('is-visible'));
    const timeout = setTimeout(dismiss, options.duration || 3200);
    function dismiss() {
      clearTimeout(timeout);
      node.classList.remove('is-visible');
      setTimeout(() => node.remove(), 220);
    }
    return dismiss;
  }

  /* -------------------------------------------------------------- modal */

  function confirmDialog({ title, message, confirmLabel, cancelLabel, danger = false }) {
    confirmLabel = confirmLabel || BZ.t('settings.clear');
    cancelLabel = cancelLabel || BZ.t('common.cancel');
    return new Promise((resolve) => {
      const modal = document.getElementById('modal');
      modal.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3>${escapeHtml(title)}</h3>
          <p>${escapeHtml(message)}</p>
          <div class="modal-actions">
            <button class="btn btn--ghost" data-modal="cancel">${escapeHtml(cancelLabel)}</button>
            <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-modal="confirm">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>`;
      modal.hidden = false;
      requestAnimationFrame(() => modal.classList.add('is-open'));
      const close = (result) => {
        modal.classList.remove('is-open');
        setTimeout(() => {
          modal.hidden = true;
          modal.innerHTML = '';
        }, 160);
        resolve(result);
      };
      modal.querySelector('[data-modal="cancel"]').addEventListener('click', () => close(false));
      modal.querySelector('[data-modal="confirm"]').addEventListener('click', () => close(true));
      modal.addEventListener('click', (event) => {
        if (event.target === modal) close(false);
      });
      const onKey = (event) => {
        if (event.key === 'Escape') {
          document.removeEventListener('keydown', onKey, true);
          close(false);
        }
      };
      document.addEventListener('keydown', onKey, true);
      modal.querySelector('[data-modal="confirm"]').focus();
    });
  }

  BZ.util = {
    escapeHtml,
    hostOf,
    prettyUrl,
    favicon,
    letterFor,
    timeString,
    dateString,
    clockTimeString,
    dayLabel,
    formatBytes,
    debounce,
    toast,
    confirmDialog,
    icon,
  };

  /* Swap broken favicons for letter tiles (no inline handlers: CSP-safe). */
  document.addEventListener(
    'error',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      const holder = target.closest('.favicon');
      if (!holder) return;
      holder.classList.add('favicon--letter');
      holder.textContent = holder.dataset.letter || '?';
      holder.style.setProperty('--fav-letter', `${Math.round(Number.parseInt(holder.style.getPropertyValue('--fav-size') || '16', 10) * 0.62)}px`);
    },
    true,
  );
})();
