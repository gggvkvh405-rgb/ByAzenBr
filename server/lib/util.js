export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export const nowIso = () => new Date().toISOString();

export function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : typeof body === 'string' ? Buffer.from(body) : Buffer.from(String(body));
  res.writeHead(status, { 'Content-Length': buf.length, ...headers });
  res.end(buf);
}

export function json(res, status, data) {
  send(res, status, JSON.stringify(data), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
}

export function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function readJson(req, limit = 2 * 1024 * 1024) {
  const raw = await readBody(req, limit);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw new HttpError(400, 'BAD_JSON');
  }
}

export function id(prefix = 'x') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Простейший token bucket: защита прокси от флуда и от случайных циклов. */
export function rateLimiter({ perMinute = 180 } = {}) {
  const buckets = new Map();
  return function take(key) {
    const t = Date.now();
    let b = buckets.get(key);
    if (!b) {
      b = { tokens: perMinute, last: t };
      buckets.set(key, b);
    }
    const elapsed = (t - b.last) / 60000;
    b.tokens = Math.min(perMinute, b.tokens + elapsed * perMinute);
    b.last = t;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    if (buckets.size > 5000) buckets.clear();
    return true;
  };
}

function domainLike(v) {
  return (
    /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(v) ||
    /^localhost(:\d+)?([/?#]|$)/i.test(v) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#]|$)/.test(v) ||
    /^[\w-]+\.onion(:\d+)?([/?#]|$)/i.test(v)
  );
}

const LOOPBACK = /^(localhost|127\.|0\.0\.0\.0|\[?::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i;

function schemeFor(value, httpsFirst) {
  const v = String(value).toLowerCase();
  if (!httpsFirst || LOOPBACK.test(v) || /\.local(host)?\b/.test(v)) return 'http://';
  return 'https://';
}

/** Умная строка: URL → нормализуем, всё остальное → в поиск. */
export function normalizeUrl(input, { searchTemplate, httpsFirst = true } = {}) {
  let raw = String(input || '').trim();
  if (!raw) return null;
  if (raw.startsWith('byazen://')) return raw;

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (domainLike(raw)) raw = schemeFor(raw, httpsFirst) + raw;
    else if (searchTemplate) return searchTemplate.replace('{query}', encodeURIComponent(raw));
    else return null;
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    return searchTemplate ? searchTemplate.replace('{query}', encodeURIComponent(raw)) : null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return searchTemplate ? searchTemplate.replace('{query}', encodeURIComponent(raw)) : null;
  }
  if (httpsFirst && url.protocol === 'http:' && !url.port && !isLocalHost(url.hostname)) {
    url.protocol = 'https:';
  }
  return url.href;
}

export function isLocalHost(host = '') {
  const h = host.toLowerCase();
  return h === 'localhost' || h === '0.0.0.0' || h === '::1' || h.endsWith('.localhost') || h.endsWith('.local');
}

const TRACKING_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'gclsrc', 'dclid',
  'fbclid', 'msclkid', 'mc_eid', 'yclid', '_openstat', 'from_rss', 'igshid', 'si', 'feature', 'ref_src',
];

export function stripTracking(urlString) {
  try {
    const u = new URL(urlString);
    if (!/https?$/.test(u.protocol.replace(':', ''))) return urlString;
    for (const p of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.includes(p) || p.startsWith('utm_')) u.searchParams.delete(p);
    }
    if (u.hash.length > 1 && /^#(utm|sc|si)[&=?]/.test(u.hash)) u.hash = '';
    return u.href;
  } catch {
    return urlString;
  }
}

export function domainOf(urlString) {
  try {
    return new URL(urlString).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}
