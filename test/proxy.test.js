import test from 'node:test';
import assert from 'node:assert/strict';
import { _rewriteHtml as rewriteHtml, _rewriteCss as rewriteCss, createCookieJar, proxySrc, parseTarget, errorPage } from '../server/lib/proxy.js';
import { stripTracking, normalizeUrl, domainOf } from '../server/lib/util.js';
import { isPrivateIp } from '../server/lib/ssrf.js';

const BASE = 'https://example.com/docs/index.html';
const opts = { finalUrl: BASE, images: true, origin: 'https://byazen.test' };

test('rewriteHtml переписывает ссылки всех видов', () => {
  const html = `<html><head><title>T</title></head><body>
    <a href="/about">about</a><a href="next.html">next</a><a href="https://cdn.other/x?a=1#f">ext</a>
    <a href="#anchor">anchor</a><a href="mailto:m@m.me">mail</a><a href="javascript:void(0)">js</a>
    <img src="/i.png" srcset="/l.png 1x, /h.png 2x">
    <link rel="stylesheet" href="/a.css">
    <form action="/search" method="get"><input name=q></form>
    <iframe src="/embed"></iframe>
  </body></html>`;
  const out = rewriteHtml(html, opts);
  assert.match(out, /href="\/proxy\/https:\/\/example.com\/about"/);
  assert.match(out, /href="\/proxy\/https:\/\/example.com\/docs\/next.html"/);
  assert.match(out, /href="\/proxy\/https:\/\/cdn.other\/x\?a=1"/);
  assert.match(out, /href="#anchor"/, 'якоря не трогаем');
  assert.match(out, /href="mailto:m@m.me"/, 'mailto не трогаем');
  assert.match(out, /href="javascript:void\(0\)"/, 'js-урлы не трогаем');
  assert.match(out, /src="\/proxy\/https:\/\/example.com\/i.png"/);
  assert.match(out, /srcset="\/proxy\/https:\/\/example.com\/l.png 1x, \/proxy\/https:\/\/example.com\/h.png 2x"/);
  assert.match(out, /<base href="\/proxy\/https:\/\/example.com\/docs\/">/);
  assert.match(out, /action="\/proxy\/https:\/\/example.com\/search"/);
  assert.ok(out.includes('__byazen'), 'внедрён перехватчик');
});

test('rewriteHtml чистит CSP-meta, SRI и inline-обработчики', () => {
  const html = `<html><head><meta http-equiv="Content-Security-Policy" content="frame-ancestors 'none'">
   </head><body><img src="/a.png" integrity="sha256-x" crossorigin="anonymous" onload="steal()"><style>.x{background:url(/bg.png)}</style></body></html>`;
  const out = rewriteHtml(html, opts);
  assert.doesNotMatch(out, /frame-ancestors/i);
  assert.doesNotMatch(out, /integrity=/i);
  assert.doesNotMatch(out, /crossorigin=/i);
  assert.doesNotMatch(out, /onload=/i);
  assert.match(out, /url\("\/proxy\/https:\/\/example.com\/bg.png"\)/);
});

test('meta refresh превращается в сообщение родителю', () => {
  const out = rewriteHtml('<html><head><meta http-equiv="refresh" content="3;url=/next"></head></html>', opts);
  assert.match(out, /setTimeout/);
  assert.match(out, /payload:"https:\/\/example.com\/next"/);
});

test('rewriteCss: @import и url()', () => {
  const css = rewriteCss('@import "theme.css"; .a{background:url(../img/x.svg)}', 'https://site.com/css/main.css');
  assert.match(css, /@import "\/proxy\/https:\/\/site.com\/css\/theme.css"/);
  assert.match(css, /url\("\/proxy\/https:\/\/site.com\/img\/x.svg"\)/);
});

test('parseTarget разбирает адрес из пути', () => {
  assert.equal(parseTarget('/proxy/https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(parseTarget('/proxy//cdn.example.com/x'), 'https://cdn.example.com/x');
  assert.equal(parseTarget('/proxy/github.com'), 'https://github.com'); // new URL() сам добавит слэш
  assert.equal(parseTarget('/nope'), null);
});

test('cookie jar: изоляция по доменам и путям', () => {
  const jar = createCookieJar();
  jar.setCookie(['sid=42; Path=/; HttpOnly', 'admin=1; Domain=evil.com; Path=/'], 'https://site.com/login');
  assert.equal(jar.cookieHeader('https://site.com/page'), 'sid=42');
  assert.equal(jar.cookieHeader('https://other.com/'), '');
  jar.setCookie(['gone=1; Max-Age=0; Path=/'], 'https://site.com/x');
  assert.equal(jar.cookieHeader('https://site.com/page'), 'sid=42');
});

test('errorPage экранирует ввод и сообщает родителю', () => {
  const evil = 'https://x/</script><img src=x onerror=alert(1)>';
  const page = errorPage({ target: evil, code: 'BLOCKED_HOST', message: 'нет доступа' });
  assert.ok(!page.includes('</script><img'), 'нельзя закрыть скрипт и внедрить тег');
  assert.match(page, /naverror/);
  assert.match(page, /\\u003c/);
});

test('утилиты: tracking-параметры, normalizeUrl, домены', () => {
  assert.equal(stripTracking('https://x.com/a?utm_source=nl&keep=1'), 'https://x.com/a?keep=1');
  assert.equal(normalizeUrl('example.com', { searchTemplate: 'https://d/?q={query}' }), 'https://example.com/');
  assert.equal(normalizeUrl('coffee recipe', { searchTemplate: 'https://d/?q={query}' }), 'https://d/?q=coffee%20recipe');
  assert.equal(domainOf('https://WWW.Example.com/x'), 'example.com');
});

test('ssrf: приватные адреса', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.9', '169.254.169.254', '172.16.5.5', '::1', 'fc00::1', 'fe80::2']) {
    assert.equal(isPrivateIp(ip), true, `${ip} должен быть приватным`);
  }
  for (const ip of ['8.8.8.8', '20.64.190.225', '2606:50c0:8002::154']) {
    assert.equal(isPrivateIp(ip), false, `${ip} публичный`);
  }
});

test('proxySrc держит фрагмент отдельно от адреса', () => {
  assert.equal(proxySrc('https://site.com/a#h1'), '/proxy/https://site.com/a#h1');
  assert.equal(proxySrc('https://site.com/a?q=1 2'), '/proxy/https://site.com/a?q=1%202');
});
