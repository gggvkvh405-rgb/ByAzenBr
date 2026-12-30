#!/usr/bin/env node
/** Zero-dependency static preview of the ByAzen renderer (no Electron needed).
 *  node tools/preview.mjs [port]  →  http://localhost:4173 */
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

let relaxedDispatcher = null;
async function proxyFetch(target, opts) {
  try {
    return await fetch(target, opts);
  } catch (err) {
    const code = err && err.cause && err.cause.code;
    const tlsErr = code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' || code === 'SELF_SIGNED_CERT_IN_CHAIN' || code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || code === 'unable to verify the first certificate';
    if (!tlsErr || process.env.BYAZEN_PREVIEW_STRICT_TLS === '1') throw err;
    if (!relaxedDispatcher) {
      const { Agent } = await import('undici');
      relaxedDispatcher = new Agent({ connect: { rejectUnauthorized: false } });
      console.warn('[preview] Upstream TLS certificate could not be verified; retrying with relaxed TLS (preview only). Set BYAZEN_PREVIEW_STRICT_TLS=1 to disable.');
    }
    return fetch(target, { ...opts, dispatcher: relaxedDispatcher });
  }
}

const PROXY_STRIP_HEADERS = new Set([
  'x-frame-options', 'content-security-policy', 'content-disposition',
  'content-length', 'transfer-encoding', 'connection', 'keep-alive',
]);

async function handleProxy(req, res, url) {
  const target = url.searchParams.get('url') || '';
  if (!/^https?:\/\//i.test(target)) { res.writeHead(400, { 'content-type': 'text/plain' }).end('Missing url'); return; }
  try {
    const upstream = await proxyFetch(target, {
      redirect: 'follow',
      headers: {
        'user-agent': req.headers['user-agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
        'accept': req.headers.accept || '*/*',
        'accept-language': req.headers['accept-language'] || 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(25000),
    });
    const headers = {};
    for (const [k, v] of upstream.headers) {
      if (!PROXY_STRIP_HEADERS.has(k.toLowerCase())) headers[k] = v;
    }
    const cookies = typeof upstream.headers.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : (upstream.headers.get('set-cookie') ? [upstream.headers.get('set-cookie')] : []);
    if (cookies.length) {
      headers['set-cookie'] = cookies.map((c) => c.replace(/;\s*Domain=[^;]*/i, '').replace(/;\s*Secure(?=;|$)/i, ''));
    }
    headers['access-control-allow-origin'] = '*';
    const ct = upstream.headers.get('content-type') || '';
    if (ct.includes('text/html')) {
      let html = await upstream.text();
      const finalUrl = upstream.url;
      if (!/<base\s/i.test(html)) {
        if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => `${m}<base href="${finalUrl}">`);
        else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, (m) => `${m}<head><base href="${finalUrl}"></head>`);
        else html = `<base href="${finalUrl}">` + html;
      }
      res.writeHead(upstream.status, headers);
      res.end(html);
      return;
    }
    res.writeHead(upstream.status, headers);
    if (upstream.body) {
      for await (const chunk of upstream.body) res.write(chunk);
    }
    res.end();
  } catch (err) {
    res.writeHead(502, { 'content-type': 'text/plain' }).end(`Proxy error: ${err && err.message ? err.message : err}`);
  }
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/proxy') { handleProxy(req, res, url); return; }
  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(302, { location: '/src/renderer/index.html' }).end(); return;
  }
  const filePath = join(ROOT, normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(ROOT + sep)) { res.writeHead(403).end('Forbidden'); return; }
  try {
    if (statSync(filePath).isDirectory()) throw new Error('dir');
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
  res.writeHead(200, {
    'content-type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-store', 'access-control-allow-origin': '*',
  });
  createReadStream(filePath).pipe(res);
}).listen(PORT, '0.0.0.0', () => console.log(`ByAzen preview → http://localhost:${PORT}`));
