/**
 * Ключи командной строки сервера — их передаёт Windows-лаунчер (ByAzen.exe):
 *   node server.js --port=4111 --data=<file> --quiet
 * плюс проверка, что занятый порт не роняет сервер (автопереезд на следующий).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'server.js');
const BASE_PORT = 4111 + (process.pid % 41);

const kids = [];
let dir = null;

function spawnServer(port, dataFile, extra = []) {
  const child = spawn(process.execPath, [SERVER, `--port=${port}`, `--data=${dataFile}`, '--quiet', ...extra], {
    env: { ...process.env, HOST: '127.0.0.1', BYAZEN_NO_CA_PROBE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  kids.push(child);
  return child;
}

function portOpen(port, timeout = 1200) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1', () => {
      socket.destroy();
      resolve(true);
    });
    socket.setTimeout(timeout);
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => resolve(false));
  });
}

async function waitPort(port, timeout = 9000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await portOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

/** какой порт из диапазона реально отвечает */
async function findAlive(from, count = 8, timeout = 9000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (let p = from; p < from + count; p++) {
      if (await portOpen(p, 400)) return p;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return 0;
}

async function health(port) {
  const res = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(res.status, 200);
  return res.json();
}

test.before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byazen-args-'));
});

test.after(() => {
  for (const child of kids) {
    try {
      child.kill('SIGKILL');
    } catch {
      /* уже мёртв */
    }
  }
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('ключ --data кладёт состояние по указанному пути', async () => {
  const dataFile = path.join(dir, 'nested', 'store.json');
  const child = spawnServer(BASE_PORT, dataFile);
  assert.ok(await waitPort(BASE_PORT), 'сервер не поднялся на указанном порту');

  const info = await health(BASE_PORT);
  assert.equal(info.ok, true);

  await send('POST', BASE_PORT, '/api/settings', { theme: 'light' });
  // запись дебаунсится — ждём flush
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline && !fs.existsSync(dataFile)) {
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(fs.existsSync(dataFile), '--data не создал файл состояния');

  child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 400));
  const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(saved.settings.theme, 'light');
});

test('занятый порт — сервер переезжает на следующий и остаётся жив', async () => {
  const first = spawnServer(BASE_PORT + 100, path.join(dir, 'a.json'));
  assert.ok(await waitPort(BASE_PORT + 100));

  const second = spawnServer(BASE_PORT + 100, path.join(dir, 'b.json'));
  const alive = await findAlive(BASE_PORT + 101, 6);
  assert.ok(alive > BASE_PORT + 100, 'второй экземпляр не нашёл свободный порт');
  assert.equal((await health(alive)).ok, true);
  assert.notEqual(alive, BASE_PORT + 100, 'оба сервера не могут висеть на одном порту');

  second.kill('SIGKILL');
  first.kill('SIGKILL');
});

test('--quiet и обычный запуск не ломают API', async () => {
  const child = spawnServer(BASE_PORT + 200, path.join(dir, 'c.json'));
  assert.ok(await waitPort(BASE_PORT + 200));
  const res = await fetch(`http://127.0.0.1:${BASE_PORT + 200}/api/config`);
  assert.equal(res.status, 200);
  const cfg = await res.json();
  assert.ok(cfg.defaultSettings && Array.isArray(cfg.wallpapers), '/api/config вернул неожиданную структуру');
  assert.ok(cfg.proxyPrefix.includes('/proxy/'), 'в конфиге нет префикса прокси');
  child.kill('SIGKILL');
});

async function send(method, port, pathname, body) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
