#!/usr/bin/env node
/**
 * Генерирует sea-config.json для Node SEA (единый exe):
 *   main   — собранный бандл сервера (CJS)
 *   assets — все файлы public/ + package.json, они вшиваются в exe
 *
 * Использование:
 *   node build/standalone/sea-config.mjs <путь-к-бандлу> <куда-писать-конфиг>
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const main = path.resolve(process.argv[2] || 'byazen-bundle.cjs');
const target = path.resolve(process.argv[3] || 'build/tmp/sea-config.json');

if (!fs.existsSync(main)) {
  console.error(`нет бандла ${main} — сначала npm run bundle`);
  process.exit(1);
}

const assets = {};

function walk(relDir, keyPrefix) {
  const absDir = path.join(ROOT, relDir);
  if (!fs.existsSync(absDir)) return;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = path.posix.join(relDir.split(path.sep).join('/'), entry.name);
    if (entry.isDirectory()) {
      walk(rel, keyPrefix);
      continue;
    }
    if (/(^|\/)(\.DS_Store|Thumbs\.db)$/.test(rel)) continue;
    if (entry.name.endsWith('.map')) continue;
    assets[rel] = path.join(ROOT, rel);
  }
}

walk('public', 'public');
assets['package.json'] = path.join(ROOT, 'package.json');

const config = {
  main,
  output: path.resolve('build/tmp/sea-prep.blob'),
  assets,
  disableExperimentalSEAWarning: true,
};

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(config, null, 2));
const bytes = Object.values(assets).reduce((sum, p) => sum + fs.statSync(p).size, 0);
console.log(`sea-config: ${Object.keys(assets).length} ассетов, ${(bytes / 1024).toFixed(0)} КБ → ${path.relative(ROOT, target)}`);
