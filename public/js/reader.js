/** Режим чтения: чистый текст статьи вместо вёрстки сайта. */
import { api } from './api.js';
import { activeTab, get, setSetting } from './state.js';
import { $, icon, esc, toast } from './ui.js';
import { isInternal, hostOf, prettyUrl } from './url.js';
import * as engine from './engine.js';

export async function open(url) {
  const tab = activeTab();
  const target = url || tab?.url;
  if (!target || isInternal(target)) return toast('Режим чтения работает на открытых страницах');
  const overlay = $('#reader');
  overlay.hidden = false;
  overlay.style.fontSize = `${get('reader.size', 17)}px`;
  overlay.innerHTML = `<div class="reader-bar">
      <button class="iconbtn" data-a="close">${icon('close')}</button>
      <span class="reader-title">${esc(hostOf(target))}</span>
      <span class="reader-tools">
        <button class="iconbtn" data-a="smaller">${icon('minus')}</button>
        <span data-out>${get('reader.size', 17)}</span>
        <button class="iconbtn" data-a="bigger">${icon('plus')}</button>
        <button class="iconbtn" data-a="serif">${icon('reader')}</button>
        <button class="iconbtn" data-a="copy">${icon('copy')}</button>
        <button class="iconbtn" data-a="page">${icon('external')}</button>
      </span>
    </div>
    <div class="reader-scroll"><div class="reader-article loading">Загружаем текст…</div></div>`;

  overlay.querySelectorAll('[data-a]').forEach((b) =>
    b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'close') return close();
      if (a === 'bigger' || a === 'smaller') {
        const next = Math.min(26, Math.max(13, Number(get('reader.size', 17)) + (a === 'bigger' ? 1 : -1)));
        setSetting('reader.size', next);
        overlay.style.fontSize = `${next}px`;
        overlay.querySelector('[data-out]').textContent = String(next);
        return;
      }
      if (a === 'serif') return overlay.classList.toggle('serif');
      if (a === 'copy') {
        const text = overlay.querySelector('.reader-article')?.innerText || '';
        return navigator.clipboard?.writeText(text).then(() => toast('Текст скопирован', { kind: 'ok' }));
      }
      if (a === 'page') return engine.openExternal(target);
      return null;
    }),
  );

  overlay.addEventListener('keydown', onKey);
  try {
    const data = await api.reader(target);
    renderArticle(overlay, data);
  } catch (err) {
    overlay.querySelector('.reader-article').innerHTML = `<div class="reader-error">
      <h2>Не удалось извлечь текст</h2><p>${esc(err.message || 'Страница недоступна')}</p>
      <p class="muted">Скорее всего контент собирается JavaScript’ом — оставайтесь на обычной странице.</p></div>`;
  }
  return true;
}

function renderArticle(overlay, data) {
  const host = hostOf(data.url);
  const art = overlay.querySelector('.reader-article');
  art.classList.remove('loading');
  art.innerHTML = `<h1>${esc(data.title)}</h1>
    <div class="reader-meta">${esc(host)} · ${data.words} слов · ~${data.minutes} мин чтения</div>
    ${data.blocks
      .map((b) => {
        if (b.type === 'h') return `<h2>${esc(b.text)}</h2>`;
        if (b.type === 'pre') return `<pre>${esc(b.text)}</pre>`;
        if (b.type === 'li') return `<li>${esc(b.text)}</li>`;
        return `<p>${esc(b.text)}</p>`;
      })
      .join('') || '<p class="muted">Текста не найдено.</p>'}`;
  if (!data.blocks.length) toast('Страница почти не содержит текста', { kind: 'error' });
}

function onKey(e) {
  if (e.key === 'Escape') close();
}

export function close() {
  const overlay = $('#reader');
  overlay.hidden = true;
  overlay.innerHTML = '';
  overlay.removeEventListener('keydown', onKey);
}

export function isOpen() {
  return !$('#reader')?.hidden;
}
