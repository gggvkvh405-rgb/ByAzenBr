import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

/**
 * ByAzen ходит в интернет от имени сервера (режим «Прокси»). Node.js использует
 * собственный набор корневых сертификатов и НЕ читает системное хранилище, из-за чего
 * в корпоративных сетях и в песочницах (TLS-перехват) любой https-запрос падает с
 * UNABLE_TO_VERIFY_LEAF_SIGNATURE.
 *
 * Если NODE_EXTRA_CA_CERTS не задан вручную, находим системный bundle и перезапускаем
 * себя с ним — один раз, без копирования процессов.
 */
const CANDIDATES = [
  '/etc/ssl/certs/ca-certificates.crt', // Debian / Ubuntu
  '/etc/pki/tls/certs/ca-bundle.crt', // RHEL / Fedora / Arch
  '/etc/ssl/ca-bundle.pem', // openSUSE
  '/etc/ssl/cert.pem', // Alpine
  '/usr/local/share/certs/ca-root-nss.crt', // FreeBSD
  '/etc/keys/ssl/cert.pem', // NetBSD
  '/etc/ssl/cert.pem', // macOS
];

export function ensureSystemCa() {
  if (process.env.NODE_EXTRA_CA_CERTS || process.env.BYAZEN_CA_RELAUNCHED) return null;
  if (process.env.BYAZEN_NO_CA_PROBE) return null;
  const bundle = CANDIDATES.find((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
  if (!bundle) return null;

  const child = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_EXTRA_CA_CERTS: bundle,
      BYAZEN_CA_RELAUNCHED: '1',
    },
    cwd: process.cwd(),
  });
  process.exit(child.status ?? 0);
  return bundle;
}
