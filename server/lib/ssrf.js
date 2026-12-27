import net from 'node:net';
import dns from 'node:dns/promises';
import { HttpError } from './util.js';

const BLOCKED_HOSTS = new Set(['localhost', 'ip6-localhost', 'ip6-loopback', 'metadata.google.internal', 'local']);

const BLOCKED_SUFFIXES = [
  '.localhost', '.local', '.localdomain', '.internal', '.intranet', '.home.arpa',
  '.svc', '.cluster.local', '.lan', '.corp',
];

export function isPrivateIp(ip) {
  const kind = net.isIP(ip);
  if (!kind) return true;
  if (kind === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && (b === 0 || b === 168)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (v === '::' || v === '::1') return true;
  const mapped = v.match(/^::ffff:(.+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  if (/^f[cd]/.test(v)) return true; // fc00::/7 unique local
  if (/^fe[89ab]/.test(v)) return true; // fe80::/10 link-local
  if (/^2002:/.test(v)) return false;
  return false;
}

/**
 * Проверяет, что URL безопасен для запроса с сервера: только http(s), никаких
 * приватных адресов, loopback, link-local и облачных метаданных.
 */
export async function assertSafeTarget(rawUrl, { allowLocal = false } = {}) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new HttpError(400, 'BAD_URL', 'Некорректный адрес');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HttpError(400, 'BAD_SCHEME', `Схема ${url.protocol} не поддерживается`);
  }
  if (url.username || url.password) {
    throw new HttpError(400, 'CREDENTIALS_IN_URL', 'Логин/пароль в адресе запрещены');
  }
  let host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host) throw new HttpError(400, 'BAD_URL', 'Пустой хост');

  if (allowLocal) return url;

  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new HttpError(403, 'BLOCKED_HOST', 'Локальные и внутренние хосты закрыты для прокси');
  }

  const addrs = [];
  if (net.isIP(host)) addrs.push(host);
  else {
    let records = [];
    try {
      records = await dns.lookup(host, { all: true, verbatim: true });
    } catch {
      throw new HttpError(502, 'DNS_FAIL', `Не найден хост ${host}`);
    }
    records.forEach((r) => addrs.push(r.address));
  }
  if (!addrs.length) throw new HttpError(502, 'DNS_FAIL', `Нет адресов у ${host}`);
  if (addrs.some((a) => isPrivateIp(a))) {
    throw new HttpError(403, 'BLOCKED_IP', 'Хост указывает на приватный адрес');
  }
  return url;
}
