import { createRequire } from 'node:module';

/**
 * Встроенные ресурсы единого exe (Node SEA).
 *
 * Когда ByAzen собран в один файл (postject вшивает снапшот в node.exe),
 * папки public/ на диске нет — файлы лежат внутри самого exe и читаются через
 * `node:sea`. Обычный запуск (`node server.js`) этот модуль полностью выключен.
 */
let sea = null;
try {
  // require('node:sea') появился в Node 20.6; на 18 его нет — тихо выходим
  sea = createRequire(typeof __filename === 'string' ? __filename : import.meta.url)('node:sea');
} catch {
  sea = null;
}

export const isSea = Boolean(sea && typeof sea.isSea === 'function' && sea.isSea());

let keySet = null;

function keys() {
  if (keySet) return keySet;
  keySet = new Set();
  if (isSea && typeof sea.getAssetKeys === 'function') {
    for (const k of sea.getAssetKeys()) keySet.add(k);
  }
  return keySet;
}

function norm(rel) {
  return String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

/** Есть ли ресурс внутри exe. */
export function has(rel) {
  if (!isSea) return false;
  return keys().has(norm(rel));
}

/** Содержимое ресурса (Buffer) или null. */
export function read(rel) {
  if (!isSea) return null;
  const key = norm(rel);
  if (!keys().has(key)) return null;
  try {
    const raw = typeof sea.getRawAsset === 'function' ? sea.getRawAsset(key) : null;
    if (raw) return Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    const text = sea.getAsset(key);
    return text == null ? null : Buffer.from(String(text), 'utf8');
  } catch {
    return null;
  }
}

/** Картинка для createStatic: чтение public/ из снапшота exe. */
export const publicAssets = {
  read(relFromPublic) {
    return read(`public/${norm(relFromPublic)}`);
  },
  has(relFromPublic) {
    return has(`public/${norm(relFromPublic)}`);
  },
};

export function embeddedSummary() {
  if (!isSea) return null;
  const list = [...keys()];
  return { count: list.length, sample: list.slice(0, 6) };
}
