/**
 * Метаданные страницы для вкладок и закладок: <title>, favicon, description, OG-картинка.
 */
import { fetchUpstream, PROXY_PREFIX, sanitizeTarget } from './proxy.js';
import { decodeEntities } from './reader.js';

function pick(head, patterns) {
  for (const re of patterns) {
    const m = re.exec(head);
    if (m) {
      const val = m[1] || m[2];
      if (val) return decodeEntities(val).trim();
    }
  }
  return '';
}

function proxyHref(href, baseUrl) {
  try {
    const abs = new URL(href, baseUrl).href;
    if (!/^https?:/.test(abs) || /(^|\s)(svg|data):/i.test(abs)) return '';
    if (/^data:/i.test(abs)) return abs;
    return PROXY_PREFIX + sanitizeTarget(abs);
  } catch {
    return '';
  }
}

export async function fetchMeta(target, { settings = {}, jar } = {}) {
  const out = { url: target, title: '', description: '', favicon: '', image: '', siteName: '', status: 0 };
  const { res, finalUrl } = await fetchUpstream(target, {
    settings,
    jar,
    source: { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
  });
  out.url = finalUrl;
  out.status = res.status;
  const type = res.headers.get('content-type') || '';
  if (!/html|xml/i.test(type)) {
    out.title = finalUrl.split('/').pop() || finalUrl;
    out.favicon = proxyHref('/favicon.ico', finalUrl);
    return out;
  }
  const chunk = (await res.text()).slice(0, 220_000);
  const head = (/<head[\s\S]*?<\/head>/i.exec(chunk) || [chunk])[0];

  out.title = pick(head, [
    /<title[^>]*>([\s\S]*?)<\/title>/i,
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i,
    /<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)/i,
    /<h1[^>]*>([\s\S]*?)<\/h1>/i,
  ]);
  out.description = pick(head, [
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i,
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i,
  ]).slice(0, 300);
  out.siteName = pick(head, [/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i]);
  const img = pick(head, [/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i]);
  out.image = img ? proxyHref(img, finalUrl) : '';

  const icon = pick(head, [
    /<link[^>]+rel=["'](?:shortcut )?icon["'][^>]+href=["']([^"']+)/i,
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["'](?:shortcut )?icon["']/i,
    /<link[^>]+rel=["']apple-touch-icon["'][^>]+href=["']([^"']+)/i,
    /<link[^>]+rel=["']mask-icon["'][^>]+href=["']([^"']+)/i,
  ]);
  out.favicon = icon ? proxyHref(icon, finalUrl) || proxyHref('/favicon.ico', finalUrl) : proxyHref('/favicon.ico', finalUrl);
  if (!out.title) out.title = finalUrl.replace(/^https?:\/\//, '');
  return out;
}
