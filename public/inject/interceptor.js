/**
 * ByAzen · перехватчик кликов внутри проксируемой страницы.
 * Вшивается в <head> каждой HTML-страницы. Задача — любое действие на
 * странице превратить в сообщение родителю (postMessage), чтобы
 * приложение управляло вкладками, адресной строкой и историей.
 */
(function () {
  if (window.__byazenInterceptor) return;
  window.__byazenInterceptor = 1;

  var PREFIX = '/proxy/';

  function send(type, payload) {
    try {
      parent.postMessage({ __byazen: 1, type: type, payload: payload }, '*');
    } catch (e) {}
  }

  function resolve(raw) {
    if (!raw) return null;
    var v = String(raw).trim();
    if (!v || /^(javascript|mailto|tel|sms|blob|data|about|file):/i.test(v)) return null;
    try {
      return new URL(v, document.baseURI).href;
    } catch (e) {
      return null;
    }
  }

  /** app-url вида https://host/proxy/https://site/x -> https://site/x */
  function toTarget(appUrl) {
    if (!appUrl) return null;
    var i = appUrl.indexOf(PREFIX);
    if (i === -1) return null;
    return appUrl.slice(i + PREFIX.length);
  }

  function targetFor(raw) {
    return toTarget(resolve(raw));
  }

  document.addEventListener(
    'click',
    function (e) {
      if (e.defaultPrevented || e.button > 0) return;
      var el = e.target && e.target.closest ? e.target.closest('a,area') : null;
      if (!el) return;
      var href = el.getAttribute('href');
      if (href === null) return;
      var trimmed = String(href).trim();
      if (trimmed.charAt(0) === '#') {
        send('anchor', trimmed);
        return;
      }
      if (/^(javascript|mailto|tel|sms):/i.test(trimmed)) {
        send('toast', 'Ссылка ' + trimmed.slice(0, 28) + '… открыта бы была внешним приложением');
        return;
      }
      var target = targetFor(href);
      if (!target) return;
      e.preventDefault();
      var newTab = e.metaKey || e.ctrlKey || e.shiftKey || /_blank/i.test(el.target || '');
      send(newTab ? 'open' : 'navigate', target);
    },
    true,
  );

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.getAttribute) return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method === 'get') return; // браузер сам отправит на уже переписанный /proxy/... адрес
    e.preventDefault();
    send('post-blocked', targetFor(form.getAttribute('action')) || location.href);
  });

  var nativeOpen = window.open;
  window.open = function (url) {
    var target = url ? targetFor(url) : null;
    if (target) {
      send('open', target);
      return null;
    }
    try {
      return nativeOpen.call(window, url);
    } catch (e) {
      return null;
    }
  };

  window.addEventListener(
    'error',
    function (e) {
      if (e && e.message && /Refused|Content Security/i.test(e.message)) send('toast', 'Страница ограничена CSP');
    },
    true,
  );

  document.addEventListener('auxclick', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!el || e.button !== 1) return;
    var target = targetFor(el.getAttribute('href'));
    if (target) {
      e.preventDefault();
      send('open', target);
    }
  });

  send('ready', document.title || '');
})();
