/**
 * Режим чтения: вытаскиваем из страницы заголовок и текст, отбрасывая
 * шапки, меню, футеры и прочий шум. Эвристика в духе Readability.
 */
import { fetchUpstream } from './proxy.js';
import { HttpError } from './util.js';

const STRIP_BLOCK = /<(script|style|noscript|svg|iframe|form|nav|header|footer|aside|figure)\b[\s\S]*?<\/\1>/gi;
const BLOCK_RE = /<(h1|h2|h3|h4|p|li|blockquote|pre)\b[^>]*>([\s\S]*?)<\/\1>/gi;

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
  '&nbsp;': ' ', '&mdash;': '—', '&ndash;': '–', '&hellip;': '…',
  '&laquo;': '«', '&raquo;': '»', '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”',
};

export function decodeEntities(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m] ?? ENTITIES[m.toLowerCase()] ?? m);
}

export function stripTags(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|div|h[1-6]|blockquote|pre|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

export async function readArticle(target, { settings = {}, jar } = {}) {
  const { res, finalUrl } = await fetchUpstream(target, { settings, jar, source: {} });
  if (!res.ok && res.status >= 400) throw new HttpError(res.status, 'UPSTREAM_' + res.status, 'Страница недоступна');
  const type = res.headers.get('content-type') || '';
  if (!/html|xml|text\/plain/i.test(type)) throw new HttpError(415, 'NOT_READABLE', 'Это не текстовая страница');
  const html = (await res.text()).slice(0, 3_000_000);

  const title = decodeEntities((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').trim();
  const h1 = stripTags((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || [])[1] || '');

  const body = html.replace(STRIP_BLOCK, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const blocks = [];
  let seen = 0;
  for (const match of body.matchAll(BLOCK_RE)) {
    const tag = match[1].toLowerCase();
    const text = stripTags(match[2]);
    if (!text || text.length < 2) continue;
    if (/^(cookie|подпишись|advert|реклам)/i.test(text)) continue;
    const keep = /^h[1-6]$/.test(tag) ? text.length < 220 : text.length > 45;
    if (!keep) continue;
    blocks.push({ type: /^h[1-6]$/.test(tag) ? 'h' : tag === 'pre' ? 'pre' : tag === 'li' ? 'li' : 'p', text });
    seen += text.length;
    if (blocks.length > 500 || seen > 220_000) break;
  }

  // если страницы почти нет (SPA/джаваскрипт-рут), честно говорим об этом
  if (!blocks.length) {
    const plain = stripTags(body).slice(0, 4000);
    if (plain.length > 200) blocks.push({ type: 'p', text: plain });
  }

  const words = blocks.reduce((n, b) => n + b.text.split(/\s+/).filter(Boolean).length, 0);
  return {
    url: finalUrl,
    title: h1 || title || finalUrl,
    blocks,
    words,
    minutes: Math.max(1, Math.round(words / 200)),
    readable: blocks.length > 0,
  };
}
