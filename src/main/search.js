'use strict';

/**
 * ByAzen Search backend.
 *
 * The renderer asks for results, this module fetches the public DuckDuckGo
 * HTML endpoint (no CORS trouble, no cookies, no scripts) and returns a clean
 * list. Nothing is logged or stored.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36 ByAzen/2.0';

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
  times: '×',
  copy: '©',
  reg: '®',
  deg: '°',
};

function decodeEntities(input) {
  return String(input).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
    const key = code.toLowerCase();
    if (ENTITIES[key] != null) return ENTITIES[key];
    if (key.startsWith('#x')) {
      const value = parseInt(key.slice(2), 16);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    if (key.startsWith('#')) {
      const value = parseInt(key.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return match;
  });
}

function cleanText(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function attribute(attrs, name) {
  const pattern = new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i');
  const match = attrs.match(pattern);
  return match ? match[1] : '';
}

function unwrapRedirect(href) {
  if (!href) return '';
  let value = String(href).trim();
  if (value.startsWith('//')) value = `https:${value}`;
  try {
    const url = new URL(value);
    if (/(^|\.)duckduckgo\.com$/i.test(url.hostname)) {
      const target = url.searchParams.get('uddg');
      if (!target) return '';
      try {
        return decodeURIComponent(target);
      } catch {
        return target;
      }
    }
    if (!/^https?:$/i.test(url.protocol)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;

function anchorsOf(html) {
  return [...String(html).matchAll(ANCHOR)].map((match) => ({ attrs: match[1], inner: match[2] }));
}

/** Turn one DuckDuckGo result block into { title, url, snippet }. */
function readBlock(block) {
  const anchors = anchorsOf(block);
  let link = null;
  for (const anchor of anchors) {
    if (/result__a|result-link/i.test(anchor.attrs)) {
      link = { url: unwrapRedirect(attribute(anchor.attrs, 'href')), title: cleanText(anchor.inner) };
      break;
    }
  }
  if (!link || !link.url || !link.title) return null;

  let snippet = '';
  for (const anchor of anchors) {
    if (/result__snippet|result-snippet/i.test(anchor.attrs)) {
      snippet = cleanText(anchor.inner);
      break;
    }
  }
  if (!snippet) {
    const cell = block.match(/class="[^"]*(?:result__snippet|result-snippet)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span|td)>/i);
    if (cell) snippet = cleanText(cell[1]);
  }
  return { title: link.title, url: link.url, snippet };
}

function parseDuckDuckGo(html) {
  const source = String(html || '');
  const results = [];
  const seen = new Set();
  const push = (item) => {
    if (!item || !item.url || !item.title || seen.has(item.url)) return;
    seen.add(item.url);
    results.push(item);
  };

  const blocks = source.split(/class="[^"]*result__body[^"]*"/).slice(1);
  if (blocks.length) blocks.forEach((block) => push(readBlock(block)));

  if (!results.length) {
    // Fallback: the simplified "lite" layout is a plain table of links.
    source
      .split(/<tr\b/i)
      .slice(1)
      .forEach((row) => push(readBlock(row)));
  }

  return results.slice(0, 20);
}

async function webSearch(query, language) {
  const { net } = require('electron');
  const endpoint = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=${
    language === 'ru' ? 'ru-ru' : 'wt-wt'
  }`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await net.fetch(endpoint, {
      method: 'GET',
      headers: {
        'User-Agent': UA,
        'Accept-Language': language === 'ru' ? 'ru,en;q=0.8' : 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`search responded with ${response.status}`);
    return parseDuckDuckGo(await response.text());
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------ image search */

/** DDG's i.js JSON payload → [{ title, url, image, thumbnail, source }]. */
function parseImageResults(data, limit = 60) {
  const raw = data && Array.isArray(data.results) ? data.results : [];
  const out = [];
  const seen = new Set();
  for (const r of raw) {
    const image = String((r && r.image) || '');
    if (!/^https?:\/\//i.test(image) || seen.has(image)) continue;
    seen.add(image);
    out.push({
      title: String(r.title || ''),
      url: String(r.url || image),
      image,
      thumbnail: String(r.thumbnail || image),
      source: String(r.source || ''),
    });
    if (out.length >= limit) break;
  }
  return out;
}

function extractVqd(html) {
  const m = String(html || '').match(/vqd=["']?([\d-]+)/) || String(html || '').match(/"vqd"\s*:\s*"([^"]+)"/);
  return m ? m[1] : '';
}

async function fetchWithTimeout(net, url, options, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await net.fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * DuckDuckGo image search: fetch the images page to obtain the rotating
 * `vqd` token, then query the JSON endpoint. No cookies, nothing stored.
 */
async function webImages(query, language) {
  const { net } = require('electron');
  const locale = language === 'ru' ? 'ru-ru' : 'wt-wt';
  const pageUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`;
  const page = await fetchWithTimeout(net, pageUrl, {
    headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': language === 'ru' ? 'ru,en;q=0.8' : 'en-US,en;q=0.9' },
  });
  if (!page.ok) throw new Error(`image search page responded with ${page.status}`);
  const vqd = extractVqd(await page.text());
  if (!vqd) throw new Error('image search token not found');
  const apiUrl = `https://duckduckgo.com/i.js?l=${locale}&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`;
  const response = await fetchWithTimeout(net, apiUrl, {
    headers: {
      'User-Agent': UA,
      'Accept': 'application/json',
      'Referer': 'https://duckduckgo.com/',
      'x-requested-with': 'XMLHttpRequest',
    },
  });
  if (!response.ok) throw new Error(`image search responded with ${response.status}`);
  return parseImageResults(JSON.parse(await response.text()));
}

module.exports = { parseDuckDuckGo, webSearch, webImages, parseImageResults, extractVqd, cleanText, unwrapRedirect, decodeEntities };
