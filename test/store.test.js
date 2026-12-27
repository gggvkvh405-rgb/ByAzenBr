import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/lib/store.js';
import { mergeSettings, DEFAULT_SETTINGS } from '../server/lib/defaults.js';

function tmpStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byazen-'));
  return { file: path.join(dir, 'store.json'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('создаётся с дефолтной вкладкой и настройками', () => {
  const { file, cleanup } = tmpStore();
  const store = createStore(file);
  const s = store.all();
  assert.equal(s.tabs.length, 1);
  assert.equal(s.tabs[0].url, 'byazen://newtab');
  assert.equal(s.settings.browser.engineMode, 'proxy');
  assert.equal(s.tiles.length, 5, 'плитки как на макете');
  cleanup();
});

test('history: дедупликация, поиск, удаление, лимит', () => {
  const { file, cleanup } = tmpStore();
  const store = createStore(file);
  store.addHistory({ url: 'https://a.example/1', title: 'Первая' });
  store.addHistory({ url: 'https://b.example/2', title: 'Вторая страница' });
  store.addHistory({ url: 'https://a.example/1', title: 'Первая снова' });
  assert.equal(store.all().history.length, 2);
  assert.equal(store.all().history[0].url, 'https://a.example/1');
  assert.deepEqual(store.searchHistory('вторая').map((h) => h.url), ['https://b.example/2']);
  const id = store.all().history[1].id;
  store.removeHistory(id);
  assert.equal(store.all().history.length, 1);
  store.addHistory({ url: 'byazen://newtab', title: 'служебная' });
  assert.equal(store.all().history.length, 1, 'внутренние страницы в историю не пишутся');
  store.clearHistory();
  assert.equal(store.all().history.length, 0);
  cleanup();
});

test('bookmarks: add/update/remove и повторное добавление', () => {
  const { file, cleanup } = tmpStore();
  const store = createStore(file);
  const b = store.addBookmark({ url: 'https://x.dev', title: 'X' });
  assert.equal(store.hasBookmark('https://x.dev'), true);
  store.addBookmark({ url: 'https://x.dev', title: 'X обновлён' });
  assert.equal(store.all().bookmarks.length, 1);
  store.updateBookmark(b.id, { group: 'Работа' });
  assert.equal(store.all().bookmarks[0].group, 'Работа');
  store.removeBookmark(b.id);
  assert.equal(store.all().bookmarks.length, 0);
  assert.throws(() => store.addBookmark({ title: 'без url' }));
  cleanup();
});

test('tabs: нормализация и ограничение стека', () => {
  const { file, cleanup } = tmpStore();
  const store = createStore(file);
  store.setTabs([{ url: 'https://one.dev', stack: Array.from({ length: 90 }, (_, i) => `u${i}`), stackIndex: 99 }], 'tab_x');
  const tabs = store.all().tabs;
  assert.equal(tabs.length, 1);
  assert.ok(tabs[0].stack.length <= 60);
  assert.ok(tabs[0].stackIndex < tabs[0].stack.length);
  assert.ok(tabs[0].id);
  cleanup();
});

test('settings: глубокое слияние сохраняет соседние поля', () => {
  const { file, cleanup } = tmpStore();
  const store = createStore(file);
  store.settings({ browser: { searchEngine: 'bing' } });
  const s = store.all().settings;
  assert.equal(s.browser.searchEngine, 'bing');
  assert.equal(s.browser.httpsFirst, true, 'остальные поля не потерялись');
  assert.equal(s.ui.theme, 'midnight');
  cleanup();
});

test('mergeSettings добавляет недостающие секции из базы', () => {
  const merged = mergeSettings(DEFAULT_SETTINGS, { ui: { theme: 'paper' }, brandNew: { a: 1 } });
  assert.equal(merged.ui.theme, 'paper');
  assert.equal(merged.ui.clock24, true);
  assert.equal(merged.brandNew.a, 1);
});

test('wipe и восстановление из файла', () => {
  const { file, cleanup } = tmpStore();
  const store = createStore(file);
  store.addHistory({ url: 'https://keep.dev', title: 'K' });
  store.addBookmark({ url: 'https://keep.dev', title: 'K' });
  store.addDownload({ url: 'https://keep.dev/f.zip', filename: 'f.zip', bytes: 12 });
  assert.equal(store.all().downloads.length, 1);
  store.wipe('history');
  assert.equal(store.all().history.length, 0);
  assert.equal(store.all().bookmarks.length, 1);
  store.flushNow();
  const reopened = createStore(file);
  assert.equal(reopened.all().bookmarks.length, 1, 'данные дожили до перезапуска');
  assert.equal(reopened.all().settings.browser.searchEngine, 'duckduckgo');
  store.wipe('all');
  assert.equal(store.all().bookmarks.length, 0);
  cleanup();
});
