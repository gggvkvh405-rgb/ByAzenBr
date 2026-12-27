/** DOM-помощники, тосты, шторка ошибок, модальные окна. */
import { icon, ICONS } from './icons.js';
import { prettyUrl, safeExternal } from './url.js';

export { icon, ICONS };
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function timeAgo(ts) {
  const d = Date.now() - Number(ts || Date.now());
  const m = Math.round(d / 60000);
  if (m < 1) return 'только что';
  if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ч назад`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} дн назад`;
  return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let i = -1;
  let x = v;
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024;
    i += 1;
  }
  return `${x.toFixed(x >= 10 ? 0 : 1)} ${units[i]}`;
}

/* ---------------------------- тосты ---------------------------- */

export function toast(message, { kind = 'info', action, timeout = 4200 } = {}) {
  const host = $('#toasts');
  if (!host) return;
  const node = document.createElement('div');
  node.className = `toast toast-${kind}`;
  node.innerHTML = `<span class="toast-icon">${icon(kind === 'error' ? 'alert' : kind === 'ok' ? 'check' : 'bolt')}</span>
    <span class="toast-text">${esc(message)}</span>
    ${action ? `<button class="toast-btn">${esc(action.label)}</button>` : ''}
    <button class="toast-x" aria-label="Закрыть">${icon('close')}</button>`;
  host.append(node);
  requestAnimationFrame(() => node.classList.add('show'));
  const kill = () => {
    node.classList.remove('show');
    setTimeout(() => node.remove(), 260);
  };
  if (action) {
    node.querySelector('.toast-btn').addEventListener('click', () => {
      action.onClick();
      kill();
    });
  }
  node.querySelector('.toast-x').addEventListener('click', kill);
  if (timeout) setTimeout(kill, timeout);
  return kill;
}

/* ---------------------------- шторка viewport ---------------------------- */

export function showVeil({ title, body, code, url, actions = [], tone = 'warn' }) {
  const veil = $('#veil');
  if (!veil) return;
  veil.hidden = false;
  veil.dataset.tone = tone;
  veil.innerHTML = `
    <div class="veil-card">
      <div class="veil-icon">${icon(tone === 'error' ? 'alert' : 'shield')}</div>
      <h3>${esc(title)}</h3>
      ${code ? `<div class="veil-code">${esc(code)}</div>` : ''}
      ${url ? `<div class="veil-url" title="${esc(url)}">${esc(prettyUrl(url))}</div>` : ''}
      ${body ? `<p>${esc(body)}</p>` : ''}
      <div class="veil-actions">
        ${actions
          .map((a, i) => `<button class="btn ${a.primary ? 'btn-primary' : ''}" data-i="${i}">${icon(a.icon || 'chevron')}<span>${esc(a.label)}</span></button>`)
          .join('')}
      </div>
    </div>`;
  veil.querySelectorAll('.veil-actions .btn').forEach((btn) => {
    btn.addEventListener('click', () => actions[Number(btn.dataset.i)].onClick());
  });
}

export function hideVeil() {
  const veil = $('#veil');
  if (veil) {
    veil.hidden = true;
    veil.innerHTML = '';
  }
}

/* ---------------------------- модалки ---------------------------- */

export function modal({ title, subtitle, content, size = 'md', onClose, actions }) {
  const root = $('#modalRoot');
  const prev = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button class="iconbtn modal-x" aria-label="Закрыть">${icon('close')}</button>
      </header>
      <div class="modal-body"></div>
      ${actions ? `<footer class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.primary ? 'btn-primary' : ''} ${a.danger ? 'btn-danger' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</footer>` : ''}
    </div>`;
  const body = wrap.querySelector('.modal-body');
  if (typeof content === 'string') body.innerHTML = content;
  else body.append(content);
  root.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));

  function close() {
    wrap.classList.remove('show');
    setTimeout(() => wrap.remove(), 200);
    document.removeEventListener('keydown', onKey);
    onClose?.();
    prev?.focus?.();
  }
  function onKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }
  wrap.querySelector('.modal-x').addEventListener('click', close);
  wrap.addEventListener('mousedown', (e) => {
    if (e.target === wrap) close();
  });
  document.addEventListener('keydown', onKey, true);
  actions?.forEach((a, i) => {
    wrap.querySelector(`.modal-foot .btn[data-i="${i}"]`).addEventListener('click', () => {
      if (a.onClick) a.onClick({ close, body });
      else close();
    });
  });
  return { close, body: wrap.querySelector('.modal'), el: wrap };
}

export function confirmDialog({ title = 'Подтвердите', message, confirmLabel = 'Да', danger = true }) {
  return new Promise((resolve) => {
    const m = modal({
      title,
      content: `<p class="muted">${esc(message)}</p>`,
      size: 'sm',
      actions: [
        { label: 'Отмена', onClick: ({ close }) => { close(); resolve(false); } },
        { label: confirmLabel, primary: true, danger, onClick: ({ close }) => { close(); resolve(true); } },
      ],
      onClose: () => resolve(false),
    });
    m.el.addEventListener('remove', () => {});
  });
}

/* ---------------------------- фавиконы ---------------------------- */

const LETTER_COLORS = ['#8ea3c0', '#a78bb0', '#8fb58c', '#c2a072', '#9aa6b2', '#b58a8a', '#7fa6b8'];

export function letterFavicon(url) {
  const host = (safeExternal(url) === '#' ? 'byazen' : url).replace(/^https?:\/\//, '').replace(/^www\./, '');
  const ch = (host[0] || '·').toUpperCase();
  let hash = 0;
  for (const c of host) hash = (hash * 31 + c.charCodeAt(0)) | 0;
  const color = LETTER_COLORS[Math.abs(hash) % LETTER_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}22" stroke="${color}55"/><text x="32" y="42" font-family="system-ui,sans-serif" font-size="30" font-weight="600" fill="${color}" text-anchor="middle">${ch}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Плавная анимация прогресс-бара загрузки вкладки. */
export const progress = {
  _t: null,
  start() {
    const bar = $('#progressBar');
    if (!bar) return;
    cancelAnimationFrame(this._t);
    bar.style.transition = 'none';
    bar.style.width = '12%';
    let value = 12;
    const tick = () => {
      value += (92 - value) * 0.03;
      bar.style.width = `${value}%`;
      this._t = requestAnimationFrame(tick);
    };
    this._t = requestAnimationFrame(tick);
    bar.parentElement?.classList.add('on');
  },
  done() {
    const bar = $('#progressBar');
    if (!bar) return;
    cancelAnimationFrame(this._t);
    bar.style.transition = 'width .18s ease, opacity .3s ease .12s';
    bar.style.width = '100%';
    bar.style.opacity = '1';
    setTimeout(() => {
      bar.parentElement?.classList.remove('on');
      bar.style.width = '0%';
      bar.style.opacity = '0';
    }, 220);
  },
};
