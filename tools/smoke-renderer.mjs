/**
 * Smoke test for the ByAzen UI without Electron.
 *
 * Loads src/renderer/index.html + app.js in jsdom with a fake preload bridge,
 * then opens every internal page and clicks the new rendering controls, so a
 * typo or a broken reference fails here instead of in the packaged browser.
 *
 *   node tools/smoke-renderer.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const root = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');

const errors = [];
process.on('unhandledRejection', (reason) => errors.push(`unhandled rejection: ${reason && reason.message ? reason.message : reason}`));
process.on('uncaughtException', (error) => errors.push(`uncaught: ${error && error.message ? error.message : error}`));
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => errors.push(`jsdomError: ${error.message}`));
virtualConsole.on('error', (...args) => errors.push(`console.error: ${args.join(' ')}`));

const state = { settings: {}, bookmarks: [], history: [], tabs: [], reading: [], searchHistory: [] };
const relaunches = [];
let aiChatCalls = 0;
let copies = 0;
let disabledAll = 0;
state.extensions = Array.from({ length: 19 }, (_unused, index) => ({ id: `ext-${index}`, name: `Extension ${index}`, enabled: true }));

const bridge = new Proxy({}, {
  get(_target, area) {
    if (area === 'isElectron') return true;
    if (area === 'isGuest') return false; // must not be truthy: save() would skip persistence
    if (area === 'platform') return 'win32';
    if (area === 'versions') return { electron: '45.0.0', chrome: '138.0.0', node: '22.0.0' };
    if (area === 'state') {
      return {
        read: async () => state,
        write: async (next) => { if (next && next.settings) state.settings = next.settings; return true; },
        onChanged: () => () => {},
      };
    }
    if (area === 'page') return { paintCheck: async () => ({ blank: false, dominant: 0.4 }), reportBlank: async () => true };
    if (area === 'extensions') {
      return {
        list: async () => (disabledAll ? state.extensions.map((ext) => ({ ...ext, enabled: false })) : state.extensions),
        disableAll: async () => { disabledAll += 1; state.extensions = state.extensions.map((ext) => ({ ...ext, enabled: false })); return { ok: true, count: 19 }; },
        onChanged: () => () => {},
        setEnabled: async () => ({ ok: true }),
      };
    }
    if (area === 'render') return { onRecover: () => () => {} };
    if (area === 'ai') {
      // A model server that is running but out of reach for detect(), plus a
      // scripted answer that asks the browser to do something.
      return {
        detect: async () => null,
        models: async () => null,
        chat: async (payload) => {
          aiChatCalls += 1;
          const messages = (payload && payload.messages) || [];
          // What the person actually asked — not the "Tool result: …" turns.
          const humans = messages.filter((item) => item.role === 'user' && !/^Tool result/i.test(String(item.content || '')));
          const said = humans.length ? String(humans[humans.length - 1].content || '') : '';
          const hasToolResult = messages.some((item) => item.role === 'tool' || /^Tool result/i.test(String(item.content || '')));
          if (/ютуб/.test(said)) {
            if (hasToolResult) return { ok: true, local: true, message: { role: 'assistant', content: 'Открыл YouTube.', toolCalls: [] } };
            return { ok: true, local: true, message: { role: 'assistant', content: '', toolCalls: [{ id: 'call_1', name: 'open_url', args: { url: 'https://youtube.example/feed' } }] } };
          }
          if (/действие/.test(said)) {
            if (hasToolResult) return { ok: true, local: true, message: { role: 'assistant', content: 'Готово, открыл.', toolCalls: [] } };
            return { ok: true, local: true, message: { role: 'assistant', content: 'Открываю: {"action":"open_url","args":{"url":"https://news.example/today"}}', toolCalls: [] } };
          }
          if (/молча/.test(said)) {
            if (hasToolResult) return { ok: true, local: true, message: { role: 'assistant', content: '', toolCalls: [] } };
            return { ok: true, local: true, message: { role: 'assistant', content: '', toolCalls: [{ id: 'call_x', name: 'list_tabs', args: {} }] } };
          }
          return { ok: true, local: true, message: { role: 'assistant', content: 'Здравствуйте! Чем помочь?', toolCalls: [] } };
        },
        transcribe: async () => ({ ok: true, text: 'открой ютуб' }),
        endpoints: async () => ({ chat: [], stt: [] }),
      };
    }
    if (area === 'app') {
      return {
        info: async () => ({ version: '2.4.4', electron: '45.0.0', chrome: '138.0.0' }),
        renderInfo: async () => ({ renderMode: 'auto', safeMode: false, softwareRendering: false, hardwareAcceleration: true, chrome: '138.0.0', gpu: { gpu_compositing: 'enabled' } }),
        relaunch: async (options) => { relaunches.push(options); return true; },
        copyDiagnostics: async () => { copies += 1; return true; },
        quit: async () => true,
        metrics: async () => [],
        storage: async () => ({ total: 0, cache: 0 }),
        clearData: async () => true,
        killProcess: async () => true,
      };
    }
    // Everything else (downloads, permissions, extensions, links, search, ...)
    // resolves to a harmless value; list-like calls get an empty array.
    return new Proxy(() => {}, {
      get: (_t, name) => async () => (String(name).includes('list') ? [] : null),
      apply: () => async () => null,
    });
  },
});

const dom = new JSDOM(html, {
  url: 'file:///byazen/src/renderer/index.html',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole,
});
const { window } = dom;
window.byazen = bridge;
// Electron is not here, so there is no <webview> to wait for at boot.
window.__byazenNoWebviewWait = true;
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
window.ResizeObserver = window.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
window.requestAnimationFrame = window.requestAnimationFrame || ((fn) => setTimeout(() => fn(Date.now()), 0));

const script = window.document.createElement('script');
script.textContent = appJs;
window.document.body.appendChild(script);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const click = (selector) => {
  const el = window.document.querySelector(selector);
  if (!el) throw new Error(`missing element ${selector}`);
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return el;
};

const checks = [];
const check = (name, fn) => {
  try {
    fn();
    checks.push(`ok   ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    errors.push(`${name}: ${error.message}`);
  }
};

await wait(150);

check('start page rendered', () => {
  if (!window.document.querySelector('.newtab')) throw new Error('no .newtab');
});

click('#sideSettings');
await wait(120);

check('settings page rendered', () => {
  if (!window.document.querySelector('#setRenderMode')) throw new Error('no graphics mode select');
  if (!window.document.querySelector('#setSafeMode')) throw new Error('no safe mode switch');
  if (!window.document.querySelector('#restartApp')) throw new Error('no restart button');
  if (!window.document.querySelector('#copyReport')) throw new Error('no copy diagnostics button');
  if (!window.document.querySelector('#renderHint')) throw new Error('no renderer status line');
});

check('renderer status filled in', () => {
  const hint = window.document.querySelector('#renderHint').textContent || '';
  if (!/Chromium/.test(hint)) throw new Error(`status line stayed empty: "${hint}"`);
  if (!/auto/.test(hint)) throw new Error(`graphics mode missing from status line: "${hint}"`);
});

check('graphics mode defaults to auto', () => {
  const select = window.document.querySelector('#setRenderMode');
  if (select.value !== 'auto') throw new Error(`default is ${select.value}`);
  if (select.options.length !== 3) throw new Error(`expected 3 modes, got ${select.options.length}`);
});

const renderSelect = window.document.querySelector('#setRenderMode');
renderSelect.value = 'compat';
renderSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
await wait(400); // state writes are debounced by 250 ms
check('graphics mode can be switched to compatibility', () => {
  if (state.settings.renderMode !== 'compat') throw new Error(`saved ${JSON.stringify(state.settings.renderMode)}`);
});

check('safe mode switch toggles', () => {
  const sw = click('#setSafeMode');
  if (!sw.classList.contains('on')) throw new Error('switch did not turn on');
});

check('restart button asks the main process for the chosen modes', () => {
  click('#restartApp');
  const last = relaunches[relaunches.length - 1];
  if (!last || last.renderMode !== 'compat' || last.safeMode !== true) {
    throw new Error(`relaunch got ${JSON.stringify(last)}`);
  }
});

check('settings show which surface draws pages and how fast the UI runs', async () => {
  await wait(80);
  const live = window.document.querySelector('#renderLive');
  if (!live) throw new Error('no live surface line');
  const text = live.textContent || '';
  if (!/fps/i.test(text)) throw new Error(`no frame rate in "${text}"`);
  if (!/webview|iframe|browser/i.test(text)) throw new Error(`no page surface in "${text}"`);
});

check('pages can be restarted without the Chromium sandbox', () => {
  click('#toggleGuestSandbox');
  const last = relaunches[relaunches.length - 1];
  if (!last || last.guestSandbox !== false) throw new Error(`relaunch got ${JSON.stringify(last)}`);
});

check('diagnostics can be copied from settings', async () => {
  click('#copyReport');
});

check('a profile full of extensions raises a warning', () => {
  const row = window.document.querySelector('#extWarningRow');
  if (!row) throw new Error('no extension warning row');
  if (row.hidden) throw new Error('warning row is hidden with 19 extensions');
  const hint = window.document.querySelector('#extWarningHint').textContent || '';
  if (!hint.includes('19')) throw new Error(`count missing from hint: "${hint}"`);
});

await (async () => {
  click('#disableAllExt');
  await wait(250);
})();

check('one click turns every extension off', () => {
  if (disabledAll < 1) throw new Error('disableAll was never called');
  const row = window.document.querySelector('#extWarningRow');
  if (!row.hidden) throw new Error('warning row should disappear once everything is off');
});

const otherPages = ['#sideBookmarks', '#sideHistory', '#sideDownloads'];
for (const selector of otherPages) {
  const before = errors.length;
  check(`page ${selector} opens`, () => {
    click(selector);
  });
  await wait(60);
  if (errors.length > before) checks.push(`FAIL page ${selector} produced errors`);
}

await wait(150);

check('copy diagnostics reached the main process', () => {
  if (copies < 1) throw new Error('copyDiagnostics was never called');
});

/* --------------------------------------------------------- page surfaces */
// jsdom refuses a custom element name without a dash (`webview` is only legal in
// Electron, where `allowGuestViewElementDefinition` lifts that rule), so the
// upgrade path cannot be exercised here — it is covered by the size checks below
// and by the field report that made 2.4.9 necessary.
check('a site tab falls back to a frame when <webview> is missing', () => {
  window.navigateInput('https://example.com/');
  if (!window.document.querySelector('.web-frame')) throw new Error('no frame fallback for a site tab');
});

check('the fallback tells the user instead of showing a white page', () => {
  const warn = window.document.querySelector('.web-frame-warn');
  if (!warn) throw new Error('no fallback warning above the frame');
  if (!warn.textContent.trim()) throw new Error('fallback warning is empty');
});

/* --------------------------------------------- guest size ("site cut off") */
// A <webview> paints into the viewport from its width/height attributes, which
// default to 300x150. Stale attributes mean the page draws into a small box and
// the rest of the element stays white: header visible, everything below blank.
const fakeGuest = (box) => {
  const attrs = {};
  return {
    attrs,
    reloads: 0,
    style: { removeProperty() {} },
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    setAttribute: (name, value) => { attrs[name] = String(value); },
    getBoundingClientRect: () => ({ x: 0, y: 0, top: 0, left: 0, right: box.w, bottom: box.h, width: box.w, height: box.h }),
    executeJavaScript: async () => [box.w, box.guestH],
    reload() { this.reloads += 1; },
  };
};

check('a webview is sized from its own box', () => {
  const wv = fakeGuest({ w: 1200, h: 800, guestH: 800 });
  window.syncWebviewSize({ wv });
  if (wv.attrs.width !== '1200' || wv.attrs.height !== '800') {
    throw new Error(`size attributes are ${wv.attrs.width}x${wv.attrs.height}`);
  }
});

check('resizing re-applies the guest size', () => {
  const wv = fakeGuest({ w: 1200, h: 800, guestH: 800 });
  const tab = { wv };
  window.syncWebviewSize(tab);
  wv.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 900, bottom: 600, width: 900, height: 600 });
  window.syncWebviewSize(tab);
  if (wv.attrs.width !== '900' || wv.attrs.height !== '600') {
    throw new Error(`after resize: ${wv.attrs.width}x${wv.attrs.height}`);
  }
});

check('the guest frame is forced to fill its host', () => {
  const host = window.document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const iframe = window.document.createElement('iframe'); // Electron's internal guest frame
  root.appendChild(iframe);
  if (!window.ensureGuestFillsHost({ shadowRoot: root })) throw new Error('no style injected');
  const style = root.querySelector('style[data-byazen-guest]');
  if (!style) throw new Error('missing guest style');
  if (!/height:\s*100%/.test(style.textContent)) throw new Error('guest frame height not forced');
  window.ensureGuestFillsHost({ shadowRoot: root }); // idempotent
  if (root.querySelectorAll('style[data-byazen-guest]').length !== 1) throw new Error('style injected twice');
});

check('a guest that kept the default viewport is repaired once', async () => {
  // Guest reports 150px of viewport while the element is 800px tall.
  const wv = fakeGuest({ w: 1200, h: 800, guestH: 150 });
  const tab = { wv, kind: 'web', url: 'https://cut-off.example/' };
  window.verifyGuestViewport(tab);
  await wait(1400); // second probe after 600 ms, repair after another 300 ms
  // No tab element here, so the rebuild falls back to a plain reload.
  if (wv.reloads !== 1) throw new Error(`expected one repair reload, got ${wv.reloads}`);
  const hud = window.document.querySelector('#surfaceHud');
  if (!hud || hud.hidden) throw new Error('the cut-off surface was not reported on screen');
  if (!/guest 1200x150/.test(hud.textContent)) throw new Error(`badge says "${hud.textContent}"`);
  window.verifyGuestViewport(tab); // same URL: must not repair in a loop
  await wait(1400);
  if (wv.reloads !== 1) throw new Error(`second check reloaded again (${wv.reloads})`);
});

/* ------------------------------------------- Google sign-in rejection card */
check('the Google rejection page is recognised, and only it', () => {
  const yes = [
    'https://accounts.google.com/v3/signin/rejected?rrk=1',
    'https://accounts.google.com/signin/rejected',
    'https://accounts.youtube.com/v3/signin/rejected',
  ];
  for (const url of yes) if (!window.isGoogleSignInRejection(url)) throw new Error(`missed ${url}`);
  const no = [
    'https://accounts.google.com/v3/signin/identifier',
    'https://accounts.google.com/',
    'https://evil.test/v3/signin/rejected',
    'https://accounts.google.com.evil.test/v3/signin/rejected',
    'not a url',
  ];
  for (const url of no) if (window.isGoogleSignInRejection(url)) throw new Error(`wrongly matched ${url}`);
});

/* ------------------------------------------------------- local AI assistant */
await wait(60);
click('#sideAssistant');
await wait(250);

check('the assistant panel opens from the sidebar', () => {
  const panel = window.document.querySelector('#aiPanel');
  if (!panel) throw new Error('no #aiPanel');
  if (panel.hidden) throw new Error('panel stayed hidden');
});

check('the assistant says what it is doing, even with no server running', () => {
  const text = (window.document.querySelector('#aiStatus') || {}).textContent || '';
  if (!text.trim()) throw new Error('empty status line');
});

check('with no local model it offers the download links instead of guessing', () => {
  const buttons = [...window.document.querySelectorAll('#aiActions button')].map((b) => b.textContent.trim());
  if (buttons.length < 2) throw new Error(`only ${buttons.length} action(s)`);
  if (!buttons.some((label) => /Ollama|LM Studio/i.test(label))) throw new Error(`unexpected actions: ${buttons.join(', ')}`);
});

check('the composer has a mic, a text field and a send button', () => {
  for (const selector of ['#aiMic', '#aiInput', '#aiSend']) {
    if (!window.document.querySelector(selector)) throw new Error(`missing ${selector}`);
  }
  // the icons are painted by wireAssistant(), so an unwired panel shows blanks
  if (!window.document.querySelector('#aiMic').innerHTML.trim()) throw new Error('mic button has no icon');
  if (!window.document.querySelector('#aiSend').innerHTML.trim()) throw new Error('send button has no icon');
});

check('an unconfigured assistant says where to pick the model', () => {
  const hint = (window.document.querySelector('#aiHint') || {}).textContent || '';
  if (!/Settings|Настройк|Einstellungen/i.test(hint)) throw new Error(`hint was: ${hint}`);
});

click('#aiMic');
await wait(80);
await window.aiSendText('привет').catch(() => {});
check('without a model it says so instead of hanging', () => {
  const messages = [...window.document.querySelectorAll('#aiLog .ai-msg')].map((el) => el.textContent);
  if (!messages.some((line) => /Settings|Настройк|Einstellungen/i.test(line))) throw new Error(messages.join(' | '));
});

check('the mic explains itself when there is no microphone', () => {
  const messages = [...window.document.querySelectorAll('#aiLog .ai-msg.error')].map((el) => el.textContent);
  if (!messages.length) throw new Error('nothing was reported');
  if (!/Microphone|микрофон|Mikrofon/i.test(messages[0])) throw new Error(messages[0]);
});

check('the panel closes from its own button', () => {
  click('#aiClose');
  const panel = window.document.querySelector('#aiPanel');
  if (!panel.hidden) throw new Error('panel stayed open');
});

check('Ctrl+Shift+A opens the assistant', () => {
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', ctrlKey: true, shiftKey: true, bubbles: true }));
  const panel = window.document.querySelector('#aiPanel');
  if (panel.hidden) throw new Error('shortcut did nothing');
  click('#aiClose');
});

const aiOpened = await window.aiExecuteTool('open_url', { url: 'https://byazen.test/assistant' }).catch((error) => `threw: ${error.message}`);
check('the assistant opens a page in the current tab', () => {
  if (!/opened https:\/\/byazen\.test\/assistant/.test(String(aiOpened))) throw new Error(String(aiOpened));
});

const aiTabs = await window.aiExecuteTool('list_tabs').catch((error) => `threw: ${error.message}`);
check('the assistant can list the open tabs', () => {
  if (!/byazen\.test\/assistant/.test(String(aiTabs))) throw new Error(String(aiTabs));
});

const aiUnknown = await window.aiExecuteTool('format_disk', {}).catch((error) => `threw: ${error.message}`);
check('an unknown action is refused, not executed', () => {
  if (!/unknown|not allowed|unsupported|threw/i.test(String(aiUnknown))) throw new Error(String(aiUnknown));
});

check('settings can point the assistant at a local server', () => {
  click('#sideSettings');
  const endpoint = window.document.querySelector('#setAiEndpoint');
  if (!endpoint) throw new Error('no endpoint field');
  if (!window.document.querySelector('#aiDetectApi')) throw new Error('no detect button');
  if (!window.document.querySelector('#setAiStt')) throw new Error('no speech-to-text field');
  if (!window.document.querySelector('#aiCfgStatus')) throw new Error('no assistant status line');
});

/* -------------------------------------- a whole voice-style turn, end to end */
click('#sideSettings');
await wait(80);
const aiEndpointField = window.document.querySelector('#setAiEndpoint');
aiEndpointField.value = 'http://127.0.0.1:11434/v1';
aiEndpointField.dispatchEvent(new window.Event('change', { bubbles: true }));
const aiModelField = window.document.querySelector('#setAiModel');
aiModelField.innerHTML = '<option value="llama3.1">llama3.1</option>';
aiModelField.value = 'llama3.1';
aiModelField.dispatchEvent(new window.Event('change', { bubbles: true }));
await wait(80);

check('the settings page keeps the chosen server', () => {
  const field = window.document.querySelector('#setAiEndpoint');
  if (!field || field.value !== 'http://127.0.0.1:11434/v1') throw new Error(`field is ${field && field.value}`);
  const status = (window.document.querySelector('#aiCfgStatus') || {}).textContent || '';
  if (!status.trim()) throw new Error('status line went blank');
});

check('diagnostics name the server and the model', () => {
  const line = window.aiDiagnosticsLine();
  if (!/127\.0\.0\.1/.test(line) || !/llama3\.1/.test(line)) throw new Error(line);
});

await window.aiSendText('открой ютуб').catch(() => {});

check('a spoken sentence becomes an answered turn', () => {
  const messages = [...window.document.querySelectorAll('#aiLog .ai-msg')].map((el) => el.textContent);
  if (!messages.includes('открой ютуб')) throw new Error('the request was not logged');
  if (!messages.some((line) => /Открыл YouTube/.test(line))) throw new Error(messages.join(' | '));
});

check("the model's action was executed in the browser", () => {
  const messages = [...window.document.querySelectorAll('#aiLog .ai-msg.tool')].map((el) => el.textContent);
  if (!messages.some((line) => /open_url/.test(line) && /youtube\.example/.test(line))) throw new Error(messages.join(' | '));
});

const aiTabsAfter = await window.aiExecuteTool('list_tabs').catch((error) => `threw: ${error.message}`);
check('the page really moved, not just the chat log', () => {
  if (!/youtube\.example/.test(String(aiTabsAfter))) throw new Error(String(aiTabsAfter));
});

/* -------------------------- a site that draws its own error (YouTube) --------- */
check('only YouTube hosts get the error-screen probe', () => {
  const yes = ['https://www.youtube.com/watch?v=1', 'https://m.youtube.com/', 'https://youtube.com/feed/subscriptions'];
  const no = ['https://notyoutube.com/', 'https://youtube.com.evil.test/', 'https://www.google.com/', 'not a url'];
  for (const url of yes) if (!window.isSiteErrorHost(url)) throw new Error(`missed ${url}`);
  for (const url of no) if (window.isSiteErrorHost(url)) throw new Error(`wrongly matched ${url}`);
});

click('#sideSettings');
await wait(80);

const siteTabEl = window.document.createElement('div');
siteTabEl.className = 'tab-view';
window.document.querySelector('#views').appendChild(siteTabEl);
const siteTab = { el: siteTabEl, url: 'https://www.youtube.com/watch?v=abc', wv: null };
await window.showSiteErrorCard(siteTab).catch(() => {});

check('the site error card says the site drew it, not ByAzen', () => {
  const card = siteTabEl.querySelector('.web-error');
  if (!card || card.hidden) throw new Error('no card');
  const text = card.textContent || '';
  if (!/youtube\.com/i.test(text)) throw new Error(text);
  if (!/no refused|отказов нет|keine abgelehnten|refused or blocked|отклонённые/i.test(text)) throw new Error(text);
});

check('the card offers reload, unblock and the system browser', () => {
  const actions = [...siteTabEl.querySelectorAll('.web-error [data-se]')].map((el) => el.dataset.se);
  for (const wanted of ['reload', 'unblock', 'ext']) if (!actions.includes(wanted)) throw new Error(actions.join(','));
});

const unblockButton = siteTabEl.querySelector('.web-error [data-se="unblock"]');
unblockButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(60);

check('unblocking adds the site to the ad-block exceptions', () => {
  const row = window.document.querySelector('#adExceptionsRow');
  const list = window.document.querySelector('#adExceptionsList');
  if (!row || row.hidden) throw new Error('settings row stayed hidden');
  if (!list || !/youtube\.com/.test(list.textContent)) throw new Error(list ? list.textContent : 'no list');
});

check('the exception survives into saved settings', () => {
  const saved = state.settings || {};
  if (!Array.isArray(saved.adBlockExceptions) || !saved.adBlockExceptions.includes('youtube.com')) throw new Error(JSON.stringify(saved.adBlockExceptions));
});

/* ------------------------------------ a model without tool-calling still acts ----- */
check('a JSON action in plain text is understood by the renderer', () => {
  const action = window.parseActionFromText('Готово: {"action":"open_url","args":{"url":"https://a.test/x"}} — всё');
  if (!action || action.name !== 'open_url') throw new Error(JSON.stringify(action));
  if (!action.args || action.args.url !== 'https://a.test/x') throw new Error(JSON.stringify(action));
  if (window.parseActionFromText('Просто текст без действий.') !== null) throw new Error('prose matched an action');
});

const errorsBefore = window.document.querySelectorAll('#aiLog .ai-msg.error').length;
await window.aiSendText('сделай действие').catch(() => {});
await wait(120);

const jsonTabs = await window.aiExecuteTool('list_tabs').catch((error) => `threw: ${error.message}`);

check('a JSON answer becomes a real browser action', () => {
  const toolLines = [...window.document.querySelectorAll('#aiLog .ai-msg.tool')].map((el) => el.textContent);
  if (!toolLines.some((line) => /open_url/.test(line) && /news\.example/.test(line))) throw new Error(toolLines.join(' | '));
  const answers = [...window.document.querySelectorAll('#aiLog .ai-msg.assistant')].map((el) => el.textContent);
  if (!answers.some((line) => /Открываю/.test(line))) throw new Error(answers.join(' | '));
});

check('the JSON action moved the page', () => {
  if (!/news\.example/.test(String(jsonTabs))) throw new Error(String(jsonTabs));
});

check('a normal answered turn does not report a failure', () => {
  const errors = window.document.querySelectorAll('#aiLog .ai-msg.error').length;
  if (errors !== errorsBefore) throw new Error(`${errors - errorsBefore} new error line(s)`);
});

/* ------------------- a broken page is described, not ordered about --------------- */
check('what the model reads and what the user sees are different lines', () => {
  const result = { forModel: 'page_state: site-error', forLog: 'сайт показал ошибку' };
  if (window.toolForModel(result) !== 'page_state: site-error') throw new Error(window.toolForModel(result));
  if (window.toolForLog(result) !== 'сайт показал ошибку') throw new Error(window.toolForLog(result));
  if (window.toolForModel('plain string') !== 'plain string') throw new Error('plain results broke');
  if (window.toolForLog('plain string') !== '') throw new Error('plain results must not override the log');
});

const realActive = window.aiActiveTab;
window.aiActiveTab = () => ({
  url: 'https://arena.ai/chat/1',
  wv: { executeJavaScript: async () => ({ text: 'Something went wrong. Refresh or try again later.', broken: true, title: 'arena.ai' }) },
});
const brokenTool = await window.aiExecuteTool('read_page', { max_chars: 100 }).catch((error) => ({ forModel: `threw: ${error.message}`, forLog: '' }));
window.aiActiveTab = realActive;

check('a broken page gives the model facts, not an order', () => {
  const model = window.toolForModel(brokenTool);
  if (!/site-error/.test(model)) throw new Error(model);
  if (/(Tell the user|suggest reloading)/i.test(model)) throw new Error(model);
});

check('the user sees one localised line about the broken page', () => {
  const line = window.toolForLog(brokenTool);
  if (!line) throw new Error('no display line');
  if (/Tell the user|site-error/i.test(line)) throw new Error(line);
  if (!/arena\.ai/.test(line)) throw new Error(line);
});

check('a broken page offers one-click fixes', () => {
  const buttons = [...window.document.querySelectorAll('#aiActions button')].map((el) => el.textContent.trim());
  if (buttons.length < 2) throw new Error(`actions: ${buttons.join(', ') || 'none'}`);
});

/* ------------------------------- the chat log stays readable, and never lies ---- */
check('a long tool result collapses to one line', () => {
  const line = window.aiToolLine('read_page', { max_chars: '4000' }, 'x'.repeat(2000));
  if (line.length > 260) throw new Error(`tool line is ${line.length} characters`);
  if (!/read_page\(/.test(line)) throw new Error(line);
  if (!/2000/.test(line)) throw new Error(`no size hint: ${line}`);
});

check('page text starts at the content, not the site menu', () => {
  const cleaned = window.cleanPageText('Skip navigation\nRU\nCreate\n\n\n\nReal content here');
  if (/Skip navigation/.test(cleaned)) throw new Error(cleaned);
  if (!/Real content here/.test(cleaned)) throw new Error(cleaned);
});

const brokenPage = {
  url: 'https://www.youtube.com/watch?v=4iDT7GEV68B',
  wv: { executeJavaScript: async () => ({ text: 'RU\nSkip navigation\nSomething went wrong. Refresh or try again later.', broken: true, title: 'YouTube' }) },
};
const brokenRead = await window.aiReadPage(brokenPage, 4000);
check('a page that draws its own error is reported as broken, not as content', () => {
  if (!brokenRead || brokenRead.broken !== true) throw new Error(JSON.stringify(brokenRead));
});

const goodPage = {
  url: 'https://example.test/article',
  wv: { executeJavaScript: async () => ({ text: 'Заголовок\n\nПервый абзац статьи.', broken: false, title: 'Article' }) },
};
const goodRead = await window.aiReadPage(goodPage, 4000);
check('a normal page is handed over as text', () => {
  if (!goodRead || goodRead.broken) throw new Error(JSON.stringify(goodRead));
  if (!/Первый абзац/.test(goodRead.text)) throw new Error(goodRead.text);
});

await window.aiSendText('молча покажи вкладки').catch(() => {});
check('a model that acts but never answers says so instead of dumping text', () => {
  const messages = [...window.document.querySelectorAll('#aiLog .ai-msg')];
  const last = messages[messages.length - 1];
  if (!last || !last.classList.contains('system')) throw new Error(`${last ? last.className : 'empty log'} :: ${last ? last.textContent : ''}`);
  if (!/не написала|never wrote|keine Antwort/i.test(last.textContent)) throw new Error(last.textContent);
});

/* ------------------------------------------- the model answers in one language ---- */
window.aiMessage('user', 'привет, что на странице?');
const historyRu = window.aiHistory();
check('a Russian message tells the model to answer in Russian', () => {
  const system = (historyRu[0] && String(historyRu[0].content)) || '';
  if (historyRu[0].role !== 'system') throw new Error('no system message');
  if (!/answer in Russian/i.test(system)) throw new Error(system.slice(-160));
});

check('the prompt forbids mixing languages and repeating tool text', () => {
  const system = String(historyRu[0].content || '');
  if (!/never mix two languages/i.test(system)) throw new Error('no language rule');
  if (!/never repeat or quote them/i.test(system)) throw new Error('no tool-text rule');
});

const failed = checks.filter((line) => line.startsWith('FAIL'));
console.log(checks.join('\n'));
if (errors.length) {
  console.log(`\n${errors.length} runtime problem(s):`);
  for (const error of errors) console.log(` - ${error}`);
}
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
process.exit(failed.length || errors.length ? 1 : 0);
