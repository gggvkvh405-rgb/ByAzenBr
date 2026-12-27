/** Интеграционный тест: реальный сервер, реальные HTTP-запросы. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3979 + (process.pid % 50);
const BASE = `http://127.0.0.1:${PORT}`;
let child = null;
let dataFile = null;

async function waitForPort(timeout = 9000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const open = await new Promise((resolve) => {
      const socket = net.connect(PORT, '127.0.0.1', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('error', () => resolve(false));
    });
    if (open) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('сервер не поднялся');
}

async function get(pathname) {
  const res = await fetch(BASE + pathname);
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: safeJson(text) };
}
async function send(method, pathname, body) {
  const res = await fetch(BASE + pathname, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: safeJson(text), text };
}
function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

test.before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byazen-api-'));
  dataFile = path.join(dir, 'store.json');
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', BYAZEN_DATA: dataFile, BYAZEN_QUIET: '1', BYAZEN_NO_CA_PROBE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (d) => process.stderr.write(`  [server] ${d}`));
  await waitForPort();
});

test.after(() => {
  child?.kill('SIGKILL');
});

test('статика: интерфейс и манифест отдаются', async () => {
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /<title>ByAzen<\/title>/);
  assert.match(home.text, /id="startInput"/);
  const manifest = await get('/manifest.webmanifest');
  assert.match(manifest.json.name, /ByAzen/);
  const icon = await get('/assets/icons/icon-192.png');
  assert.equal(icon.status, 200);
  const missing = await get('/api/nope');
  assert.equal(missing.status, 404);
});

test('health + config несут дефолты и каталоги', async () => {
  const health = await get('/api/health');
  assert.equal(health.json.ok, true);
  const cfg = await get('/api/config');
  assert.equal(cfg.json.defaultSettings.browser.engineMode, 'proxy');
  assert.ok(cfg.json.searchEngines.length >= 5);
  assert.ok(cfg.json.wallpapers.some((w) => w.id === 'manga-noir'));
  assert.equal(cfg.json.defaultTiles.length, 5);
});

test('API CRUD: история, закладки, вкладки, плитки, загрузки', async () => {
  const h = await send('POST', '/api/history', { url: 'https://one.dev/a', title: 'Один' });
  assert.equal(h.json.url, 'https://one.dev/a');
  await send('POST', '/api/history', { url: 'https://two.dev/b', title: 'Два' });
  const list = await get('/api/history?q=один');
  assert.equal(list.json.length, 1);

  const b = await send('POST', '/api/bookmarks', { url: 'https://one.dev/a', title: 'Один' });
  const patched = await send('PATCH', `/api/bookmarks/${b.json.id}`, { group: 'Работа' });
  assert.equal(patched.json.group, 'Работа');
  assert.equal((await get('/api/bookmarks')).json.length, 1);

  const tabs = await send('PUT', '/api/tabs', { tabs: [{ id: 't1', url: 'https://x.dev', stack: ['https://x.dev'], stackIndex: 0 }], activeTab: 't1' });
  assert.equal(tabs.json.tabs[0].url, 'https://x.dev');
  assert.equal((await get('/api/state')).json.activeTab, 't1');

  const tiles = await send('PUT', '/api/tiles', { tiles: [{ id: 'a', label: 'A', url: 'https://a.dev', icon: 'globe' }] });
  assert.equal(tiles.json.length, 1);

  const dl = await send('POST', '/api/downloads', { url: 'https://x.dev/f.zip', filename: 'f.zip', bytes: 2048 });
  assert.equal(dl.json.filename, 'f.zip');
  assert.equal((await get('/api/downloads')).json.length, 1);
  assert.equal((await send('DELETE', '/api/downloads/' + dl.json.id)).json.left, 0);
});

test('settings: частичное обновление не затирает остальное', async () => {
  const r = await send('PUT', '/api/settings', { ui: { theme: 'paper' }, browser: { searchEngine: 'bing' } });
  assert.equal(r.json.ui.theme, 'paper');
  assert.equal(r.json.browser.searchEngine, 'bing');
  assert.equal(r.json.browser.httpsFirst, true);
  assert.equal((await get('/api/state')).json.settings.ui.theme, 'paper');
});

test('подсказки и резолвер умной строки', async () => {
  const s = await get('/api/suggest?q=один');
  assert.ok(s.json.some((x) => x.url === 'https://one.dev/a'));
  const r = await get('/api/resolve?q=example.com');
  assert.equal(r.json.url, 'https://example.com/');
  assert.match(r.json.proxy, /^\/proxy\/https/);
  const q = await get('/api/resolve?q=просто поиск');
  assert.match(q.json.url, /bing|duckduckgo/);
});

test('SSRF: приватные и локальные адреса заблокированы', async () => {
  for (const target of ['http://127.0.0.1:3979/', 'https://169.254.169.254/latest/meta-data/', 'http://10.0.0.1/', 'http://[::1]/']) {
    const res = await get('/proxy/' + target);
    assert.ok([403, 502].includes(res.status), `${target} → ${res.status}`);
    assert.match(res.text, /ByAzen не смог открыть страницу|BLOCKED/);
  }
  const bad = await get('/proxy/ftp://example.com');
  assert.equal(bad.status, 400);
});

test('несуществующий хост даёт аккуратную страницу ошибки', async () => {
  const res = await get('/proxy/https://this-host-does-not-exist.byazen.test/');
  assert.ok([400, 502].includes(res.status));
  assert.match(res.text, /DNS_FAIL|UPSTREAM_FAIL/);
});

test('прокси сам регистрирует скачивание бинарника в список загрузок', async () => {
  await send('PUT', '/api/settings', { browser: { allowLocal: true } });
  const png = await fetch(`${BASE}/proxy/http://127.0.0.1:${PORT}/assets/icons/icon-512.png`);
  assert.equal(png.status, 200);
  assert.match(png.headers.get('content-disposition') || '', /attachment/);
  await new Promise((r) => setTimeout(r, 80));
  const list = await get('/api/downloads');
  assert.ok(list.json.some((d) => d.filename === 'icon-512.png'), 'запись о загрузке появилась');
  await send('PUT', '/api/settings', { browser: { allowLocal: false } });
  const blocked = await get(`/proxy/http://127.0.0.1:${PORT}/api/health`);
  assert.ok([403, 502].includes(blocked.status), 'после выключения локальный адрес снова закрыт');
});

test('данные пишутся на диск и переживают перезапуск сервера', async () => {
  const st = await get('/api/state');
  assert.equal(st.json.bookmarks.length, 1);
  await new Promise((r) => setTimeout(r, 250)); // дебаунс сохранения в сторе

  // graceful shutdown: SIGTERM → store.flushNow()
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await exited;

  assert.ok(fs.existsSync(dataFile), 'data/store.json записан на диск');
  const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(saved.bookmarks.length, 1);
  assert.equal(saved.history.length, 2);
  assert.equal(saved.settings.ui.theme, 'paper');
  assert.equal(saved.settings.browser.searchEngine, 'bing');
  assert.equal(saved.tiles.length, 1);

  // второй запуск на том же файле восстанавливает состояние
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', BYAZEN_DATA: dataFile, BYAZEN_QUIET: '1', BYAZEN_NO_CA_PROBE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (d) => process.stderr.write(`  [server] ${d}`));
  await waitForPort();
  const after = await get('/api/state');
  assert.equal(after.json.bookmarks[0].url, 'https://one.dev/a', 'закладки вернулись');
  assert.equal(after.json.tabs[0].url, 'https://x.dev', 'сессия вкладок вернулась');
  assert.equal(after.json.settings.ui.theme, 'paper', 'настройки вернулись');
});
