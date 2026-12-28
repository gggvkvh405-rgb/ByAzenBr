import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.pdf': 'application/pdf',
};

const IMMUTABLE = /^\/assets\/(icons|wallpapers|fonts)\//;

/**
 * Раздача статики из public/ с защитой от выхода за пределы каталога.
 * `assets` — опциональный источник файлов из снапшота единого exe
 * (server/lib/embedded.js); без него всё читается с диска как обычно.
 */
export function createStatic({ root, assets = null }) {
  const publicRoot = path.resolve(root, 'public');

  return function serveStatic(req, res, pathname) {
    let rel = decodeURIComponent(pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const filePath = path.resolve(publicRoot, '.' + rel);
    if (!filePath.startsWith(publicRoot + path.sep) && filePath !== publicRoot) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      return res.end('forbidden');
    }

    if (assets) {
      const key = path.relative(publicRoot, filePath).split(path.sep).join('/');
      const data = key ? assets.read(key) : null;
      if (!data) return false;
      const ext = '.' + (key.includes('.') ? key.slice(key.lastIndexOf('.') + 1) : '').toLowerCase();
      const etag = `W/"${data.length.toString(36)}-sea"`;
      const headers = {
        'content-type': MIME[ext] || 'application/octet-stream',
        etag,
        'cache-control': IMMUTABLE.test(rel) ? 'public, max-age=86400' : 'no-cache',
      };
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { etag });
        return res.end();
      }
      const range = req.headers.range;
      if (range && /^bytes=/.test(range) && /image|video|audio/.test(headers['content-type'])) {
        const [startStr, endStr] = range.replace('bytes=', '').split('-');
        const start = Number(startStr) || 0;
        const end = Math.min(data.length - 1, Number(endStr) || data.length - 1);
        if (start < end) {
          res.writeHead(206, {
            ...headers,
            'content-range': `bytes ${start}-${end}/${data.length}`,
            'accept-ranges': 'bytes',
            'content-length': end - start + 1,
          });
          return res.end(data.subarray(start, end + 1));
        }
      }
      res.writeHead(200, { ...headers, 'content-length': data.length });
      if (req.method === 'HEAD') return res.end();
      res.end(data);
      return true;
    }

    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return false;
    }
    if (stat.isDirectory()) return serveStatic(req, res, path.posix.join(rel, 'index.html'));

    const ext = path.extname(filePath).toLowerCase();
    const etag = `W/"${stat.size.toString(36)}-${stat.mtimeMs.toString(36)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, etag ? { etag } : {});
      return res.end();
    }
    const headers = {
      'content-type': MIME[ext] || 'application/octet-stream',
      etag,
      'cache-control': IMMUTABLE.test(rel) ? 'public, max-age=86400' : 'no-cache',
      'last-modified': stat.mtime.toUTCString(),
    };
    const range = req.headers.range;
    if (range && /^bytes=/.test(range) && /image|video|audio/.test(headers['content-type'])) {
      const [startStr, endStr] = range.replace('bytes=', '').split('-');
      const start = Number(startStr) || 0;
      const end = Math.min(stat.size - 1, Number(endStr) || stat.size - 1);
      if (start < end) {
        res.writeHead(206, {
          ...headers,
          'content-range': `bytes ${start}-${end}/${stat.size}`,
          'accept-ranges': 'bytes',
          'content-length': end - start + 1,
        });
        return fs.createReadStream(filePath, { start, end }).pipe(res);
      }
    }
    res.writeHead(200, { ...headers, 'content-length': stat.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
    return true;
  };
}
