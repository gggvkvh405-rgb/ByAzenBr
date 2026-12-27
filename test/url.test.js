import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveInput, proxySrc, targetFromFrameUrl, looksLikeDownload, internalPage, isInternal, prettyUrl, sanitizeTarget, looksLikeUrl } from '../public/js/url.js';

const DDG = 'https://duckduckgo.com/?q={query}';

test('resolveInput: различает адрес и поисковый запрос', () => {
  assert.equal(resolveInput('github.com', { template: DDG }), 'https://github.com/');
  assert.equal(resolveInput('https://example.com/a?b=1', { template: DDG }), 'https://example.com/a?b=1');
  assert.equal(resolveInput('привет мир', { template: DDG }), 'https://duckduckgo.com/?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82%20%D0%BC%D0%B8%D1%80');
  assert.equal(resolveInput('localhost:3000/x', { template: DDG, httpsFirst: true }), 'http://localhost:3000/x');
  assert.equal(resolveInput('not a url at all', { template: DDG }).startsWith('https://duckduckgo.com/?q='), true);
});

test('resolveInput: bang-команды и owner/repo', () => {
  assert.equal(resolveInput('!gh byazen', { template: DDG }), 'https://github.com/search?q=byazen');
  assert.equal(resolveInput('!yt music', { template: DDG }), 'https://www.youtube.com/results?search_query=music');
  assert.equal(resolveInput('torvalds/linux', { template: DDG }), 'https://github.com/torvalds/linux');
});

test('resolveInput: HTTPS-first не трогает http-порты и localhost', () => {
  assert.equal(resolveInput('http://127.0.0.1:8080', { template: DDG, httpsFirst: true }), 'http://127.0.0.1:8080/');
});

test('proxySrc / targetFromFrameUrl: круговой преобразование', () => {
  const src = proxySrc('https://example.com/path?q=a b#sec');
  assert.equal(src, '/proxy/https://example.com/path%3Fq=a%20b#sec'.replace('%3F', '?'));
  assert.equal(targetFromFrameUrl('https://host/proxy/https://example.com/x'), 'https://example.com/x');
  assert.equal(targetFromFrameUrl('https://host/other'), null);
});

test('sanitizeTarget вырезает опасные символы', () => {
  assert.equal(sanitizeTarget('https://x.com/"a"'), 'https://x.com/%22a%22');
  assert.equal(sanitizeTarget('https://x.com/a b'), 'https://x.com/a%20b');
  assert.equal(sanitizeTarget('https://x.com/a#frag'), 'https://x.com/a');
});

test('looksLikeDownload ловит файлы', () => {
  assert.equal(looksLikeDownload('https://site.com/files/archive.zip'), true);
  assert.equal(looksLikeDownload('https://site.com/doc.pdf'), true);
  assert.equal(looksLikeDownload('https://site.com/article'), false);
  assert.equal(looksLikeDownload('https://site.com/f?download=1'), true);
});

test('внутренние страницы byazen://', () => {
  assert.equal(isInternal('byazen://newtab'), true);
  assert.equal(internalPage('byazen://reader?url=https%3A%2F%2Fx.dev').page, 'reader');
  assert.equal(internalPage('byazen://reader?url=https%3A%2F%2Fx.dev').params.get('url'), 'https://x.dev');
  assert.equal(internalPage('byazen://нет-такого').page, 'newtab');
});

test('looksLikeUrl и prettyUrl', () => {
  assert.equal(looksLikeUrl('example.com'), true);
  assert.equal(looksLikeUrl('два слова'), false);
  assert.equal(prettyUrl('https://www.example.com/x'), 'www.example.com/x');
  assert.equal(prettyUrl('byazen://newtab'), 'byazen://newtab');
});
