#!/usr/bin/env node
/**
 * ByAzen · сервер
 * ---------------------------------------------------------------
 * Zero-dependency Node.js (>=18.17). Поднимает:
 *   /                 — интерфейс браузера (public/)
 *   /proxy/<url>      — движок просмотра страниц
 *   /api/*            — вкладки, история, закладки, загрузки, настройки
 *
 * Запуск:  node server.js            (http://localhost:3000)
 * Порт:    PORT=8080 node server.js
 */
import http from 'node:http';
import path from 'node:path';
import { ensureSystemCa } from './server/lib/ca.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createStatic } from './server/lib/static.js';
import { createStore } from './server/lib/store.js';
import { createProxyHandler, createCookieJar, proxySrc, PROXY_PREFIX } from './server/lib/proxy.js';
import { fetchMeta } from './server/lib/meta.js';
import { readArticle } from './server/lib/reader.js';
import { assertSafeTarget } from './server/lib/ssrf.js';
import { ACCENTS, DEFAULT_SETTINGS, DEFAULT_TILES, POPULAR_SITES, SEARCH_ENGINES, THEMES, WALLPAPERS } from './server/lib/defaults.js';
import { HttpError, domainOf, json, normalizeUrl, rateLimiter, readJson, send } from './server/lib/util.js';
import { moduleRoot } from './server/lib/root.js';
import { isSea, publicAssets, read as readEmbedded, has as hasEmbedded } from './server/lib/embedded.js';
import {
  isPackaged, ensureStateDir, teeConsole, runningPid, savedPort, stopRunning,
  writeMarkers, removeMarkers, openBrowser, describePackaged,
} from './server/lib/desktop.js';

/**
 * Простейший разбор ключей командной строки (нужен лаунчеру ByAzen.exe,
 * который передаёт порт и папку данных аргументами, а не переменными окружения):
 *   node server.js --port=3000 --data="%LOCALAPPDATA%/ByAzen/store.json" --quiet
 */
function parseArgs(list) {
  const out = {};
  for (const raw of list || []) {
    const arg = String(raw).trim();
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    // --no-open -> noOpen, --port=8080 -> port
    const key = name.replace(/-+([a-z])/g, (_, c) => c.toUpperCase());
    const value = eq === -1 ? true : arg.slice(eq + 1).replace(/^"|"$/g, '');
    if (key) out[key] = value;
  }
  return out;
}

const ARGS = parseArgs(process.argv.slice(2));

/* ------------------------------------------------------------------ */
/* Режим «единый exe»: ByAzen.exe собран pkg'ом, Node уже внутри       */
/* ------------------------------------------------------------------ */

// В exe нет смысла лезть в системное хранилище сертификатов: у Node свой bundle,
// а перезапуск себя самого (как делает ca.js) только породил бы дубликат.
if (isPackaged()) process.env.BYAZEN_NO_CA_PROBE = '1';

// --stop / --restart обрабатываются до всего остального
if (ARGS.stop || ARGS.restart) {
  const dir = ensureStateDir();
  const was = stopRunning(dir);
  console.log(was ? '  ByAzen: сервер остановлен' : '  ByAzen: работающий сервер не найден');
  if (ARGS.stop) process.exit(0);
}

if (isPackaged()) {
  teeConsole(ensureStateDir());
  // уже открыто? тогда не плодим второй процесс, а просто показываем страницу
  if (!ARGS.restart && !ARGS.new) {
    const dir = ensureStateDir();
    const pid = runningPid(dir);
    const port = savedPort(dir);
    if (pid && port) {
      console.log(`  ByAzen уже запущен (pid ${pid}) → http://localhost:${port}`);
      if (!ARGS.noOpen) openBrowser(`http://localhost:${port}`);
      process.exit(0);
    }
  }
}

ensureSystemCa(); // системные root-сертификаты до первого сетевого запроса

/** файл рядом с проектом: из снапшота exe, если он есть, иначе с диска */
function readLocal(...parts) {
  const rel = parts.join('/');
  const embedded = readEmbedded(rel);
  if (embedded) return embedded;
  return fs.readFileSync(path.join(ROOT, ...parts));
}

function existsLocal(...parts) {
  const rel = parts.join('/');
  if (isSea) return hasEmbedded(rel);
  return fs.existsSync(path.join(ROOT, ...parts));
}

const ROOT = moduleRoot(import.meta.url);
const PACKAGED = isPackaged();
const STATE_DIR = PACKAGED ? ensureStateDir() : null;
const PORT = Number(ARGS.port || process.env.PORT || 3000);
// В едином exe сервер нужен только своему браузеру: слушаем loopback, чтобы
// Windows Firewall не поднимал вопросов, а соседи по сети не видели наш прокси.
const HOST = ARGS.host || process.env.HOST || (PACKAGED ? '127.0.0.1' : '0.0.0.0');
const VERSION = JSON.parse(readLocal('package.json').toString('utf8')).version;
const STARTED = Date.now();

const DATA_FILE = ARGS.data || process.env.BYAZEN_DATA
  || (PACKAGED ? path.join(STATE_DIR, 'store.json') : path.join(ROOT, 'data', 'store.json'));
if (ARGS.quiet) process.env.BYAZEN_QUIET = '1';
const store = createStore(DATA_FILE);
const jar = createCookieJar();
const serveStatic = createStatic({ root: ROOT, assets: isSea ? publicAssets : null });
const allowProxy = rateLimiter({ perMinute: Number(process.env.BYAZEN_RPM || 240) });

const interceptor = readLocal('public', 'inject', 'interceptor.js').toString('utf8').replace(/<\/script>/gi, '<\\/script>');
const handleProxy = createProxyHandler({
  settings: () => store.all().settings.browser || {},
  jar,
  interceptor,
  log: (kind, url, status, ms, note) => {
    if (kind === 'download' && url) {
      // панель загрузок перечитывает /api/downloads при открытии — push не нужен
      store.addDownload({ url, filename: note || 'download', mime: '', status: status < 400 ? 'done' : 'failed' });
    }
    if (process.env.BYAZEN_QUIET) return;
    console.log(`  ${kind.padEnd(11)} ${String(status)} ${String(ms).padStart(5)}ms  ${note || ''} ${shorten(url)}`);
  },
});

function shorten(value) {
  const s = String(value || '').replace(/^https?:\/\//, '');
  return s.length > 90 ? s.slice(0, 87) + '…' : s;
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

function engineTemplate(settings) {
  const id = settings?.browser?.searchEngine || 'duckduckgo';
  return (SEARCH_ENGINES.find((e) => e.id === id) || SEARCH_ENGINES[0]).template;
}

async function suggest(q, settings) {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return [];
  const state = store.all();
  const out = [];
  const seen = new Set();
  const push = (type, text, url, extra = {}) => {
    const key = type + '|' + url;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ type, text, url, ...extra });
  };

  for (const b of state.bookmarks) {
    if ((b.title || '').toLowerCase().includes(needle) || b.url.toLowerCase().includes(needle)) push('bookmark', b.title || b.url, b.url, { note: 'Закладка' });
  }
  for (const p of POPULAR_SITES) {
    if (p.host.includes(needle) || p.label.toLowerCase().includes(needle)) push('site', p.label, 'https://' + p.host, { note: 'Популярное' });
  }
  for (const t of state.history.slice(0, 400)) {
    if (out.length > 14) break;
    if ((t.title || '').toLowerCase().includes(needle) || t.url.toLowerCase().includes(needle)) push('history', t.title || t.url, t.url, { note: 'История' });
  }
  if (needle.includes(' ') || needle.length >= 2) {
    push('search', needle, engineTemplate(settings).replace('{query}', encodeURIComponent(needle)), { note: settings?.browser?.searchEngine || 'duckduckgo' });
  }

  // автодополнение от DuckDuckGo (если включено и сеть доступна)
  if (settings?.browser?.searchSuggestions !== false && /^[a-zа-я0-9 .!-]{2,}$/i.test(needle)) {
    try {
      const res = await fetch(`https://duckduckgo.com/ac/?q=${encodeURIComponent(needle)}&kl=ru-ru`, {
        headers: { 'user-agent': 'Mozilla/5.0 ByAzen/' + VERSION },
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) {
        const list = await res.json();
        for (const item of (Array.isArray(list) ? list : []).slice(0, 5)) {
          const phrase = item?.phrase || item?.s;
          if (phrase) push('search', phrase, engineTemplate(settings).replace('{query}', encodeURIComponent(phrase)), { note: 'Поиск' });
        }
      }
    } catch {
      /* сеть недоступна — тихо продолжаем с локальными подсказками */
    }
  }
  return out.slice(0, 10);
}

async function handleApi(req, res, url, origin) {
  const state = store.all();
  const p = url.pathname;
  const method = req.method;

  if (method !== 'GET') {
    const originHeader = req.headers.origin;
    if (originHeader && new URL(originHeader).host !== req.headers.host) {
      throw new HttpError(403, 'BAD_ORIGIN');
    }
  }

  if (p === '/api/health') {
    return json(res, 200, {
      ok: true,
      name: 'ByAzen',
      version: VERSION,
      uptime: Math.round((Date.now() - STARTED) / 1000),
      cookies: jar.count(),
      history: state.history.length,
      bookmarks: state.bookmarks.length,
      tabs: state.tabs.length,
    });
  }

  if (p === '/api/config') {
    return json(res, 200, {
      version: VERSION,
      searchEngines: SEARCH_ENGINES,
      wallpapers: WALLPAPERS,
      themes: THEMES,
      accents: ACCENTS,
      popular: POPULAR_SITES,
      defaultTiles: DEFAULT_TILES,
      defaultSettings: DEFAULT_SETTINGS,
      proxyPrefix: PROXY_PREFIX,
    });
  }

  if (p === '/api/state') {
    return json(res, 200, {
      version: VERSION,
      settings: state.settings,
      tiles: state.tiles,
      tabs: state.tabs,
      activeTab: state.activeTab,
      bookmarks: state.bookmarks,
      downloads: state.downloads,
      history: state.history.slice(0, 300),
      historyCount: state.history.length,
      savedAt: state.savedAt,
    });
  }

  if (p === '/api/settings') {
    if (method === 'PUT' || method === 'POST') return json(res, 200, store.settings(await readJson(req)));
    return json(res, 200, state.settings);
  }

  if (p === '/api/tabs') {
    if (method === 'PUT' || method === 'POST') {
      const body = await readJson(req);
      return json(res, 200, store.setTabs(body.tabs, body.activeTab));
    }
    return json(res, 200, { tabs: state.tabs, activeTab: state.activeTab });
  }

  if (p === '/api/tiles') {
    if (method === 'PUT' || method === 'POST') return json(res, 200, store.setTiles((await readJson(req)).tiles));
    return json(res, 200, state.tiles);
  }

  if (p === '/api/history') {
    if (method === 'POST') {
      return json(res, 200, store.addHistory(await readJson(req)));
    }
    if (method === 'DELETE') {
      store.clearHistory();
      jar.clear();
      return json(res, 200, { ok: true });
    }
    return json(res, 200, store.searchHistory(url.searchParams.get('q'), Number(url.searchParams.get('limit') || 200)));
  }

  if (p.startsWith('/api/history/')) {
    if (method === 'DELETE') return json(res, 200, { left: store.removeHistory(p.split('/')[3]) });
  }

  if (p === '/api/bookmarks') {
    if (method === 'POST') return json(res, 200, store.addBookmark(await readJson(req)));
    if (method === 'DELETE') {
      store.wipe('bookmarks');
      return json(res, 200, { ok: true });
    }
    return json(res, 200, store.all().bookmarks);
  }

  if (p.startsWith('/api/bookmarks/')) {
    const bid = p.split('/')[3];
    if (method === 'PATCH' || method === 'PUT') return json(res, 200, store.updateBookmark(bid, await readJson(req)));
    if (method === 'DELETE') return json(res, 200, { left: store.removeBookmark(bid) });
  }

  if (p === '/api/downloads') {
    if (method === 'POST') return json(res, 200, store.addDownload(await readJson(req)));
    if (method === 'DELETE') {
      store.clearDownloads();
      return json(res, 200, { ok: true });
    }
    return json(res, 200, state.downloads);
  }

  if (p.startsWith('/api/downloads/')) {
    if (method === 'DELETE') return json(res, 200, { left: store.removeDownload(p.split('/')[3]) });
  }

  if (p === '/api/suggest' && method === 'GET') {
    return json(res, 200, await suggest(url.searchParams.get('q'), state.settings));
  }

  if (p === '/api/meta' && method === 'GET') {
    const target = url.searchParams.get('url');
    await assertSafeTarget(target, { allowLocal: state.settings.browser?.allowLocal === true });
    const meta = await fetchMeta(target, { settings: state.settings.browser, jar });
    return json(res, 200, meta);
  }

  if (p === '/api/reader' && method === 'GET') {
    const target = url.searchParams.get('url');
    await assertSafeTarget(target, { allowLocal: state.settings.browser?.allowLocal === true });
    return json(res, 200, await readArticle(target, { settings: state.settings.browser, jar }));
  }

  if (p === '/api/resolve' && method === 'GET') {
    const q = url.searchParams.get('q') || '';
    const resolved = normalizeUrl(q, {
      searchTemplate: engineTemplate(state.settings),
      httpsFirst: state.settings.browser?.httpsFirst !== false,
    });
    return json(res, 200, { input: q, url: resolved, proxy: resolved && resolved.startsWith('http') ? proxySrc(resolved) : null });
  }

  if (p === '/api/cookies' && method === 'DELETE') {
    jar.clear();
    return json(res, 200, { ok: true, cookies: 0 });
  }

  if (p === '/api/wipe' && method === 'POST') {
    const body = await readJson(req);
    if (body.cookies) jar.clear();
    return json(res, 200, store.wipe(body.what || 'all'));
  }

  throw new HttpError(404, 'NO_ROUTE', 'Нет такого API-метода');
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return send(res, 400, 'bad request');
  }
  const origin = `http://${req.headers.host || `localhost:${PORT}`}`;
  const p = url.pathname;

  res.setHeader('x-powered-by', `ByAzen/${VERSION}`);

  try {
    if (p === '/proxy' || p.startsWith(PROXY_PREFIX)) {
      if (!allowProxy(req.socket.remoteAddress || 'anon')) {
        return send(res, 429, 'Слишком много запросов к прокси. Подождите минуту.', {
          'content-type': 'text/plain; charset=utf-8',
          'retry-after': '30',
        });
      }
      const target = req.url.slice(req.url.indexOf(PROXY_PREFIX) + PROXY_PREFIX.length);
      return await handleProxy(req, res, { origin, target });
    }

    if (p.startsWith('/api/')) return await handleApi(req, res, url, origin);

    if (p === '/favicon.ico' && !existsLocal('public', 'favicon.ico')) {
      res.writeHead(302, { location: '/assets/icons/favicon.ico' });
      return res.end();
    }

    if (serveStatic(req, res, p)) {
      if (!process.env.BYAZEN_QUIET && !p.startsWith('/assets/')) {
        console.log(`  static      ${res.statusCode} ${String(Date.now() - started).padStart(5)}ms  ${shorten(p)}`);
      }
      return;
    }

    if (!path.extname(p) && !p.startsWith('/api/')) return serveStatic(req, res, '/index.html');

    return send(res, 404, notFound(p), { 'content-type': 'text/html; charset=utf-8' });
  } catch (err) {
    if (res.headersSent) return res.end();
    const status = err instanceof HttpError ? err.status : 500;
    if (p.startsWith('/api/')) return json(res, status, { error: err.code || 'ERR', message: err.message });
    return send(res, status, notFound(p, err), { 'content-type': 'text/html; charset=utf-8' });
  }
});

function notFound(p, err) {
  return `<!doctype html><meta charset="utf-8"><title>ByAzen · 404</title>
<body style="margin:0;background:#07080a;color:#e7e9ee;font:400 15px/1.7 system-ui;display:grid;place-items:center;min-height:100vh">
<div style="text-align:center"><div style="font-size:56px;font-weight:200;letter-spacing:.2em">BYAZEN</div>
<p>Страница <code style="background:#15171b;padding:3px 8px;border-radius:6px">${shorten(p)}</code> не найдена${err ? `: ${err.message}` : ''}.</p>
<p><a style="color:#9db8d8" href="/">Вернуться на стартовую</a></p></div>`;
}

function banner(port) {
  console.log(`
  BYAZEN ${VERSION} · браузер запущен
  ------------------------------------------------
  Интерфейс : ${`http://localhost:${port}`}
  Прокси    : ${`http://localhost:${port}${PROXY_PREFIX}<url>`}
  Данные    : ${DATA_FILE}
  Node      : ${process.version}
  ------------------------------------------------
  Ctrl+C — остановить.`);
}

/** Порт мог быть занят (второй запуск, другое приложение) — пробуем следующий. */
function listen(port, retries) {
  server.once('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && retries > 0) {
      console.log(`  порт ${port} занят — пробую ${port + 1}`);
      listen(port + 1, retries - 1);
      return;
    }
    console.error('  ByAzen не смог запуститься:', err && err.message);
    process.exit(1);
  });
  server.listen(port, HOST, () => {
    ACTIVE_PORT = port;
    banner(port);
    if (PACKAGED) {
      writeMarkers(STATE_DIR, process.pid, port);
      console.log(describePackaged(port, STATE_DIR));
      if (!ARGS.noOpen) openBrowser(`http://localhost:${port}`);
    }
  });
}

let ACTIVE_PORT = PORT;
listen(PORT, 20);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (PACKAGED) removeMarkers(STATE_DIR);
    store.flushNow();
    console.log('\n  Данные сохранены. До встречи. (ByAzen остановлен)');
    process.exit(0);
  });
}
