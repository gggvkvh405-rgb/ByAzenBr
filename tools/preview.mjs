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

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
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
