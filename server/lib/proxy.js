/**
 * ByAzen · прокси-движок
 * ---------------------------------------------------------------
 * Браузер показывает сайты во встроенном viewport. Большинство сайтов
 * запрещают встраивание (X-Frame-Options / CSP frame-ancestors) и имеют
 * относительные ссылки. Поэтому страницы проходят через сервер:
 *
 *   GET /proxy/https://example.com/path?x=1
 *
 * сервер валидирует адрес (SSRF-guard), скачивает, вырезает запреты на
 * фрейм, переписывает href/src/action/srcset/url() в абсолютные ссылки
 * прокси, внедряет базовый тег и «перехватчик» кликов, а cookies хранит
 * в собственном jar по доменам (не отдаёт их в браузер пользователя).
 */
import { assertSafeTarget } from './ssrf.js';
import { HttpError, stripTracking } from './util.js';

export const PROXY_PREFIX = '/proxy/';

const MAX_TEXT = 6 * 1024 * 1024;
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 25000;

export const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
export const UA_MOBILE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te',
  'trailer', 'trailers', 'transfer-encoding', 'upgrade', 'content-encoding',
  'content-length', 'set-cookie', 'x-frame-options', 'content-security-policy',
  'content-security-policy-report-only', 'cross-origin-opener-policy',
  'cross-origin-embedder-policy', 'refresh',
]);

const BINARY_HINT =
  /image\/|video\/|audio\/|font\/|application\/(pdf|zip|gzip|x-7z-compressed|x-rar|octet-stream|vnd\.|json\+json|wasm)/i;

const FORBIDDEN_IN_PATH = /["'<>`\\|\s^{}]/g;

/* ------------------------------------------------------------------ */
/* URL-хелперы                                                         */
/* ------------------------------------------------------------------ */

/** JSON для вставки внутрь <script>: «</script>» не должен разрывать тег. */
function js(value) {
  return JSON.stringify(String(value ?? '')).replace(/</g, '\\u003c');
}

export function sanitizeTarget(urlString) {
  return String(urlString)
    .split('#')[0]
    .replace(FORBIDDEN_IN_PATH, (c) => encodeURIComponent(c));
}

/** Ссылка для iframe: /proxy/<url>#<fragment> */
export function proxySrc(target, fragment = '') {
  const [base, ...rest] = String(target).split('#');
  const frag = rest.length ? rest.join('#') : String(fragment || '').replace(/^#/, '');
  return PROXY_PREFIX + sanitizeTarget(base) + (frag ? `#${frag}` : '');
}

export function parseTarget(rawUrl) {
  const idx = rawUrl.indexOf(PROXY_PREFIX);
  if (idx === -1) return null;
  let target = rawUrl.slice(idx + PROXY_PREFIX.length).replace(/^\/+/, '');
  if (!target) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) target = 'https://' + target;
  return target;
}

function absolutize(value, baseUrl) {
  const v = String(value || '').trim();
  if (!v || v.startsWith('#')) return null;
  if (/^(javascript|mailto|tel|sms|blob|data|about|chrome|file|ftp|ws|wss):/i.test(v)) return null;
  try {
    const u = new URL(v, baseUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Cookie jar (по доменам, в памяти сервера)                           */
/* ------------------------------------------------------------------ */

export function createCookieJar({ maxDomains = 400 } = {}) {
  const jar = new Map();

  function domainMatch(cookieDomain, host) {
    const cd = cookieDomain.replace(/^\./, '').toLowerCase();
    const h = host.toLowerCase();
    return h === cd || h.endsWith('.' + cd) || (cd.startsWith('.') && h.endsWith(cd));
  }

  return {
    setCookie(setCookieHeaders, requestUrl) {
      let host;
      try {
        host = new URL(requestUrl).hostname;
      } catch {
        return;
      }
      for (const raw of setCookieHeaders || []) {
        const [pair, ...attrs] = String(raw).split(';');
        const eq = pair.indexOf('=');
        if (eq < 0) continue;
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (!name) continue;
        let domain = host;
        let path = '/';
        let expires = null;
        let maxAge = null;
        for (const a of attrs) {
          const [k, ...rest] = a.split('=');
          const key = k.trim().toLowerCase();
          const val = rest.join('=').trim();
          if (key === 'domain' && val) domain = val;
          else if (key === 'path' && val) path = val;
          else if (key === 'max-age') maxAge = Number(val);
          else if (key === 'expires') expires = Date.parse(val);
        }
        if (!domainMatch(domain, host)) continue; // чужой Domain отбрасываем целиком
        const key = `${domain.toLowerCase()}|${path}`;
        if (!jar.has(key) && jar.size > maxDomains * 12) jar.clear();
        if (!jar.has(key)) jar.set(key, new Map());
        const bucket = jar.get(key);
        if (value === '' || maxAge === 0) bucket.delete(name);
        else {
          bucket.set(name, {
            value,
            domain: domain.toLowerCase(),
            path,
            hostOnly: !attrs.some((a) => /^domain/i.test(a.trim())),
            session: !Number.isFinite(maxAge) && !Number.isFinite(expires),
            until: Number.isFinite(maxAge) ? Date.now() + maxAge * 1000 : Number.isFinite(expires) ? expires : null,
          });
        }
      }
    },
    cookieHeader(requestUrl) {
      let u;
      try {
        u = new URL(requestUrl);
      } catch {
        return '';
      }
      const host = u.hostname;
      const now = Date.now();
      const out = [];
      for (const [key, bucket] of jar) {
        const [domain, path] = key.split('|');
        if (!domainMatch(domain, host)) continue;
        if (!u.pathname.startsWith(path === '' ? '/' : path)) continue;
        for (const [name, c] of bucket) {
          if (c.until && c.until < now) {
            bucket.delete(name);
            continue;
          }
          out.push(`${name}=${c.value}`);
        }
      }
      return out.slice(0, 60).join('; ');
    },
    count() {
      let n = 0;
      for (const bucket of jar.values()) n += bucket.size;
      return n;
    },
    clear() {
      jar.clear();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Запрос к upstream                                                    */
/* ------------------------------------------------------------------ */

const FORWARD_REQ = ['accept', 'accept-language', 'referer', 'range', 'content-type'];

function buildHeaders({ source = {}, url, settings = {}, jar }) {
  const headers = {
    'user-agent':
      settings.userAgent === 'mobile' ? UA_MOBILE : settings.userAgent === 'native' ? 'ByAzen/1.0' : UA_DESKTOP,
    accept:
      source.accept ||
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'accept-language': source['accept-language'] || 'ru,en;q=0.9',
    'upgrade-insecure-requests': '1',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'none',
    'sec-fetch-dest': 'document',
    dnt: settings.doNotTrack === false ? '0' : '1',
  };
  for (const h of FORWARD_REQ) {
    if (source[h] && h !== 'referer') headers[h] = source[h];
  }
  if (settings.blockThirdPartyCookies === false && source.cookie) {
    // явный режим «как в обычном браузере»: доверяем только непользовательские куки
    const allow = String(source.cookie)
      .split(/;\s*/)
      .filter((c) => !/^byazen_/i.test(c));
    if (allow.length) headers.cookie = allow.join('; ');
  }
  const cached = jar?.cookieHeader(url);
  if (cached) headers.cookie = headers.cookie ? `${headers.cookie}; ${cached}` : cached;
  return headers;
}

/**
 * Запрос с ручной обработкой редиректов: каждый шаг проходит SSRF-проверку.
 */
export async function fetchUpstream(target, { method = 'GET', settings = {}, source = {}, jar, body = null } = {}) {
  let url = String(target);
  if (settings.stripTracking !== false) url = stripTracking(url);
  let hops = 0;
  let res;
  const visited = new Set();

  for (;;) {
    await assertSafeTarget(url, { allowLocal: settings.allowLocal === true });
    if (visited.has(url)) break;
    visited.add(url);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      res = await fetch(url, {
        method,
        headers: buildHeaders({ source, url, settings, jar }),
        redirect: 'manual',
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
        signal: controller.signal,
      });
    } catch (err) {
      throw new HttpError(502, 'UPSTREAM_FAIL', err.name === 'AbortError' ? 'Превышено время ожидания' : `Сайт не отвечает: ${err.message}`);
    } finally {
      clearTimeout(timer);
    }

    const location = res.headers.get('location');
    const isRedirect = [301, 302, 303, 307, 308].includes(res.status) && location;
    if (!isRedirect || hops >= MAX_REDIRECTS) break;
    hops += 1;
    if (res.status === 303 || ([301, 302].includes(res.status) && method === 'POST')) method = 'GET';
    url = new URL(location, url).href;
    body = null;
  }

  if (jar) jar.setCookie(res.headers.getSetCookie?.() || [], url);
  return { res, finalUrl: url, redirected: hops > 0 };
}

/* ------------------------------------------------------------------ */
/* Переписывание HTML / CSS                                            */
/* ------------------------------------------------------------------ */

const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'poster', 'data-src', 'data-href', 'xlink:href', 'background', 'manifest', 'data-srcset', 'srcset'];
const TAG_RE = /<[a-zA-Z][^>"']*(?:"[^"]*"|'[^']*')*[^>]*>/g;

/** Кэш регулярки «атрибут = значение» для каждого переписываемого атрибута. */
const attrRegexCache = new Map();
function attrRegex(name) {
  if (!attrRegexCache.has(name)) {
    const source = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    attrRegexCache.set(
      name,
      new RegExp(
        '(?<pre>^|[\\s/:])' + source + '\\s*=\\s*(?:"(?<dq>[^"]*)"|\'(?<sq>[^\']*)\'|(?<bare>[^\\s"\'`=<>]+))',
        'gi',
      ),
    );
  }
  return attrRegexCache.get(name);
}

function rewriteAttrValue(name, value, baseUrl) {
  if (/srcset/i.test(name)) {
    return value
      .split(',')
      .map((part) => {
        const m = part.match(/^(\s*)(\S+)(\s.*|\s*)$/);
        if (!m) return part;
        const abs = absolutize(m[2], baseUrl);
        return abs ? `${m[1]}${PROXY_PREFIX}${sanitizeTarget(abs)}${m[3]}` : part;
      })
      .join(',');
  }
  const abs = absolutize(value, baseUrl);
  if (!abs) return value;
  return `${PROXY_PREFIX}${sanitizeTarget(abs)}`;
}

function rewriteTags(html, baseUrl) {
  return html.replace(TAG_RE, (tag) => {
    let out = tag;
    for (const attr of URL_ATTRS) {
      const re = attrRegex(attr);
      re.lastIndex = 0;
      out = out.replace(re, (whole, pre, dq, sq, bare) => {
        const raw = dq ?? sq ?? bare ?? '';
        if (!raw || /^(javascript|mailto|tel|sms|data|blob|about|#)/i.test(raw.trim())) return whole;
        const next = rewriteAttrValue(attr, raw, baseUrl);
        if (next === raw) return whole;
        const quote = dq !== undefined ? '"' : sq !== undefined ? "'" : '';
        return `${pre}${attr}=${quote}${next}${quote}`;
      });
    }
    // inline style + отключаем SRI/crossorigin, которые ломаются на прокси
    out = out.replace(/\s(integrity|crossorigin)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    out = out.replace(/\sstyle\s*=\s*"([^"]*)"/gi, (m, css) => ` style="${rewriteCssText(css, baseUrl)}"`);
    out = out.replace(/\son(click|error|load|mouseover|submit)\s*=\s*("[^"]*"|'[^']*')/gi, '');
    return out;
  });
}

function rewriteCssText(css, baseUrl) {
  return String(css || '').replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, raw) => {
    const abs = absolutize(raw, baseUrl);
    if (!abs) return m;
    return `url("${PROXY_PREFIX}${sanitizeTarget(abs)}")`;
  });
}

function rewriteCss(css, baseUrl) {
  return String(css || '')
    .replace(/@import\s+(["'])([^"']+)\1/gi, (m, q, raw) => {
      const abs = absolutize(raw, baseUrl);
      return abs ? `@import ${q}${PROXY_PREFIX}${sanitizeTarget(abs)}${q}` : m;
    })
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, raw) => {
      const abs = absolutize(raw, baseUrl);
      if (!abs) return m;
      return `url("${PROXY_PREFIX}${sanitizeTarget(abs)}")`;
    });
}

/**
 * Базовый URL для <base>: «директория» страницы внутри прокси,
 * чтобы относительные ссылки, собранные в JS, резолвились в нужную папку сайта.
 */
function baseHref(finalUrl) {
  try {
    const dir = new URL('.', finalUrl).href;
    return PROXY_PREFIX + sanitizeTarget(dir);
  } catch {
    return PROXY_PREFIX;
  }
}

function headInjection({ finalUrl, origin, interceptor, images }) {
  const parts = [];
  parts.push('<base href="' + baseHref(finalUrl) + '">');
  parts.push(
    '<script>(function(){var T=' + js(finalUrl) + ';function send(t,p){try{parent.postMessage({__byazen:1,type:t,payload:p},"*")}catch(e){}}' +
      'send("url",T);' +
      'var el=document.querySelector("title");function rd(){send("title",document.title||"")}' +
      'if(el){new MutationObserver(rd).observe(el,{childList:true,subtree:true,characterData:true});}' +
      'setTimeout(rd,300);' +
      'if(navigator.serviceWorker){try{navigator.serviceWorker.register=function(){return Promise.reject(new Error("ByAzen: SW отключён"))}}catch(e){}}' +
      '})();</script>',
  );
  if (!images) {
    parts.push('<style>img{visibility:hidden}</style>');
  }
  if (interceptor) parts.push('<script>' + interceptor + '</script>');
  return parts.join('');
}

function rewriteHtml(html, { finalUrl, interceptor, images, origin }) {
  let doc = String(html);
  doc = doc.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '');
  doc = doc.replace(/<base[^>]*>/gi, '');
  doc = doc.replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, (m) => {
    const urlMatch = m.match(/url\s*=\s*['"]?([^'">]+)/i);
    const timeMatch = m.match(/content\s*=\s*["']?\s*(\d+)/i);
    if (!urlMatch) return '';
    const abs = absolutize(urlMatch[1], finalUrl);
    if (!abs) return '';
    const wait = Math.max(0, Number(timeMatch?.[1] || 0)) * 1000;
    return `<script>setTimeout(function(){parent.postMessage({__byazen:1,type:'navigate',payload:${js(abs)}},'*')},${wait})</script>`;
  });

  doc = doc.replace(/<style([\s\S]*?)<\/style>/gi, (m, attrs, _g) => {
    const open = m.slice(0, m.indexOf('>') + 1);
    const inner = m.slice(open.length, m.lastIndexOf('<'));
    return open + rewriteCss(inner, finalUrl) + '</style>';
  });

  doc = rewriteTags(doc, finalUrl);

  const inject = headInjection({ finalUrl, origin, interceptor, images });
  if (/<head[^>]*>/i.test(doc)) doc = doc.replace(/<head[^>]*>/i, (m) => m + inject);
  else if (/<html[^>]*>/i.test(doc)) doc = doc.replace(/<html[^>]*>/i, (m) => m + '<head>' + inject + '</head>');
  else doc = inject + doc;
  return doc;
}

/* ------------------------------------------------------------------ */
/* Обработчик /proxy/                                                   */
/* ------------------------------------------------------------------ */

function guessFilename(url, contentType = '') {
  const disp = /filename\*?=(?:UTF-8'')?["']?([^;"]+)/i.exec(contentType || '');
  if (disp?.[1]) return decodeURIComponent(disp[1].trim());
  try {
    const u = new URL(url);
    const last = u.pathname.split('/').filter(Boolean).pop();
    return last ? decodeURIComponent(last) : u.hostname;
  } catch {
    return 'download';
  }
}

export function errorPage({ target, code, message, hint }) {
  const safe = String(target || '').replace(/[<>&"]/g, '');
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>ByAzen — ошибка</title>
<style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07080a;color:#e7e9ee;
 font:400 15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif}
.card{max-width:640px;padding:36px 40px;border:1px solid rgba(255,255,255,.09);border-radius:18px;
 background:rgba(255,255,255,.02);box-shadow:0 30px 80px rgba(0,0,0,.6)}
h1{margin:0 0 6px;font-size:19px;font-weight:600;letter-spacing:.02em}
code{background:rgba(255,255,255,.07);padding:2px 6px;border-radius:6px;font-size:12.5px;word-break:break-all}
p{margin:12px 0 0;color:#a8afbc}
ul{margin:16px 0 0;padding-left:18px;color:#a8afbc}
</style></head><body><div class="card">
<h1>ByAzen не смог открыть страницу</h1>
<div><code>${safe}</code></div>
<p>${String(message || '').replace(/[<>&]/g, '')}</p>
<p>Код: <b>${String(code || 'ERR').replace(/[<>&]/g, '')}</b></p>
${hint ? `<ul><li>${String(hint).replace(/[<>&]/g, '')}</li></ul>` : ''}
<script>parent.postMessage({__byazen:1,type:'naverror',payload:{url:${js(target || '')},code:${js(String(code || ''))},message:${js(String(message || ''))}}},"*")</script>
</div></body></html>`;
}

export function createProxyHandler({ settings, jar, interceptor, log, onError }) {
  return async function handleProxy(req, res, { origin, target } = {}) {
    const started = Date.now();
    try {
      if (!target) throw new HttpError(400, 'NO_TARGET', 'Не указан адрес');
      const cfg = settings();
      const { res: up, finalUrl } = await fetchUpstream(target, {
        method: req.method === 'HEAD' ? 'HEAD' : req.method,
        settings: cfg,
        source: req.headers,
        jar,
      });

      const contentType = up.headers.get('content-type') || '';
      const isHtml = /text\/html|application\/xhtml\+xml/i.test(contentType);
      const isCss = /text\/css/i.test(contentType);
      const isText = isHtml || isCss || /javascript|json|xml|text\/plain/i.test(contentType);

      const outHeaders = { Vary: 'no-cache' };
      for (const [k, v] of up.headers.entries()) {
        if (HOP_BY_HOP.has(k.toLowerCase())) continue;
        outHeaders[k] = v;
      }
      outHeaders['cache-control'] = isHtml ? 'no-store' : 'private, max-age=300';

      if (isText && up.status < 400) {
        const body = await readCapped(up, MAX_TEXT);
        let text = body.toString('utf8');
        if (isHtml) text = rewriteHtml(text, { finalUrl, interceptor, images: cfg.images !== false, origin });
        else if (isCss) text = rewriteCss(text, finalUrl);
        else if (/javascript/i.test(contentType)) text = text.replace(/\/\/#\s*sourceMappingURL=.*$/gm, '');
        const buf = Buffer.from(text, 'utf8');
        outHeaders['content-type'] = contentType.split(';')[0] + '; charset=utf-8';
        outHeaders['content-length'] = buf.length;
        res.writeHead(up.status, normalizeHeaders(outHeaders));
        res.end(req.method === 'HEAD' ? undefined : buf);
        log?.('proxy', finalUrl, up.status, Date.now() - started, 'rewrite');
        return;
      }

      // бинарник / картинка / шрифт: стримим без буферизации
      const disposition = up.headers.get('content-disposition');
      const wantAttachment = !isText && !/text\/plain/i.test(contentType);
      if (wantAttachment && !disposition) {
        outHeaders['content-disposition'] = `attachment; filename="${guessFilename(finalUrl, contentType)}"`;
        log?.('download', finalUrl, up.status, Date.now() - started, guessFilename(finalUrl, contentType));
      }
      if (Number(outHeaders['content-length']) > MAX_BYTES) {
        throw new HttpError(413, 'TOO_LARGE', 'Файл больше 40 МБ — прокси его не тянет');
      }
      res.writeHead(up.status, normalizeHeaders(outHeaders));
      if (req.method === 'HEAD') return res.end();
      const reader = up.body?.getReader();
      if (!reader) return res.end();
      let sent = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        sent += value.length;
        if (sent > MAX_BYTES) {
          res.destroy();
          return;
        }
        res.write(Buffer.from(value));
      }
      res.end();
      log?.('proxy', finalUrl, up.status, Date.now() - started, 'stream');
    } catch (err) {
      onError?.(err);
      const status = err instanceof HttpError ? err.status : 500;
      const body = errorPage({
        target,
        code: err.code || 'ERR_PROXY',
        message: err.message || 'Неизвестная ошибка прокси',
        hint:
          status === 403
            ? 'ByAzen блокирует локальные, внутренние и приватные адреса.'
            : 'Попробуйте режим «Напрямую» или откройте сайт в новой системной вкладке.',
      });
      if (!res.headersSent) {
        res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      }
      res.end(body);
      log?.('proxy-error', target, status, Date.now() - started, err.code || 'ERR');
    }
  };
}

function normalizeHeaders(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (v === null || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

async function readCapped(response, cap) {
  const chunks = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (!reader) return Buffer.from(await response.arrayBuffer());
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) {
      await reader.cancel();
      throw new HttpError(413, 'DOC_TOO_LARGE', 'Страница слишком большая для переписывания');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export { rewriteHtml as _rewriteHtml, rewriteCss as _rewriteCss };
