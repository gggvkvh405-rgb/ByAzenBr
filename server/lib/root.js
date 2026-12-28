import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Каталог, откуда читаются public/ и package.json.
 * Три режима запуска:
 *   node server.js        — чистый ESM, есть import.meta.url
 *   собранный bundle.js   — esbuild выводит CJS, там есть __dirname
 *   единый ByAzen.exe     — pkg монтирует snapshot-путь в __dirname
 */
export function moduleRoot(callerUrl) {
  if (typeof __dirname === 'string' && __dirname) return __dirname;
  return path.dirname(fileURLToPath(callerUrl || import.meta.url));
}
