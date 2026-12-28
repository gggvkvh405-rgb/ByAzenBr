/**
 * ByAzen · поведение «как у десктопного приложения».
 *
 * Нужно ТОЛЬКО когда сервер собран в единый exe (pkg делает `process.pkg`
 * истинным): тогда у процесса нет терминала, и приложение должно само
 *  - положить состояние и лог в папку пользователя,
  * - пережить «уже запущено / остановить / перезапустить»,
  * - открыть системный браузер.
 *
 * В обычном запуске (`node server.js`) этот модуль ничего не делает.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { isSea } from './embedded.js';

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';

export function isPackaged() {
  // pkg (process.pkg) больше не используется: единый exe собирается через Node SEA
  return Boolean(process.pkg) || isSea;
}

/** %LOCALAPPDATA%\ByAzen на Windows, ~/.local/share/ByAzen на Linux. */
export function stateDir() {
  if (process.env.BYAZEN_HOME) return process.env.BYAZEN_HOME;
  let base;
  if (IS_WIN) base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  else if (IS_MAC) base = path.join(os.homedir(), 'Library', 'Application Support');
  else base = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'ByAzen');
}

export function ensureStateDir() {
  const dir = stateDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* если не дали писать — приложение останется на пути рядом с exe */
  }
  return dir;
}

function file(dir, name) {
  return path.join(dir, name);
}

export function writeMarkers(dir, pid, port) {
  try {
    fs.writeFileSync(file(dir, 'server.pid'), `${pid}\n`);
    fs.writeFileSync(file(dir, 'server.port'), `${port}\n`);
  } catch {
    /* маркеры — это удобство, а не обязательное условие */
  }
}

export function removeMarkers(dir) {
  for (const name of ['server.pid', 'server.port']) {
    try {
      fs.unlinkSync(file(dir, name));
    } catch {
      /* уже нет */
    }
  }
}

/** pid живого экземпляра сервера (или 0). */
export function runningPid(dir) {
  let pid = 0;
  try {
    pid = parseInt(fs.readFileSync(file(dir, 'server.pid'), 'utf8'), 10);
  } catch {
    return 0;
  }
  if (!pid || pid <= 0 || pid === process.pid) return 0;
  try {
    process.kill(pid, 0); // проверка существования, сигнала не отправляем
    return pid;
  } catch {
    removeMarkers(dir);
    return 0;
  }
}

export function savedPort(dir) {
  try {
    return parseInt(fs.readFileSync(file(dir, 'server.port'), 'utf8'), 10) || 0;
  } catch {
    return 0;
  }
}

/** Остановить уже работающий экземпляр. true — если кого-то сняли. */
export function stopRunning(dir) {
  const pid = runningPid(dir);
  if (!pid) {
    removeMarkers(dir);
    return false;
  }
  try {
    process.kill(pid, IS_WIN ? 'SIGTERM' : 'SIGTERM');
  } catch {
    /* процесс мог уйти сам */
  }
  // на Windows SIGTERM = TerminateProcess, до graceful-обработчиков не доходит,
  // поэтому данные пишем заранее (store.flush при каждом изменении)
  removeMarkers(dir);
  return true;
}

/** Открыть ссылку в браузере по умолчанию (или ничего не сделать при ошибке). */
export function openBrowser(url) {
  const run = (cmd, args) => {
    try {
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
      // spawn падает асинхронно (ENOENT без xdg-open) — без this процесс умер бы
      child.on('error', (err) => console.log(`  не удалось открыть браузер: ${err.code || err.message}`));
      child.unref();
      return true;
    } catch {
      return false;
    }
  };
  if (IS_WIN) return run('cmd.exe', ['/c', 'start', '', url]);
  if (IS_MAC) return run('open', [url]);
  if (run('xdg-open', [url])) return true;
  return false;
}

/**
 * Пишем и в терминал, и в файл: у exe окно консоли есть, но пользователь
 * вполне может его закрыть, а разбирать «почему не открылось» потом по логу.
 */
export function teeConsole(dir) {
  const logFile = file(dir, 'server.log');
  let ok = false;
  try {
    fs.appendFileSync(logFile, `\n=== ByAzen ${new Date().toISOString()} (pid ${process.pid}) ===\n`);
    ok = true;
  } catch {
    return false;
  }
  if (!ok) return false;
  for (const name of ['log', 'info', 'warn', 'error']) {
    const original = console[name].bind(console);
    console[name] = (...args) => {
      original(...args);
      try {
        fs.appendFileSync(logFile, args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ') + '\n');
      } catch {
        /* лог не важнее работы браузера */
      }
    };
  }
  return true;
}

/** Заголовок окна/лога и понятная строка «как остановить». */
export function describePackaged(port, dir) {
  return [
    '',
    `  ByAzen запущен: http://localhost:${port}`,
    `  Данные и лог  : ${dir}`,
    IS_WIN
      ? '  Остановить    : ByAzen.exe --stop  (или Диспетчер задач → ByAzen.exe)'
      : '  Остановить    : byazen --stop',
    '',
  ].join('\n');
}
