/** URL-хелперы клиента ByAzen (зеркалят серверную логику). */

export const PROXY_PREFIX = '/proxy/';

const FORBIDDEN = /["'<>`\\|\s^{}]/g;

export function sanitizeTarget(urlString) {
  return String(urlString || '')
    .split('#')[0]
    .replace(FORBIDDEN, (c) => encodeURIComponent(c));
}

/** Адрес для iframe: через прокси-движок, фрагмент сохраняется. */
export function proxySrc(target, fragment = '') {
  const [base, ...rest] = String(target).split('#');
  const frag = rest.length ? rest.join('#') : String(fragment || '').replace(/^#/, '');
  return PROXY_PREFIX + sanitizeTarget(target) + (frag ? `#${frag}` : '');
}

/** Из адреса iframe восстановить адрес сайта. */
export function targetFromFrameUrl(appUrl) {
  const i = String(appUrl || '').indexOf(PROXY_PREFIX);
  if (i === -1) return null;
  return appUrl.slice(i + PROXY_PREFIX.length);
}

export const INTERNAL_PAGES = ['newtab', 'history', 'bookmarks', 'downloads', 'settings', 'customize', 'reader', 'help', 'about'];

export function isInternal(url) {
  return typeof url === 'string' && url.startsWith('byazen://');
}

export function internalPage(url) {
  if (!isInternal(url)) return null;
  const raw = url.slice('byazen://'.length);
  const [page, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  return { page: (INTERNAL_PAGES.includes(page) ? page : 'newtab') || 'newtab', params };
}

export function internalUrl(page, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return `byazen://${page}${qs ? `?${qs}` : ''}`;
}

export function looksLikeUrl(raw) {
  const v = String(raw).trim();
  return (
    /^https?:\/\//i.test(v) ||
    /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(v) ||
    /^localhost(:\d+)?([/?#]|$)/i.test(v) ||
    /^\d{1,3}(\.\d{1,3}){3}([:/]|$)/.test(v) ||
    /^[\w-]+\.onion([/?#]|$)/.test(v)
  );
}

const SEARCHABLE = (v) => /\s/.test(v) || v.startsWith('!') || !looksLikeDomain(v);

const LOOPBACK = /^(localhost|127\.|0\.0\.0\.0|\[?::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i;

/** Для локальных адресов https не предлагаем — dev-серверы почти всегда на http. */
function schemeFor(value, httpsFirst) {
  const v = String(value).toLowerCase();
  if (!httpsFirst || LOOPBACK.test(v) || /\.local(host)?\b/.test(v)) return 'http://';
  return 'https://';
}

export function looksLikeDomain(v) {
  return /^[\w-]+([.-][\w-]*)*\.\w{2,}([/:?#]|$)/i.test(v) || /^localhost([/:?#]|$)/i.test(v);
}

/** Умная строка: bang-команды, URL, домены или поисковый запрос. */
export function resolveInput(raw, { template, httpsFirst = true } = {}) {
  let v = String(raw || '').trim();
  if (!v) return null;
  if (isInternal(v)) return v;

  const bangs = {
    '!g': 'https://www.google.com/search?q={query}',
    '!d': 'https://duckduckgo.com/?q={query}',
    '!b': 'https://www.bing.com/search?q={query}',
    '!y': 'https://yandex.ru/search/?text={query}',
    '!yt': 'https://www.youtube.com/results?search_query={query}',
    '!gh': 'https://github.com/search?q={query}',
    '!w': 'https://ru.wikipedia.org/w/index.php?search={query}',
    '!maps': 'https://www.openstreetmap.org/search?query={query}',
    '!img': 'https://duckduckgo.com/?q={query}&iax=images&ia=images',
    '!r': 'https://old.reddit.com/search?q={query}',
  };
  for (const [bang, tpl] of Object.entries(bangs)) {
    if (v.toLowerCase().startsWith(bang + ' ')) {
      return tpl.replace('{query}', encodeURIComponent(v.slice(bang.length + 1)));
    }
  }

  if (/^[a-zа-я0-9_.-]+\/[a-zа-я0-9_.-]+$/i.test(v) && !v.includes(' ')) {
    // github-style «owner/repo»
    return `https://github.com/${v}`;
  }

  if (!/^https?:\/\//i.test(v)) {
    if (looksLikeDomain(v) && !SEARCHABLE(v)) {
      v = schemeFor(v, httpsFirst) + v;
    } else {
      return (template || 'https://duckduckgo.com/?q={query}').replace('{query}', encodeURIComponent(v));
    }
  }

  let url;
  try {
    url = new URL(v);
  } catch {
    return (template || 'https://duckduckgo.com/?q={query}').replace('{query}', encodeURIComponent(raw));
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return (template || 'https://duckduckgo.com/?q={query}').replace('{query}', encodeURIComponent(raw));
  }
  if (httpsFirst && url.protocol === 'http:' && !url.port && !/^(localhost|.*\.local)$/i.test(url.hostname)) {
    url.protocol = 'https:';
  }
  return url.href;
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function prettyUrl(url) {
  if (isInternal(url)) return url;
  try {
    const u = new URL(url);
    const noProto = u.href.replace(/^https?:\/\//, '');
    return noProto.length > 220 ? noProto.slice(0, 217) + '…' : noProto;
  } catch {
    return url;
  }
}

export function safeExternal(url) {
  return /^https?:\/\//i.test(String(url || '')) ? url : '#';
}

const DOWNLOAD_EXT =
  /\.(zip|rar|7z|tar|gz|bz2|xz|iso|dmg|pkg|exe|msi|apk|deb|rpm|bin|img|woff2?|ttf|otf|eot|pdf|docx?|xlsx?|pptx?|odt|epub|mobi|mp3|flac|wav|ogg|m4a|mp4|mkv|avi|mov|webm|png|jpe?g|gif|svgz|bmp|tif?f|csv|sql|dump)$/i;

export function looksLikeDownload(url) {
  try {
    const u = new URL(url);
    return DOWNLOAD_EXT.test(u.pathname) || /(^|[?&])(download|attachment|dl)=/i.test(u.search);
  } catch {
    return false;
  }
}
