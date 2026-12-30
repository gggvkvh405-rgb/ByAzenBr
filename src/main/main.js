'use strict';

const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
  net,
  webContents,
} = require('electron');
const Store = require('./store');
const { webSearch, webImages } = require('./search');
const AI = require('./ai');

const APP_ID = 'app.byazen.browser';
const RENDERER = path.join(__dirname, '..', 'renderer', 'index.html');
const PRELOAD = path.join(__dirname, 'preload.js');
const ICON = path.join(__dirname, '..', '..', 'assets', 'icon.png');
const isDev = process.argv.includes('--dev');
const isMac = process.platform === 'darwin';

app.setName('ByAzen');
// Do not leak the local IP via WebRTC (works even behind a VPN).
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

/*
 * Chromium throttles any window it believes is occluded to about one frame per
 * second: requestAnimationFrame stops firing, guest <webview>s never receive
 * their first navigation and every page stays white — while the UI itself still
 * looks fine in a screenshot. An FPS overlay showing "1 fps" is the fingerprint.
 * These three switches keep the renderer awake no matter what Windows reports.
 */
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// Pages rendered without the Chromium sandbox: the last resort when the sandbox
// itself is what keeps every page blank on a hardened Windows install.
const guestUnsandboxed = () =>
  bootSettings.guestSandbox === false ||
  process.argv.includes('--byazen-guest-unsandboxed') ||
  renderMode === 'software';

/* ------------------------------------------------------ rendering wellbeing */
/*
 * "Black / empty page" bugs in an Electron browser almost always come from the
 * compositor, not from the site: the GPU process died, Chromium thinks the
 * window is occluded, or the graphics driver cannot rasterise the guest view.
 * The site is loaded (its title and favicon arrive), the pixels never do, and
 * no amount of reloading helps. The three guards below cover that ground.
 */

/** Settings must be known before the GPU process starts, so read the state file early. */
function readBootSettings() {
  try {
    const file = path.join(app.getPath('userData'), 'byazen-state.json');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const settings = parsed && parsed.state && parsed.state.settings;
    return settings && typeof settings === 'object' ? settings : {};
  } catch {
    return {};
  }
}
const bootSettings = readBootSettings();
const cliArgs = process.argv.slice(1);

/*
 * Graphics ladder. White/black <webview>s are a driver problem, and different
 * broken drivers need different cures — so there are three rungs, all chosen in
 * Settings → Rendering and all applied before the GPU process starts:
 *
 *   auto      the normal hardware path
 *   compat    the GPU still rasterises, but Chromium composites on the CPU —
 *             this is what fixes most "every page is a white rectangle" cases
 *   software  no GPU at all (SwiftShader), slow but always draws
 *
 * --safe-mode additionally skips extensions and userscripts, because one broken
 * extension can also blank every page.
 */
const safeMode = bootSettings.safeMode === true || cliArgs.includes('--safe-mode');
const renderMode = (() => {
  if (safeMode || cliArgs.includes('--disable-gpu')) return 'software';
  const saved = bootSettings.renderMode;
  if (saved === 'software' || saved === 'compat' || saved === 'auto') return saved;
  if (bootSettings.hardwareAcceleration === false) return 'software'; // 2.4.4 setting
  return 'auto';
})();
const softwareRendering = renderMode === 'software';
if (softwareRendering) {
  app.disableHardwareAcceleration();
} else if (renderMode === 'compat') {
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-direct-composition');
  app.commandLine.appendSwitch('disable-zero-copy');
}

// One --disable-features switch only: Chromium reads a single value, so every
// feature has to be listed together.
const disabledFeatures = [];
// Chromium's window occlusion tracking on Windows frequently decides a visible
// window is hidden, stops compositing, and then every <webview> stays blank
// until the process restarts. Disabling the tracker is the documented cure.
if (process.platform === 'win32') disabledFeatures.push('CalculateNativeWinOcclusion');
if (renderMode === 'compat') disabledFeatures.push('DirectCompositionVideoOverlays');
if (disabledFeatures.length) app.commandLine.appendSwitch('disable-features', disabledFeatures.join(','));

let store = null;
const downloads = new Map();
const downloadItems = new Map(); // id -> Electron DownloadItem (pause/resume/cancel)
const windows = new Set();

/* --------------------------------------------------------------- downloads */

function downloadRecords() {
  return [...downloads.values()].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0)).slice(0, 300);
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

/* --------------------------------------------------------- graphics health */

/** Merge a patch into the persisted settings (used before a restart). */
function patchSettings(patch) {
  if (!store) return;
  const state = store.state && typeof store.state === 'object' ? store.state : {};
  state.settings = Object.assign({}, state.settings || {}, patch);
  store.setState(state);
  store.persistNow();
}

/**
 * Relaunch ByAzen, optionally switching graphics mode and safe mode first.
 * Accepts 'auto' | 'compat' | 'software' | 'hardware' or { renderMode, safeMode }.
 */
function relaunchApp(options) {
  const requested = typeof options === 'string' ? { renderMode: options } : (options || {});
  const patch = {};
  let extraArgs = [];
  const mode = requested.renderMode === 'hardware' ? 'auto' : requested.renderMode;
  if (mode === 'auto' || mode === 'compat' || mode === 'software') {
    patch.renderMode = mode;
    patch.hardwareAcceleration = mode !== 'software';
    if (mode === 'software') extraArgs.push('--disable-gpu');
  }
  if (typeof requested.safeMode === 'boolean') {
    patch.safeMode = requested.safeMode;
    if (requested.safeMode) extraArgs.push('--safe-mode');
  }
  if (typeof requested.guestSandbox === 'boolean') {
    patch.guestSandbox = requested.guestSandbox;
    if (!requested.guestSandbox) extraArgs.push('--byazen-guest-unsandboxed');
  }
  if (Object.keys(patch).length) patchSettings(patch);
  try {
    if (store) store.persistNow();
  } catch { /* state is already on disk in the common case */ }
  app.relaunch({ args: process.argv.slice(1).concat(extraArgs) });
  app.exit(0);
}

/** One rung down the graphics ladder. */
function nextRenderMode(mode) {
  if (mode === 'auto') return 'compat';
  if (mode === 'compat') return 'software';
  return null;
}

/* --------------------------------------------------- renderer self-reporting */
// The UI measures its own frame rate and visibility; a stuck 1 fps window is
// the difference between "the site is broken" and "the browser is asleep".
const uiHealth = { fps: 0, visibility: 'unknown', engine: 'unknown', probe: '', surface: '', ai: '', at: '', windowVisible: true };
let lastThrottleIssue = 0;

// Guests we attached by hand, so the throttling cure above can reach them.
const guestContents = new Set();
function webContentsGuests() {
  return Array.from(guestContents).filter((wc) => { try { return !wc.isDestroyed(); } catch { return false; } });
}

/* ------------------------------------------------------------- diagnostics */
// Pages that painted nothing, plus warnings/errors their renderers reported.
// Kept in memory and copied with one click from Settings → Rendering, so a
// "everything is white" report can finally be diagnosed instead of guessed.
const guestIssues = [];
const blankHosts = new Set();

function recordIssue(kind, text, url) {
  let host = '';
  try { host = new URL(url || '').hostname; } catch { /* not a URL */ }
  guestIssues.unshift({
    at: new Date().toISOString().slice(11, 19),
    kind,
    host,
    text: String(text == null ? '' : text).replace(/\s+/g, ' ').slice(0, 400),
  });
  if (guestIssues.length > 80) guestIssues.length = 80;
  return host;
}

const offeredHeals = new Set();

function enabledExtensionCount() {
  return [...loadedExtensions.values()].filter((ext) => ext.enabled !== false).length;
}

/**
 * Which cure to offer next. Extensions come first: nineteen of them, several
 * adware-grade, burn the CPU and can blank every page all by themselves — and
 * they are the only suspect that costs nothing to rule out.
 */
function nextHealAction() {
  if (enabledExtensionCount() > 0 && !offeredHeals.has('extensions') && !offeredHeals.has('extensions-off')) return 'extensions';
  const next = nextRenderMode(renderMode);
  if (next && !offeredHeals.has(next)) return next;
  if (!safeMode && !offeredHeals.has('safe')) return 'safe';
  return null;
}

/** Different sites drew nothing → stop guessing and offer the next cure. */
function noteBlankPage(url) {
  const host = recordIssue('blank', 'page painted nothing', url);
  if (host) blankHosts.add(host);
  // Ask once, then again for every additional failed site — never in a loop.
  if (blankHosts.size < 3 + offeredHeals.size * 2) return;
  const action = nextHealAction();
  if (!action) return;
  offeredHeals.add(action);
  if (action === 'extensions') offerDisableExtensions();
  else if (action === 'safe') offerSafeMode();
  else offerGraphicsFallback(action);
}

async function offerDisableExtensions() {
  const count = enabledExtensionCount();
  const label = tr('gfxDisableExtensions');
  if (await askRestart(tr('gfxExtensionsTitle'), tr('gfxExtensionsBody').replace('{n}', String(count)), label)) {
    await disableAllExtensions();
    broadcast('extensions:changed');
    const active = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    if (active) sendToWindow(active, 'ui:toast', tr('gfxExtensionsOff'));
    offeredHeals.delete('extensions');
    offeredHeals.add('extensions-off');
    if (nextHealAction() === null) offeredHeals.add('done');
  }
}

async function askRestart(message, detail, actionLabel) {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  try {
    const { response } = await dialog.showMessageBox(win || undefined, {
      type: 'warning',
      buttons: [actionLabel, tr('gpuLater')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      message,
      detail,
    });
    return response === 0;
  } catch {
    return false;
  }
}

async function offerGraphicsFallback(next) {
  const label = next === 'compat' ? tr('gfxCompatRestart') : tr('gfxSoftwareRestart');
  const message = tr('gfxFallbackTitle');
  const detail = tr('gfxFallbackBody');
  if (await askRestart(message, detail, label)) relaunchApp({ renderMode: next });
}

async function offerSafeMode() {
  if (await askRestart(tr('gfxFallbackTitle'), tr('gfxSafeBody'), tr('gfxSafeRestart'))) {
    relaunchApp({ safeMode: true });
  }
}

function diagnosticsReport() {
  let gpu = {};
  try { gpu = app.getGPUFeatureStatus() || {}; } catch { /* not ready */ }
  const extensions = [...loadedExtensions.values()].map((ext) => `${ext.name || ext.id}${ext.version ? ` ${ext.version}` : ''}${ext.enabled === false ? ' (off)' : ''}`);
  const userscripts = (() => {
    try { return fs.existsSync(scriptsFolder()) ? fs.readdirSync(scriptsFolder()).filter((n) => /\.js$/i.test(n)).length : 0; }
    catch { return 0; }
  })();
  const lines = [
    `ByAzen ${app.getVersion()} — diagnostics`,
    `time: ${new Date().toISOString()}`,
    `platform: ${process.platform} ${process.arch} · Electron ${process.versions.electron} · Chromium ${process.versions.chrome}`,
    `renderMode: ${renderMode} · software rendering: ${softwareRendering} · safe mode: ${safeMode} · GPU crashes: ${gpuCrashes}`,
    `pages: ${guestUnsandboxed() ? 'no Chromium sandbox' : 'sandboxed'} · guest background throttling: off`,
    `user agent: ${chromeAgent || '(default)'}${googleAgent ? ` · google sign-in: ${googleAgent}` : ''}`,
    `identity: Electron UA on Google-owned sites (google.com, youtube.com, youtu.be) · Chrome UA everywhere else${googleAgent ? '' : ' (not switched yet)'}`,
    `ad blocking: ${netSettings.blockAds ? 'on' : 'off'}${netSettings.adBlockExceptions.length ? ` · exceptions: ${netSettings.adBlockExceptions.join(', ')}` : ' · no exceptions'}`,
    `refused or blocked requests (last): ${netFailures.length ? netFailures.slice(0, 12).map((item) => `${item.host}${item.path} → ${item.status}${item.by ? ` (${item.by})` : ''}`).join(' · ') : 'none'}`,
    `tab engine: ${uiHealth.engine} · UI ${uiHealth.fps} fps · document ${uiHealth.visibility} · window ${uiHealth.windowVisible ? 'visible' : 'hidden'}${uiHealth.at ? ` (reported ${uiHealth.at})` : ' (renderer never reported)'}`,
    `webview probe: ${uiHealth.probe || 'not reported'}, webviewTag requested: true`,
    `page surface size: ${uiHealth.surface || 'no webview on screen'}`,
    `assistant: ${uiHealth.ai || 'not configured'}`,
    `gpu features: ${Object.entries(gpu).map(([key, value]) => `${key}=${value}`).join(', ') || 'n/a'}`,
    `extensions (${extensions.length}, enabled ${enabledExtensionCount()}): ${extensions.join(', ') || 'none'}`,
    `processes: ${(app.getAppMetrics() || [])
      .map((metric) => `${metric.type}${metric.name && metric.name !== metric.type ? `/${metric.name}` : ''} cpu=${metric.cpuPercent != null ? metric.cpuPercent.toFixed(0) : '?'}% mem=${Math.round(((metric.memory && metric.memory.workingSetSize) || 0) / 1024)}MB`)
      .sort()
      .slice(0, 12)
      .join(' · ')}`,
    `userscripts: ${userscripts}`,
    `sites that painted nothing: ${[...blankHosts].join(', ') || 'none'}`,
    'recent page issues:',
    ...(guestIssues.length ? guestIssues.slice(0, 40).map((issue) => `  ${issue.at} ${issue.kind} ${issue.host} — ${issue.text}`) : ['  none']),
  ];
  return lines.join('\n');
}

let gpuCrashes = 0;
let gpuCrashStreakStart = 0;
let gpuFallbackOffered = false;

/** GPU process died: guests lost their surface — repair them, then offer a safe mode. */
function noteGpuCrash() {
  const now = Date.now();
  if (!gpuCrashStreakStart || now - gpuCrashStreakStart > 120000) {
    gpuCrashStreakStart = now;
    gpuCrashes = 0;
  }
  gpuCrashes += 1;
  broadcast('render:recover', { reason: 'gpu', crashes: gpuCrashes });
  if (gpuCrashes >= 2 && !gpuFallbackOffered && !softwareRendering) {
    gpuFallbackOffered = true;
    offerSoftwareRendering();
  }
}

async function offerSoftwareRendering() {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  try {
    const { response } = await dialog.showMessageBox(win || undefined, {
      type: 'warning',
      buttons: [tr('gpuSafeRestart'), tr('gpuLater')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      message: tr('gpuTroubleTitle'),
      detail: tr('gpuTroubleBody'),
    });
    if (response === 0) relaunchApp('software');
  } catch { /* a missing dialog must never break browsing */ }
}

app.on('child-process-gone', (_event, details) => {
  if (!details || details.type !== 'GPU') return;
  noteGpuCrash();
});

let downloadBroadcastTimer = null;
function emitDownloads(immediate = false) {
  const send = () => {
    downloadBroadcastTimer = null;
    broadcast('downloads:changed', downloadRecords());
    store.setDownloads(downloadRecords());
  };
  if (immediate) {
    if (downloadBroadcastTimer) clearTimeout(downloadBroadcastTimer);
    send();
    return;
  }
  if (downloadBroadcastTimer) return;
  downloadBroadcastTimer = setTimeout(send, 350);
}

function uniquePath(directory, filename) {
  // Safe file name: no path separators / Windows-illegal chars, no reserved names.
  let safe = String(filename || 'download')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .replace(/\.+$/, '');
  if (!safe) safe = 'download';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(safe)) safe = `_${safe}`;
  const extension = path.extname(safe);
  const base = path.basename(safe, extension);
  // Sequential numbering for duplicates: name.ext, name (1).ext, name (2).ext, ...
  let candidate = path.join(directory, safe);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${base} (${counter})${extension}`);
    counter += 1;
  }
  return candidate;
}

/** Download an image in memory and put it on the clipboard as pixels. */
async function copyImageToClipboard(url) {
  const fail = (error) => ({ ok: false, error: String(error || 'failed') });
  try {
    const raw = String(url || '');
    let buffer = null;
    if (raw.startsWith('data:image')) {
      const b64 = raw.split(',')[1] || '';
      buffer = Buffer.from(b64, 'base64');
    } else {
      const parsed = new URL(raw);
      if (!['http:', 'https:'].includes(parsed.protocol)) return fail('Unsupported image URL');
      const response = await net.fetch(parsed.toString(), {
        headers: {
          'User-Agent': session.defaultSession.getUserAgent(),
          'Accept': 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8',
          'Referer': `${parsed.origin}/`,
        },
        redirect: 'follow',
      });
      if (!response.ok && response.status !== 206) return fail(`Server returned ${response.status}`);
      const ab = await response.arrayBuffer();
      if (ab.byteLength > 32 * 1024 * 1024) return fail('Image is too large to copy (32 MB+)');
      buffer = Buffer.from(ab);
    }
    if (!buffer || !buffer.length) return fail('Empty image data');
    let image = nativeImage.createFromBuffer(buffer);
    if (!image || image.isEmpty()) {
      const os = require('node:os');
      const tmp = path.join(os.tmpdir(), `byazen-copy-${process.pid}-${Date.now()}.img`);
      fs.writeFileSync(tmp, buffer);
      try { image = nativeImage.createFromPath(tmp); } finally { try { fs.unlinkSync(tmp); } catch {} }
    }
    if (!image || image.isEmpty()) return fail('Could not decode this image');
    if (typeof clipboard.writeImage === 'function') {
      clipboard.writeImage(image);
    } else if (typeof clipboard.write === 'function') {
      clipboard.write({ image }); // newer Electron: generic write API
    } else {
      return fail('Clipboard image write is not supported by this Electron build');
    }
    return { ok: true };
  } catch (err) {
    return fail(err && err.message ? err.message : err);
  }
}

function downloadCategory(filename) {
  const ext = (path.extname(filename || '').slice(1) || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico'].includes(ext)) return 'Images';
  if (['mp4', 'webm', 'mkv', 'mov', 'avi'].includes(ext)) return 'Videos';
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a'].includes(ext)) return 'Audio';
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'odt', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)) return 'Documents';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'Archives';
  if (['exe', 'msi', 'dmg', 'pkg', 'deb', 'appimage'].includes(ext)) return 'Apps';
  return '';
}

function applyNameTemplate(filename, url) {
  const template = String(netSettings.downloadTemplate || '{name}').trim() || '{name}';
  if (template === '{name}') return filename;
  const ext = path.extname(filename || '');
  const base = path.basename(filename || 'download', ext);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  let domain = '';
  try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  let stem = template
    .replaceAll('{name}', base)
    .replaceAll('{ext}', ext.replace(/^\./, ''))
    .replaceAll('{domain}', domain)
    .replaceAll('{date}', `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)
    .replaceAll('{time}', `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`);
  if (ext && !stem.toLowerCase().endsWith(ext.toLowerCase())) stem += ext;
  return stem;
}

function setupDownloads(targetSession) {
  targetSession.on('will-download', (event, item) => {
    const id = `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let savePath = '';
    try {
      let dir = app.getPath('downloads');
      if (netSettings.downloadOrganize) {
        const cat = downloadCategory(item.getFilename());
        if (cat) {
          dir = path.join(dir, cat);
          try { fs.mkdirSync(dir, { recursive: true }); } catch {}
        }
      }
      savePath = uniquePath(dir, applyNameTemplate(item.getFilename(), item.getURL()));
      item.setSavePath(savePath);
    } catch {
      savePath = item.getSavePath();
    }

    const record = {
      id,
      filename: item.getFilename(),
      url: item.getURL(),
      savePath,
      state: 'progressing',
      received: 0,
      total: item.getTotalBytes(),
      startedAt: Date.now(),
    };
    downloads.set(id, record);
    downloadItems.set(id, item);
    emitDownloads(true);

    item.on('updated', (_event, state) => {
      if (state === 'interrupted') record.state = 'interrupted';
      else if (state === 'progressing') record.state = item.isPaused() ? 'paused' : 'progressing';
      record.received = item.getReceivedBytes();
      record.total = item.getTotalBytes() || record.total;
      emitDownloads();
    });

    item.once('done', (_event, state) => {
      downloadItems.delete(id);
      record.state = state;
      record.received = item.getReceivedBytes();
      record.total = item.getTotalBytes() || record.total;
      record.savePath = item.getSavePath() || savePath;
      record.finishedAt = Date.now();
      emitDownloads(true);
    });
  });
}

/* ----------------------------------------------------------------- session */

/* ------------------------------------------------------- network settings */
// Curated ad/tracker/miner hosts. Suffix-matched. Kept deliberately short so
// pages keep working — this is a light-weight first line of defence.
const AD_DOMAINS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com',
  'google-analytics.com', 'googletagmanager.com', 'connect.facebook.net', 'analytics.twitter.com',
  'ads.yahoo.com', 'adsystem.amazon.com', 'amazon-adsystem.com', 'criteo.com', 'criteo.net',
  'taboola.com', 'outbrain.com', 'smartadserver.com', 'pubmatic.com', 'rubiconproject.com',
  'openx.net', 'yieldmo.com', 'adnxs.com', 'adsrvr.org', 'buysellads.com', 'servebom.com',
  'scorecardresearch.com', 'quantserve.com', 'mathtag.com', 'ml314.com', 'agkn.com',
  'hotjar.com', 'clarity.ms', 'fullstory.com', 'logrocket.io', 'mouseflow.com',
  'coinhive.com', 'coinimp.com', 'cryptoloot.pro', 'minero.cc', 'webmine.cz',
  'adshopper.com', 'adtrackers.com', 'trackersim.com',
];
let netSettings = { blockAds: true, httpsOnly: false, textOnly: false, downloadOrganize: false, downloadTemplate: '{name}', adBlockExceptions: [] };

/*
 * A site that draws its own error ("Something went wrong") is impossible to
 * diagnose from a screenshot — was a request blocked, refused, or did the site's
 * own script give up? Keep the last failed/blocked requests so the report and the
 * error card can say which.
 */
const netFailures = [];
function noteNetFailure(entry) {
  const dup = netFailures.slice(0, 12).some((item) => item.host === entry.host && item.path === entry.path && item.status === entry.status);
  if (dup) return;
  netFailures.unshift({ at: new Date().toISOString().slice(11, 19), ...entry });
  if (netFailures.length > 60) netFailures.length = 60;
}
function failuresForHost(host) {
  const needle = String(host || '').toLowerCase();
  if (!needle) return [];
  return netFailures.filter((item) => item.host && (item.host === needle || item.host.endsWith(`.${needle}`) || needle.endsWith(`.${item.host}`)));
}

function hostMatches(host, list) {
  return list.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Which page asked for this request — the guest's URL, or the referrer as a fallback. */
function pageHostFor(details) {
  try {
    if (details && details.webContentsId) {
      const contents = webContents.fromId(details.webContentsId);
      if (contents && !contents.isDestroyed()) {
        const fromContents = new URL(contents.getURL()).hostname;
        if (fromContents) return fromContents;
      }
    }
  } catch { /* contents gone mid-request */ }
  try {
    if (details && details.referrer) return new URL(details.referrer).hostname;
  } catch { /* not a URL */ }
  return '';
}

/** `/youtubei/v1/browse?prettyPrint=false` → `/youtubei/v1/browse` — readable in a report. */
function shortPath(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.pathname.slice(0, 120) || '/';
  } catch {
    return '';
  }
}

let lastNetSig = '';
function applyNetworkSettings() {
  const s = (store && store.state && store.state.settings) || {};
  netSettings = {
    blockAds: s.blockAds !== false,
    httpsOnly: !!s.httpsOnly,
    textOnly: !!s.textOnly,
    downloadOrganize: !!s.downloadOrganize,
    downloadTemplate: String(s.downloadTemplate || '{name}'),
    adBlockExceptions: (Array.isArray(s.adBlockExceptions) ? s.adBlockExceptions : [])
      .map((item) => String(item || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
      .filter(Boolean)
      .slice(0, 50),
  };
  // state:write fires often (history/bookmarks) — only re-register the
  // request filter when a network-relevant setting actually changed.
  const sig = JSON.stringify(netSettings);
  if (sig === lastNetSig) return;
  lastNetSig = sig;
  try {
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
      let host = '';
      try { host = new URL(details.url).hostname; } catch {}
      if (netSettings.textOnly && ['image', 'media', 'font'].includes(details.resourceType)) return cb({ cancel: true });
      if (netSettings.httpsOnly && details.url.startsWith('http://') && !/(^localhost$|^127\.|^\[::1\]$)/.test(host)) return cb({ cancel: true });
      // An exception means "this site's own requests are not filtered", so the
      // page that asked matters, not only the host of the request itself.
      const pageHost = netSettings.adBlockExceptions.length ? pageHostFor(details) : '';
      const excepted = (host && hostMatches(host, netSettings.adBlockExceptions))
        || (pageHost && hostMatches(pageHost, netSettings.adBlockExceptions));
      if (netSettings.blockAds && host && !excepted && hostMatches(host, AD_DOMAINS)) {
        noteNetFailure({ host, path: shortPath(details.url), status: 'blocked', type: details.resourceType || '', by: 'adblock' });
        return cb({ cancel: true });
      }
      return cb({});
    });
    // Refused and failed requests: the evidence for a site that draws its own
    // error page instead of a blank one.
    session.defaultSession.webRequest.onCompleted({ urls: ['http://*/*', 'https://*/*'] }, (details) => {
      if (!details.statusCode || details.statusCode < 400) return;
      if (!['mainFrame', 'subFrame', 'xhr', 'fetch', 'script'].includes(details.resourceType)) return;
      let host = '';
      try { host = new URL(details.url).hostname; } catch { return; }
      noteNetFailure({ host, path: shortPath(details.url), status: details.statusCode, type: details.resourceType || '' });
    });
    session.defaultSession.webRequest.onErrorOccurred({ urls: ['http://*/*', 'https://*/*'] }, (details) => {
      if (!details.error || details.error === 'net::ERR_ABORTED') return;
      let host = '';
      try { host = new URL(details.url).hostname; } catch { return; }
      noteNetFailure({ host, path: shortPath(details.url), status: details.error, type: details.resourceType || '' });
    });
  } catch {
    /* webRequest unavailable — browsing continues unfiltered */
  }
}

/*
 * Two identities, deliberately:
 *
 *  - everywhere: a clean Chromium UA (no Electron/ByAzen token) — sites such as
 *    Cloudflare-protected ones behave better when the UA looks like plain Chrome;
 *  - on Google's sign-in hosts: Electron's own UA (minus our product token).
 *
 * Google's risk check rejects a UA that is byte-shaped like stock Chrome while
 * the client hints / window.chrome still say Chromium — "Не удалось войти в
 * аккаунт: возможно, этот браузер или приложение небезопасны". Independent
 * measurements across Electron browsers in late 2026 all point the same way:
 * the Chrome-shaped UA is rejected, an honest Chromium/Electron UA passes.
 */
// Google's risk check is not limited to the sign-in pages: youtube.com runs the
// same client checks on the page and on every /youtubei request, and a UA that is
// byte-shaped like Chrome while client hints still say Electron is exactly what
// it scores as "fake Chrome" (measured for sign-in in 2.4.12, and the YouTube
// "Something went wrong" screen is the same client, same check). So the honest
// Electron UA covers Google-owned sites, and plain Chrome covers the rest.
const GOOGLE_IDENTITY_HOST = /(^|\.)(google\.com|youtube\.com|youtu\.be)$/i;
const isGoogleIdentityUrl = (url) => {
  try { return GOOGLE_IDENTITY_HOST.test(new URL(String(url)).hostname); } catch { return false; }
};
const isGoogleAuthUrl = isGoogleIdentityUrl;
let nativeAgent = '';       // Electron's own UA, untouched
let googleAgent = '';       // the same, minus our product token
let chromeAgent = '';       // plain Chrome-shaped UA for everything else

function setupSession() {
  const defaultSession = session.defaultSession;

  // Present as a normal Chromium browser: some sites refuse the Electron token.
  nativeAgent = defaultSession.getUserAgent();
  googleAgent = nativeAgent.replace(/\sByAzen\/[\d.]+/i, '').trim();
  chromeAgent = nativeAgent
    .replace(/\sElectron\/[\d.]+/i, '')
    .replace(/\sByAzen\/[\d.]+/i, '')
    .trim();
  const agent = chromeAgent;
  defaultSession.setUserAgent(agent);

  // The request header has to agree with navigator.userAgent, and it has to be
  // right for subresources of a Google page too.
  try {
    defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = details.requestHeaders || {};
      if (googleAgent && isGoogleAuthUrl(details.url)) headers['User-Agent'] = googleAgent;
      callback({ requestHeaders: headers });
    });
  } catch { /* session without webRequest: the per-contents switch still works */ }

  // getUserMedia asks the check handler first; without this Chromium refuses the
  // microphone before the request handler above ever runs.
  if (typeof defaultSession.setPermissionCheckHandler === 'function') {
    defaultSession.setPermissionCheckHandler((_webContents, permission) => {
      return permission === 'media' || permission === 'clipboard-sanitized-write' || permission === 'fullscreen';
    });
  }
  defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const allowed = new Set([
      'fullscreen',
      'notifications',
      'clipboard-read',
      'clipboard-sanitized-write',
      'pointerLock',
      'media',
      'display-capture',
    ]);
    const granted = allowed.has(permission);
    if (granted) {
      try {
        const origin = new URL((details && details.requestingUrl) || '').origin;
        if (origin && store) {
          const all = store.data.permissions || {};
          const set = new Set(Array.isArray(all[origin]) ? all[origin] : []);
          set.add(permission);
          all[origin] = [...set];
          store.data.permissions = all;
          store.persist(500);
        }
      } catch { /* recording is best-effort */ }
    }
    callback(granted);
  });

  try {
    defaultSession.setSpellCheckerLanguages(['en-US']);
  } catch {
    /* not critical */
  }

  setupDownloads(defaultSession);
}

/* ------------------------------------------------------------------ window */

function sendToWindow(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** First http(s) argument, so `byazen https://site` opens that site. */
function urlFromArgs(argv) {
  return (argv || []).find((argument) => /^https?:\/\/[^\s]+$/i.test(argument));
}

function createWindow(options = {}) {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 940,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: '#08080a',
    title: 'ByAzen',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      ...(options.guest ? { partition: `guest-${Date.now()}`, additionalArguments: ['--byazen-guest'] } : {}),
      spellcheck: true,
      // Never throttle the ByAzen UI itself. Chromium's throttling depends on a
      // window-occlusion guess that is wrong on plenty of Windows machines, and
      // when it is wrong the whole browser stops painting (pages stay white).
      // Background *tabs* are still throttled by their own guests.
      backgroundThrottling: false,
    },
  });

  windows.add(win);
  win.on('closed', () => windows.delete(win));

  win.once('ready-to-show', () => {
    win.show();
    if (isDev) win.webContents.openDevTools({ mode: 'detach' });
  });

  // Faulty drivers occasionally never report a first paint, and "show: false"
  // then leaves the user staring at a white rectangle. Show the window anyway.
  const showFallback = setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  }, 3500);
  win.on('closed', () => clearTimeout(showFallback));
  win.webContents.once('did-finish-load', () => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  });

  win.on('maximize', () => sendToWindow(win, 'win:state', { maximized: true }));
  win.on('unmaximize', () => sendToWindow(win, 'win:state', { maximized: false }));
  win.on('enter-full-screen', () => sendToWindow(win, 'win:state', { maximized: true }));
  win.on('leave-full-screen', () => sendToWindow(win, 'win:state', { maximized: false }));

  win.webContents.on('will-attach-webview', (_event, webPreferences) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    // The ByAzen window itself runs unsandboxed, but every page used to be
    // forced into the Chromium sandbox. On machines where the sandbox is broken
    // (antivirus, exploit-protection rules, hardened Windows images) that means
    // *only the pages* fail to render while the UI stays fine. Users can drop
    // the guest sandbox from Settings → Rendering when nothing else helps.
    webPreferences.sandbox = !guestUnsandboxed();
    webPreferences.webSecurity = true;
  });

  win.webContents.on('did-attach-webview', (_event, guest) => {
    guestContents.add(guest);
    // navigator.userAgent must follow the host we are on: Electron's honest UA on
    // Google's sign-in pages, plain Chrome everywhere else.
    const applyIdentity = (url) => {
      if (!googleAgent || !chromeAgent) return;
      const wanted = isGoogleAuthUrl(url) ? googleAgent : chromeAgent;
      try { if (guest.getUserAgent() !== wanted) guest.setUserAgent(wanted); } catch { /* gone */ }
    };
    guest.on('did-start-navigation', (...args) => {
      const first = args[0];
      const isDetails = first && typeof first === 'object' && typeof first.url === 'string';
      const url = isDetails ? first.url : args[1];
      const isMainFrame = isDetails ? first.isMainFrame !== false : args[3] !== false;
      if (isMainFrame && typeof url === 'string') applyIdentity(url);
    });
    guest.on('did-navigate', (_e, url) => applyIdentity(url));
    applyIdentity(guest.getURL() || '');
    // A throttled guest never paints. Keep every page awake while it is loaded.
    try { guest.setBackgroundThrottling(false); } catch { /* older Electron */ }
    guest.once('destroyed', () => guestContents.delete(guest));
  });

  win.loadFile(RENDERER);
  return win;
}

/* ---------------------------------------------------------------- shortcuts */

const SHORTCUTS = [
  { key: 't', mod: true, action: 'tab:new' },
  { key: 't', mod: true, shift: true, action: 'tab:reopen' },
  { key: 'n', mod: true, action: 'window:new' },
  { key: 'w', mod: true, action: 'tab:close' },
  { key: 'l', mod: true, action: 'focus:address' },
  { key: 'r', mod: true, action: 'nav:reload' },
  { key: 'd', mod: true, action: 'bookmark:add' },
  { key: 'h', mod: true, action: 'page:history' },
  { key: 'j', mod: true, action: 'page:downloads' },
  { key: ',', mod: true, action: 'page:settings' },
  { key: 'Tab', ctrl: true, action: 'tab:next' },
  { key: 'Tab', ctrl: true, shift: true, action: 'tab:prev' },
  { key: 'ArrowLeft', alt: true, action: 'nav:back' },
  { key: 'ArrowRight', alt: true, action: 'nav:forward' },
  { key: 'F5', action: 'nav:reload' },
  { key: 'b', mod: true, shift: true, action: 'bookmarks-bar:toggle' },
  { key: 'a', mod: true, shift: true, action: 'assistant:toggle' },
  ...Array.from({ length: 9 }, (_unused, index) => ({
    key: String(index + 1),
    mod: true,
    action: `tab:index:${index}`,
  })),
];

function matchShortcut(input) {
  const lowered = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  const commandKey = isMac ? input.meta : input.control;
  return SHORTCUTS.find((shortcut) => {
    if (String(shortcut.key).toLowerCase() !== String(lowered).toLowerCase()) return false;
    if (Boolean(shortcut.shift) !== Boolean(input.shift)) return false;
    if (Boolean(shortcut.alt) !== Boolean(input.alt)) return false;

    const wantsMod = Boolean(shortcut.mod);
    const wantsCtrl = Boolean(shortcut.ctrl);
    if (wantsMod && !commandKey) return false;
    if (wantsCtrl && !input.control) return false;
    if (!wantsMod && !wantsCtrl && (input.control || input.meta)) return false;
    return true;
  });
}

function scriptsFolder() {
  return path.join(app.getPath('home'), 'ByAzenScripts');
}

function userScriptMatches(code, url) {
  const m = String(code).match(/\/\/\s*@match\s+(\S+)/);
  if (!m) return true;
  const pat = m[1].split('*').map((seg) => seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  try { return new RegExp(`^${pat}$`).test(url); } catch { return true; }
}

function attachContentHooks(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) || /^byazen:\/\//i.test(url)) {
      const host = contents.hostWebContents;
      const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
      if (owner) sendToWindow(owner, 'tabs:open-url', url);
    }
    return { action: 'deny' };
  });

  // Only pages inside webviews need the main process to translate shortcuts;
  // the ByAzen UI handles its own keyboard events in the renderer.
  if (contents.getType() !== 'webview') return;

  // A crashed guest renderer looks exactly like a black page, and reloading it
  // from the tab strip does nothing — Electron has to reload the contents.
  let crashRecord = { url: '', count: 0 };
  contents.on('render-process-gone', (_event, details) => {
    if (contents.isDestroyed()) return;
    const reason = (details && details.reason) || 'crashed';
    if (reason === 'clean-exit') return;
    let url = '';
    try { url = contents.getURL(); } catch { /* gone already */ }
    crashRecord = crashRecord.url === url ? { url, count: crashRecord.count + 1 } : { url, count: 1 };
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
    recordIssue('crash', `page renderer gone: ${reason}`, url);
    if (owner) sendToWindow(owner, 'ui:toast', tr('rendererCrashed'));
    if (crashRecord.count <= 2) {
      setTimeout(() => { if (!contents.isDestroyed()) contents.reload(); }, 400);
    }
  });

  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // -3 = user aborted, not a failure
    recordIssue('load', `${errorDescription || 'error'} (${errorCode})`, validatedURL || contents.getURL());
  });

  // Every warning and error a page logs ends up in the diagnostics report —
  // that is the only trace left when a site renders nothing at all.
  contents.on('console-message', (_event, ...args) => {
    let level = 0;
    let message = '';
    let line = 0;
    let source = '';
    if (args.length === 1 && args[0] && typeof args[0] === 'object') {
      const details = args[0];
      level = details.level;
      message = details.message;
      line = details.lineNumber;
      source = details.sourceId;
    } else {
      [level, message, line, source] = args;
    }
    const severity = typeof level === 'string' ? level : (Number(level) >= 3 ? 'error' : 'warning');
    if (severity !== 'error' && severity !== 'warning') return;
    if (!message) return;
    let url = '';
    try { url = contents.getURL(); } catch { /* gone */ }
    recordIssue(severity, `${message}${source ? ` (${source}:${line})` : ''}`, url);
  });

  contents.on('dom-ready', () => {
    try {
      if (safeMode) return; // safe mode: no injected scripts at all
      const s = (store && store.state && store.state.settings) || {};
      if (!s.userscripts) return;
      const dir = scriptsFolder();
      if (!fs.existsSync(dir)) return;
      const url = contents.getURL();
      if (!/^https?:/i.test(url)) return;
      const files = fs.readdirSync(dir).filter((n) => /\.user\.js$|\.js$/i.test(n)).slice(0, 20);
      for (const name of files) {
        let code = '';
        try { code = fs.readFileSync(path.join(dir, name), 'utf8'); } catch { continue; }
        if (code && userScriptMatches(code, url)) contents.executeJavaScript(code).catch(() => {});
      }
    } catch { /* userscripts are best-effort */ }
  });

  contents.on('context-menu', (_event, params) => {
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
    const navigation = contents.navigationHistory;
    const template = [];

    const toastTo = (text) => { if (owner) sendToWindow(owner, 'ui:toast', text); };
    const guestOpen = (targetUrl) => {
      const win = createWindow({ guest: true });
      const wc = win.webContents;
      wc.once('did-finish-load', () => { try { wc.send('tabs:open-url', targetUrl); } catch {} });
      setTimeout(() => { try { wc.send('tabs:open-url', targetUrl); } catch {} }, 1500);
    };
    if (params.linkURL) {
      template.push(
        { label: tr('openLink'), click: () => owner && sendToWindow(owner, 'tabs:open-url', params.linkURL) },
        { label: tr('copyLink'), click: () => clipboard.writeText(params.linkURL) },
        { label: tr('downloadLink'), click: () => { contents.downloadURL(params.linkURL); toastTo(tr('downloadStarted')); } },
        { label: tr('openGuest'), click: () => guestOpen(params.linkURL) },
        { type: 'separator' },
      );
    }
    if (params.mediaType === 'image' && params.srcURL) {
      template.push(
        { label: tr('openImage'), click: () => owner && sendToWindow(owner, 'tabs:open-url', params.srcURL) },
        { label: tr('copyImage'), click: async () => {
            const res = await copyImageToClipboard(params.srcURL).catch(() => ({ ok: false }));
            toastTo(res && res.ok ? tr('copiedImageOk') : `${tr('copiedImageFail')}${res && res.error ? `: ${res.error}` : ''}`);
          } },
        { label: tr('copyImageAddress'), click: () => clipboard.writeText(params.srcURL) },
        { label: tr('downloadImage'), click: () => { contents.downloadURL(params.srcURL); toastTo(tr('downloadStarted')); } },
        { label: tr('openGuest'), click: () => guestOpen(params.srcURL) },
        { type: 'separator' },
      );
    }
    if (params.isEditable) {
      template.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' });
    } else if (params.selectionText) {
      template.push({ role: 'copy' }, { label: tr('searchSelection'), click: () => owner && sendToWindow(owner, 'tabs:search', params.selectionText) }, { type: 'separator' });
    }
    if (navigation) {
      template.push(
        { label: tr('back'), enabled: navigation.canGoBack(), click: () => navigation.goBack() },
        { label: tr('forward'), enabled: navigation.canGoForward(), click: () => navigation.goForward() },
        { label: tr('reload'), click: () => contents.reload() },
        { label: tr('copyPageUrl'), click: () => clipboard.writeText(contents.getURL()) },
        { type: 'separator' },
      );
    }
    template.push(
      { label: tr('find'), click: () => owner && sendToWindow(owner, 'shortcuts:action', 'find:open') },
      { label: tr('external'), click: () => shell.openExternal(contents.getURL()) },
    );

    const finishMenu = () => Menu.buildFromTemplate(template).popup({ window: owner });
    if (params.mediaType !== 'image' && typeof params.x === 'number' && typeof params.y === 'number') {
      const probeScript = `(() => { try { let n = document.elementFromPoint(${Math.round(params.x)}, ${Math.round(params.y)}); for (let i = 0; i < 7 && n; i++) { if (n.tagName === 'IMG') { const s = n.currentSrc || n.src; if (s) return s; } if (n.tagName === 'VIDEO' && n.poster) return n.poster; const bg = getComputedStyle(n).backgroundImage; if (bg && bg.indexOf('url(') === 0) return bg.slice(4, -1).replace(/^["']|["']$/g, ''); n = n.parentElement; } } catch (e) {} return ''; })()`;
      const probe = contents.executeJavaScript(probeScript).then((v) => (typeof v === 'string' ? v : '')).catch(() => '');
      Promise.race([probe, new Promise((res) => setTimeout(() => res(''), 450))]).then((found) => {
        if (found && /^(https?:|data:image)/i.test(found)) {
          const items = [
            { label: tr('copyImage'), click: async () => { const res = await copyImageToClipboard(found).catch(() => ({ ok: false })); toastTo(res && res.ok ? tr('copiedImageOk') : `${tr('copiedImageFail')}${res && res.error ? `: ${res.error}` : ''}`); } },
            { label: tr('copyImageAddress'), click: () => clipboard.writeText(found) },
            { label: tr('downloadImage'), click: () => { contents.downloadURL(found); toastTo(tr('downloadStarted')); } },
            { label: tr('openImage'), click: () => owner && sendToWindow(owner, 'tabs:open-url', found) },
            { type: 'separator' },
          ];
          const at = template.findIndex((it) => it.type === 'separator');
          if (at >= 0) template.splice(at, 0, ...items); else template.push(...items);
        }
        finishMenu();
      });
      return;
    }
    finishMenu();
  });

  contents.on('enter-html-full-screen', () => {
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : null;
    if (owner) owner.setFullScreen(true);
  });
  contents.on('leave-html-full-screen', () => {
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : null;
    if (owner) owner.setFullScreen(false);
  });

  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    // F12 / Ctrl+Shift+I always opens the page inspector: when a site draws
    // nothing, the console is the only way to tell why.
    if (input.key === 'F12' || ((input.control || input.meta) && input.shift && String(input.key).toLowerCase() === 'i')) {
      contents.toggleDevTools();
      event.preventDefault();
      return;
    }
    if (input.key === 'Escape') {
      const host = contents.hostWebContents;
      const owner = host ? BrowserWindow.fromWebContents(host) : null;
      if (owner) sendToWindow(owner, 'shortcuts:action', 'overlay:close');
      return;
    }
    const shortcut = matchShortcut(input);
    if (!shortcut) return;
    const host = contents.hostWebContents;
    const owner = host ? BrowserWindow.fromWebContents(host) : BrowserWindow.getFocusedWindow();
    if (!owner) return;
    event.preventDefault();
    sendToWindow(owner, 'shortcuts:action', shortcut.action);
  });
}


/* --------------------------------------------------- localised native menus */

const MENU_TEXT = {
  en: {
    openLink: 'Open link in new tab',
    copyLink: 'Copy link address',
    openImage: 'Open image in new tab',
    saveImage: 'Save image as…',
    copyImage: 'Copy image',
    downloadImage: 'Download image',
    downloadLink: 'Download linked file',
    copyPageUrl: 'Copy page URL',
    searchSelection: 'Search for selection',
    back: 'Back',
    forward: 'Forward',
    reload: 'Reload',
    find: 'Find in page',
    external: 'Open in default browser',
    copyImageAddress: 'Copy image address',
    openGuest: 'Open in guest window',
    copiedImageOk: 'Image copied to clipboard',
    copiedImageFail: 'Could not copy image',
    downloadStarted: 'Download started',
    gpuTroubleTitle: 'Graphics trouble',
    gpuTroubleBody: 'The graphics process restarted more than once, which is what makes pages stay black or empty. Restarting ByAzen without hardware acceleration usually fixes it — you can switch it back on in Settings → Rendering.',
    gpuSafeRestart: 'Restart without acceleration',
    gpuLater: 'Later',
    rendererCrashed: 'This page crashed — reloading it',
    gfxFallbackTitle: 'Pages are staying blank',
    gfxFallbackBody: 'Several sites loaded but drew nothing. That is the graphics path, not the sites. ByAzen can restart with a more conservative renderer: the GPU keeps rasterising, Chromium just composites on the CPU. If that does not help, the next step is software rendering.',
    gfxCompatRestart: 'Restart in compatibility mode',
    gfxSoftwareRestart: 'Restart without acceleration',
    gfxSafeBody: 'Software rendering is already on, so the pages may be broken by an extension or a userscript. Safe mode starts ByAzen without them — you can turn them back on later in Settings.',
    gfxSafeRestart: 'Restart in safe mode',
    gfxExtensionsTitle: 'Turn extensions off?',
    gfxExtensionsBody: 'You have {n} extensions loaded, and they run inside every page. Adware-grade ones (games, cursors, sidebars) can eat the whole CPU and leave pages blank. Turning them all off takes one click, nothing is deleted, and you can switch any of them back on in the extensions library.',
    gfxDisableExtensions: 'Turn all extensions off',
    gfxExtensionsOff: 'All extensions are off — reload the page',
  },
  ru: {
    openLink: 'Открыть ссылку в новой вкладке',
    copyLink: 'Копировать адрес ссылки',
    openImage: 'Открыть изображение в новой вкладке',
    saveImage: 'Сохранить изображение как…',
    copyImage: 'Копировать изображение',
    downloadImage: 'Скачать изображение',
    downloadLink: 'Скачать файл по ссылке',
    copyPageUrl: 'Копировать URL страницы',
    searchSelection: 'Найти выделенное',
    back: 'Назад',
    forward: 'Вперёд',
    reload: 'Обновить',
    find: 'Найти на странице',
    external: 'Открыть в браузере по умолчанию',
    copyImageAddress: 'Копировать адрес изображения',
    openGuest: 'Открыть в гостевом окне',
    copiedImageOk: 'Изображение скопировано в буфер обмена',
    copiedImageFail: 'Не удалось скопировать изображение',
    downloadStarted: 'Загрузка началась',
    gpuTroubleTitle: 'Проблема с графикой',
    gpuTroubleBody: 'Графический процесс перезапустился несколько раз — из-за этого страницы остаются чёрными или пустыми. Обычно помогает перезапуск ByAzen без аппаратного ускорения; вернуть его можно в Настройках → Рендеринг.',
    gpuSafeRestart: 'Перезапустить без ускорения',
    gpuLater: 'Позже',
    rendererCrashed: 'Страница упала — перезагружаю',
    gfxFallbackTitle: 'Страницы остаются пустыми',
    gfxFallbackBody: 'Несколько сайтов загрузились, но ничего не нарисовали. Проблема в графике, а не в сайтах. ByAzen может перезапуститься с более осторожным рендерингом: видеокарта продолжит растеризовать, а собирать кадр будет процессор. Если не поможет — следующий шаг Software-рендеринг.',
    gfxCompatRestart: 'Перезапустить в режиме совместимости',
    gfxSoftwareRestart: 'Перезапустить без ускорения',
    gfxSafeBody: 'Программный рендеринг уже включён, значит страницы может ломать расширение или юзерскрипт. Безопасный режим запускает ByAzen без них — включить обратно можно в Настройках.',
    gfxSafeRestart: 'Перезапустить в безопасном режиме',
    gfxExtensionsTitle: 'Выключить расширения?',
    gfxExtensionsBody: 'У вас загружено расширений: {n} — и они работают внутри каждой страницы. Мусорные (игры, курсоры, сайдбары) могут съесть весь процессор и оставить страницы пустыми. Выключить все — один клик, ничего не удаляется, любое можно включить обратно в библиотеке расширений.',
    gfxDisableExtensions: 'Выключить все расширения',
    gfxExtensionsOff: 'Все расширения выключены — обновите страницу',
  },
  de: {
    openLink: 'Link in neuem Tab öffnen',
    copyLink: 'Linkadresse kopieren',
    openImage: 'Bild in neuem Tab öffnen',
    saveImage: 'Bild speichern unter…',
    copyImage: 'Bild kopieren',
    downloadImage: 'Bild herunterladen',
    downloadLink: 'Verknüpfte Datei herunterladen',
    copyPageUrl: 'Seiten-URL kopieren',
    searchSelection: 'Auswahl suchen',
    back: 'Zurück',
    forward: 'Vorwärts',
    reload: 'Neu laden',
    find: 'Auf Seite suchen',
    external: 'Im Standardbrowser öffnen',
    copyImageAddress: 'Bildadresse kopieren',
    openGuest: 'Im Gastfenster öffnen',
    copiedImageOk: 'Bild in die Zwischenablage kopiert',
    copiedImageFail: 'Bild konnte nicht kopiert werden',
    downloadStarted: 'Download gestartet',
    gpuTroubleTitle: 'Grafikproblem',
    gpuTroubleBody: 'Der Grafikprozess wurde mehrfach neu gestartet — deshalb bleiben Seiten schwarz oder leer. Ein Neustart von ByAzen ohne Hardwarebeschleunigung hilft meist; einschalten kannst du sie unter Einstellungen → Rendering.',
    gpuSafeRestart: 'Ohne Beschleunigung neu starten',
    gpuLater: 'Später',
    rendererCrashed: 'Seite abgestürzt — wird neu geladen',
    gfxFallbackTitle: 'Seiten bleiben leer',
    gfxFallbackBody: 'Mehrere Seiten wurden geladen, haben aber nichts gezeichnet. Das liegt an der Grafik, nicht an den Seiten. ByAzen kann mit vorsichtigerem Rendering neu starten: Die GPU rastert weiter, Chromium setzt das Bild aber auf der CPU zusammen.',
    gfxCompatRestart: 'Im Kompatibilitätsmodus neu starten',
    gfxSoftwareRestart: 'Ohne Beschleunigung neu starten',
    gfxSafeBody: 'Software-Rendering ist bereits aktiv — dann stören vielleicht eine Erweiterung oder ein Userscript. Der abgesicherte Modus startet ByAzen ohne sie.',
    gfxSafeRestart: 'Im abgesicherten Modus neu starten',
    gfxExtensionsTitle: 'Erweiterungen ausschalten?',
    gfxExtensionsBody: 'Es sind {n} Erweiterungen geladen, und sie laufen in jeder Seite mit. Adware-artige (Spiele, Cursor, Sidebars) können die CPU auslasten und Seiten leer lassen. Alle auszuschalten ist ein Klick, nichts wird gelöscht.',
    gfxDisableExtensions: 'Alle Erweiterungen ausschalten',
    gfxExtensionsOff: 'Alle Erweiterungen aus — Seite neu laden',
  },
};

function uiLanguage() {
  const setting = (store && store.state && store.state.settings && store.state.settings.language) || 'auto';
  if (setting === 'ru' || setting === 'en' || setting === 'de') return setting;
  try {
    const loc = String(app.getLocale() || '').toLowerCase();
    return loc.startsWith('ru') ? 'ru' : loc.startsWith('de') ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

const tr = (key) => (MENU_TEXT[uiLanguage()] || MENU_TEXT.en)[key] || MENU_TEXT.en[key] || key;

/* -------------------------------------------------------------------- menu */

function buildMenu() {
  if (!isMac) {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    {
      label: 'ByAzen',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* --------------------------------------------------------------------- IPC */

/* --------------------------------------------------------------- extensions */

const loadedExtensions = new Map(); // id -> { id, name, version, path }

function persistExtensionPaths() {
  if (!store) return;
  try {
    store.data.extensions = [...loadedExtensions.values()].map((e) => ({ path: e.path, enabled: e.enabled !== false }));
    store.persist(200);
  } catch {
    /* ignore */
  }
}

function extensionManifestInfo(extensionPath) {
  const info = { description: '', icon: '' };
  try {
    if (!fs.statSync(extensionPath).isDirectory()) return info;
    const manifest = JSON.parse(fs.readFileSync(path.join(extensionPath, 'manifest.json'), 'utf8'));
    info.description = String(manifest.description || '').slice(0, 240);
    const icons = manifest.icons || {};
    const sizes = Object.keys(icons).map((k) => parseInt(k.replace(/\D/g, ''), 10) || 0);
    if (sizes.length) {
      const best = String(Math.max(...sizes));
      const rel = icons[best] || icons[Object.keys(icons)[0]];
      if (rel) info.icon = path.join(extensionPath, String(rel).replace(/^\//, ''));
    }
  } catch { /* manifest unreadable — card falls back to a letter tile */ }
  return info;
}

/** Turn every extension off for this profile (persisted; reload to re-enable). */
async function disableAllExtensions() {
  let count = 0;
  for (const rec of [...loadedExtensions.values()]) {
    try {
      await session.defaultSession.removeExtension(rec.id);
      rec.enabled = false;
      count += 1;
    } catch { /* one broken extension must not stop the rest */ }
  }
  persistExtensionPaths();
  return count;
}

async function loadExtensionPath(extensionPath) {
  const ext = await session.defaultSession.loadExtension(extensionPath, { allowFileAccess: true });
  const meta = extensionManifestInfo(extensionPath);
  loadedExtensions.set(ext.id, {
    id: ext.id,
    name: ext.name || ext.id,
    version: ext.version || '',
    description: meta.description,
    icon: meta.icon,
    path: extensionPath,
    enabled: true,
  });
  persistExtensionPaths();
  return ext;
}

function registerDisabledExtension(extensionPath) {
  const meta = extensionManifestInfo(extensionPath);
  let name = '';
  let version = '';
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(extensionPath, 'manifest.json'), 'utf8'));
    name = String(manifest.name || '');
    if (name.startsWith('__MSG_')) name = '';
    version = String(manifest.version || '');
  } catch { /* keep fallbacks */ }
  if (!name) {
    const parts = String(extensionPath).split(/[\\/]/).filter(Boolean);
    name = parts[parts.length - 2] || parts[parts.length - 1] || 'Extension';
  }
  const id = `off:${extensionPath}`;
  loadedExtensions.set(id, {
    id,
    name,
    version,
    description: meta.description,
    icon: meta.icon,
    path: extensionPath,
    enabled: false,
  });
  return id;
}

function isGuestSender(event) {
  try { return !!(event && event.sender && event.sender.session && event.sender.session !== session.defaultSession); }
  catch { return false; }
}

/**
 * Is the guest actually drawing anything?
 *
 * A page can finish loading, keep its full DOM and still composite to a single
 * colour — dead GPU process, driver that cannot rasterise the guest surface,
 * killed renderer. Sampling the captured frame answers that directly, which no
 * DOM inspection can.
 */
function withTimeout(promise, ms, onTimeout) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(onTimeout()); } }, ms);
    promise.then((value) => { if (!done) { done = true; clearTimeout(timer); resolve(value); } },
      (error) => { if (!done) { done = true; clearTimeout(timer); resolve(onTimeout(error)); } });
  });
}

async function paintLooksBlank(contentsId) {
  const target = webContents.fromId(Number(contentsId));
  if (!target || target.isDestroyed()) return { error: 'gone' };
  const host = target.hostWebContents;
  const win = host ? BrowserWindow.fromWebContents(host) : null;
  if (win && (!win.isVisible() || win.isMinimized())) return { error: 'window hidden' }; // offscreen frames are black by definition
  let url = '';
  try { url = target.getURL(); } catch { /* gone */ }
  // A hung page never answers capturePage() — that alone is a diagnosis.
  const image = await withTimeout(Promise.resolve().then(() => target.capturePage()), 4000, () => null);
  if (!image) {
    recordIssue('paint', 'capturePage timed out — the page renderer is not answering', url);
    return { error: 'timeout' };
  }
  if (image.isEmpty()) return { error: 'empty frame' };
  const { width, height } = image.getSize();
  if (!width || !height) return { error: 'no size' };
  const bitmap = image.toBitmap();
  if (!bitmap || !bitmap.length) return { error: 'no bitmap' };
  // Sample a grid (at most ~60k pixels) and measure how much of the surface is
  // one single luminance. Real pages — even very dark ones — always differ.
  const step = Math.max(1, Math.ceil(Math.sqrt((width * height) / 60000)));
  const buckets = new Uint32Array(256);
  let samples = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      const luma = (bitmap[index] * 29 + bitmap[index + 1] * 150 + bitmap[index + 2] * 77) >> 8;
      buckets[luma] += 1;
      samples += 1;
    }
  }
  if (!samples) return { error: 'no samples' };
  let top = 0;
  for (const count of buckets) top = Math.max(top, count);
  const dominant = top / samples;
  const result = {
    // The size of the composited guest surface: if it is smaller than the
    // element, the page is drawn into a smaller viewport — "site is cut off".
    size: { width, height },
    // Nothing but one colour: the page never painted.
    blank: dominant > 0.998,
    // Almost one colour: something painted, but it may be a dead surface.
    suspicious: dominant > 0.85,
    dominant: Number(dominant.toFixed(4)),
  };
  if (result.blank) recordIssue('paint', `nothing drawn (dominant ${result.dominant}, ${width}×${height})`, url);
  return result;
}

function registerIpc() {
  ipcMain.handle('state:read', (event) => (isGuestSender(event) ? null : store.state));

  ipcMain.handle('state:write', (event, state) => {
    if (isGuestSender(event)) return false; // guest windows never persist
    store.setState(state);
    applyNetworkSettings();
    const sender = event.sender;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents !== sender) {
        win.webContents.send('state:changed', store.state);
      }
    }
    return true;
  });

  ipcMain.handle('win:action', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    switch (action) {
      case 'minimize':
        win.minimize();
        return true;
      case 'maximize':
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
        return true;
      case 'close':
        win.close();
        return true;
      case 'isMaximized':
        return win.isMaximized();
      default:
        return null;
    }
  });

  ipcMain.handle('window:guest', () => {
    const win = createWindow({ guest: true });
    return win.id;
  });

  ipcMain.handle('win:new', () => {
    const win = createWindow();
    return win.id;
  });

  ipcMain.handle('search:suggest', async (_event, query) => {
    const q = String(query || '').trim();
    if (q.length < 2) return [];
    const ua = session.defaultSession.getUserAgent();
    const parseDdg = (data) => {
      try {
        const arr = JSON.parse(data);
        if (Array.isArray(arr) && Array.isArray(arr[1])) return arr[1].map((s) => String(s)).filter(Boolean).slice(0, 6);
      } catch {}
      return [];
    };
    const parseGoogle = (data) => {
      try {
        const arr = JSON.parse(data);
        if (Array.isArray(arr) && Array.isArray(arr[1])) return arr[1].map((s) => String(s)).filter(Boolean).slice(0, 6);
      } catch {}
      return [];
    };
    try {
      const r = await net.fetch(`https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`, { headers: { 'User-Agent': ua } });
      if (r.ok) {
        const list = parseDdg(await r.text());
        if (list.length) return list;
      }
    } catch { /* fall through */ }
    try {
      const r = await net.fetch(`https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': ua } });
      if (r.ok) return parseGoogle(await r.text());
    } catch { /* no suggestions */ }
    return [];
  });

  ipcMain.handle('search:web', async (_event, query) => {
    const cleaned = String(query == null ? '' : query).trim().slice(0, 400);
    if (!cleaned) return { ok: true, results: [] };
    try {
      const results = await webSearch(cleaned, uiLanguage());
      return { ok: true, results, engine: 'ByAzen Search' };
    } catch (error) {
      return { ok: false, results: [], error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('search:images', async (_event, query) => {
    const cleaned = String(query == null ? '' : query).trim().slice(0, 400);
    if (!cleaned) return { ok: true, results: [] };
    try {
      const results = await webImages(cleaned, uiLanguage());
      return { ok: true, results, engine: 'ByAzen Images' };
    } catch (error) {
      return { ok: false, results: [], error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  }));

  ipcMain.handle('app:relaunch', (_event, options) => {
    relaunchApp(options);
    return true;
  });

  ipcMain.handle('extensions:disable-all', async () => {
    const count = await disableAllExtensions();
    broadcast('extensions:changed');
    return { ok: true, count, extensions: [...loadedExtensions.values()] };
  });

  ipcMain.handle('page:report-ui-health', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return false;
    uiHealth.fps = Number(payload.fps) || 0;
    uiHealth.visibility = String(payload.visibility || 'unknown');
    uiHealth.engine = String(payload.engine || 'unknown');
    uiHealth.probe = String(payload.webviewProbe || '');
    uiHealth.surface = String(payload.surface || '');
    if (payload.ai) uiHealth.ai = String(payload.ai);
    uiHealth.windowVisible = payload.windowVisible !== false;
    uiHealth.at = new Date().toISOString().slice(11, 19);
    const mainWin = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    const onScreen = !!mainWin && mainWin.isVisible() && !mainWin.isMinimized();
    // A window Chromium has throttled draws 1-3 fps no matter what the page does.
    // Main knows whether the window is actually on screen, so the call is made here.
    const throttled = onScreen && uiHealth.fps > 0 && uiHealth.fps <= 3;
    if (throttled && Date.now() - lastThrottleIssue > 60000) {
      lastThrottleIssue = Date.now();
      recordIssue('ui', `UI throttled to ${uiHealth.fps} fps while the document is visible`);
      // Runtime cure for the same problem the command-line switches prevent: the
      // host view must never be backgrounded, or nothing in it can paint.
      try { for (const w of BrowserWindow.getAllWindows()) w.webContents.setBackgroundThrottling(false); } catch { /* shutting down */ }
      for (const guess of webContentsGuests()) {
        try { guess.setBackgroundThrottling?.(false); } catch { /* not supported */ }
      }
      // "@key" is an i18n key for the renderer, which knows the user's language.
      if (mainWin) sendToWindow(mainWin, 'ui:toast', '@lowFpsToast');
    }
    return true;
  });

  ipcMain.handle('page:report-blank', (_event, url) => {
    noteBlankPage(url);
    return true;
  });

  ipcMain.handle('app:diagnostics', () => diagnosticsReport());

  ipcMain.handle('app:copy-diagnostics', () => {
    const report = diagnosticsReport();
    // Keep a copy on disk too: the clipboard is not always reachable (or wanted).
    try {
      const file = path.join(app.getPath('userData'), 'byazen-diagnostics.txt');
      fs.writeFileSync(file, `${report}\n`, 'utf8');
    } catch { /* disk copy is best-effort */ }
    try { clipboard.writeText(report); return true; } catch { return false; }
  });

  ipcMain.handle('app:diagnostics-file', () => {
    try {
      const file = path.join(app.getPath('userData'), 'byazen-diagnostics.txt');
      fs.writeFileSync(file, `${diagnosticsReport()}\n`, 'utf8');
      shell.showItemInFolder(file);
      return file;
    } catch { return ''; }
  });

  ipcMain.handle('page:paint-check', async (_event, contentsId) => {
    try {
      return await paintLooksBlank(contentsId);
    } catch {
      return null;
    }
  });

  /* ------------------------------------------------------------------ AI */
  // Everything the assistant needs goes through the main process: fetch() there
  // is not subject to page CORS, and the model server stays reachable even when
  // the current page is a strict-CSP site.
  const aiBase = (value) => {
    const base = AI.normaliseBase(value);
    if (!base || !/^https?:\/\//i.test(base)) return '';
    return base;
  };

  ipcMain.handle('ai:detect', async (_event, payload) => {
    const base = aiBase(payload && payload.base);
    const result = await AI.detectEndpoints(base);
    return { ...result, local: result.best ? AI.isLocalUrl(result.best.base) : true };
  });

  ipcMain.handle('ai:models', async (_event, payload) => {
    const base = aiBase(payload && payload.base);
    if (!base) return { ok: false, error: 'no endpoint configured', models: [] };
    return AI.listModels(base);
  });

  ipcMain.handle('ai:chat', async (_event, payload = {}) => {
    const base = aiBase(payload.base);
    if (!base) return { ok: false, error: 'no endpoint configured' };
    const messages = Array.isArray(payload.messages) ? payload.messages.slice(-40) : [];
    const tools = Array.isArray(payload.tools) && payload.tools.length ? payload.tools : undefined;
    const result = await AI.chat({ base, model: payload.model, messages, tools, temperature: payload.temperature });
    if (!result.ok) recordIssue('ai', `chat failed: ${result.error}`);
    return { ...result, local: AI.isLocalUrl(base) };
  });

  ipcMain.handle('ai:transcribe', async (_event, payload = {}) => {
    const endpoint = String(payload.endpoint || '').trim();
    if (!/^https?:\/\//i.test(endpoint)) return { ok: false, error: 'no speech-to-text endpoint configured' };
    const result = await AI.transcribe({
      endpoint,
      model: payload.model,
      audioBase64: payload.audio,
      mime: payload.mime || 'audio/wav',
      language: payload.language || '',
    });
    if (!result.ok) recordIssue('ai', `speech-to-text failed: ${result.error}`);
    return result;
  });

  ipcMain.handle('ai:endpoints', () => ({ chat: AI.KNOWN_ENDPOINTS, stt: AI.KNOWN_STT }));

  // What failed for one host: a site that prints "Something went wrong" can then
  // be explained with its own request list instead of a guess.
  ipcMain.handle('net:failures', (event, payload = {}) => {
    if (isGuestSender(event)) return [];
    const host = String((payload && payload.host) || '').toLowerCase();
    return failuresForHost(host).slice(0, 12);
  });

  ipcMain.handle('app:render-info', () => {
    let gpu = {};
    try { gpu = app.getGPUFeatureStatus() || {}; } catch { /* not ready yet */ }
    return {
      renderMode,
      safeMode,
      softwareRendering,
      hardwareAcceleration: !softwareRendering,
      chrome: process.versions.chrome,
      guestSandbox: !guestUnsandboxed(),
      uiFps: uiHealth.fps,
      tabEngine: uiHealth.engine,
      gpu,
    };
  });

  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });

  ipcMain.handle('app:clear-data', async (event) => {
    const target = (event && event.sender && event.sender.session) || session.defaultSession;
    await target.clearStorageData();
    await target.clearCache();
    await target.clearAuthCache();
    return true;
  });

  ipcMain.handle('shell:external', (_event, url) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
        shell.openExternal(parsed.toString());
        return true;
      }
    } catch {
      /* ignore malformed URLs */
    }
    return false;
  });

  ipcMain.handle('app:metrics', () => {
    try {
      return app.getAppMetrics().map((m) => ({
        pid: m.pid,
        name: m.name,
        type: m.type,
        cpu: m.cpuPercent != null ? +Number(m.cpuPercent).toFixed(1) : 0,
        mem: (m.memory && m.memory.workingSetSize) || 0,
      }));
    } catch { return []; }
  });

  ipcMain.handle('app:kill-process', (_event, pid) => {
    try {
      const m = app.getAppMetrics().find((x) => x.pid === pid);
      if (!m || m.type === 'Browser') return false;
      process.kill(pid);
      return true;
    } catch { return false; }
  });

  ipcMain.handle('app:storage', async () => {
    let total = 0; let count = 0;
    const root = app.getPath('userData');
    const stack = [root];
    while (stack.length && count < 20000) {
      const dir = stack.pop();
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        const fp = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(fp);
        else if (e.isFile()) { try { total += fs.statSync(fp).size; count += 1; } catch {} }
      }
    }
    let cache = 0;
    try { cache = await session.defaultSession.getCacheSize(); } catch {}
    return { total, cache, downloadsPath: app.getPath('downloads') };
  });

  ipcMain.handle('links:check', async (_event, urls) => {
    const list = (Array.isArray(urls) ? urls : []).filter((u) => /^https?:\/\//i.test(u || '')).slice(0, 100);
    const out = {};
    const timeout = (ms) => new Promise((res) => setTimeout(() => res(null), ms));
    await Promise.all(list.map(async (u) => {
      try {
        const ua = session.defaultSession.getUserAgent();
        let r = await Promise.race([
          net.fetch(u, { method: 'HEAD', headers: { 'User-Agent': ua }, redirect: 'follow' }),
          timeout(8000),
        ]);
        if (!r || r.status === 405) {
          r = await Promise.race([
            net.fetch(u, { headers: { 'User-Agent': ua, Range: 'bytes=0-0' }, redirect: 'follow' }),
            timeout(8000),
          ]);
        }
        out[u] = r ? r.status : 0;
      } catch { out[u] = 0; }
    }));
    return out;
  });

  ipcMain.handle('permissions:list', () => {
    const all = (store && store.data.permissions) || {};
    return Object.entries(all).map(([origin, permissions]) => ({ origin, permissions: Array.isArray(permissions) ? permissions : [] }));
  });

  ipcMain.handle('permissions:clear', async (_event, origin) => {
    const clean = String(origin || '');
    try { await session.defaultSession.clearStorageData({ origin: clean }); } catch {}
    try {
      const all = store.data.permissions || {};
      delete all[clean];
      store.data.permissions = all;
      store.persist(200);
    } catch {}
    return true;
  });

  ipcMain.handle('scripts:open-folder', async () => {
    try {
      fs.mkdirSync(scriptsFolder(), { recursive: true });
      const err = await shell.openPath(scriptsFolder());
      return !err;
    } catch { return false; }
  });

  ipcMain.handle('extensions:import-from-chrome', async () => {
    const home = require('node:os').homedir();
    const candidates = [];
    if (process.platform === 'win32') candidates.push(path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Google', 'Chrome', 'User Data'));
    else if (process.platform === 'darwin') candidates.push(path.join(home, 'Library', 'Application Support', 'Google', 'Chrome'));
    else candidates.push(path.join(home, '.config', 'google-chrome'));
    const loaded = [];
    let failed = 0;
    for (const root of candidates) {
      if (!fs.existsSync(root)) continue;
      for (const profile of ['Default', 'Profile 1', 'Profile 2', 'Profile 3']) {
        const extRoot = path.join(root, profile, 'Extensions');
        if (!fs.existsSync(extRoot)) continue;
        let ids = [];
        try { ids = fs.readdirSync(extRoot); } catch { continue; }
        for (const id of ids) {
          const idDir = path.join(extRoot, id);
          let versions = [];
          try { versions = fs.readdirSync(idDir); } catch { continue; }
          for (const v of versions) {
            const dir = path.join(idDir, v);
            if (!fs.existsSync(path.join(dir, 'manifest.json'))) continue;
            try {
              const ext = await loadExtensionPath(dir);
              loaded.push(loadedExtensions.get(ext.id));
            } catch { failed += 1; }
          }
        }
      }
    }
    return { ok: true, loaded, failed };
  });

  ipcMain.handle('downloads:pause', (_event, id) => {
    const it = downloadItems.get(id);
    if (it && !it.isPaused()) it.pause();
    return true;
  });

  ipcMain.handle('downloads:resume', (_event, id) => {
    const it = downloadItems.get(id);
    if (it) {
      if (it.isPaused()) it.resume();
      return true;
    }
    const r = downloads.get(id); // after a restart the item is gone — download again
    if (r && r.url) {
      session.defaultSession.downloadURL(r.url);
      return true;
    }
    return false;
  });

  ipcMain.handle('downloads:cancel', (_event, id) => {
    const it = downloadItems.get(id);
    if (it) it.cancel();
    return true;
  });

  ipcMain.handle('downloads:delete-file', async (_event, id) => {
    const r = downloads.get(id);
    if (!r || !r.savePath) return false;
    try { await shell.trashItem(r.savePath); }
    catch {
      try { fs.unlinkSync(r.savePath); } catch { return false; }
    }
    downloads.delete(id);
    downloadItems.delete(id);
    emitDownloads(true);
    return true;
  });

  ipcMain.handle('downloads:list', () => downloadRecords());

  ipcMain.handle('downloads:open', async (_event, id) => {
    const record = downloads.get(id);
    if (!record || !record.savePath) return false;
    const error = await shell.openPath(record.savePath);
    return !error;
  });

  ipcMain.handle('downloads:reveal', (_event, id) => {
    const record = downloads.get(id);
    if (!record || !record.savePath) return false;
    shell.showItemInFolder(record.savePath);
    return true;
  });

  ipcMain.handle('downloads:remove', (_event, id) => {
    downloads.delete(id);
    emitDownloads(true);
    return true;
  });

  ipcMain.handle('downloads:clear', () => {
    for (const [id, record] of downloads) {
      if (record.state === 'completed' || record.state === 'cancelled' || record.state === 'interrupted') downloads.delete(id);
    }
    emitDownloads(true);
    return true;
  });

  ipcMain.handle('downloads:download', (_event, url) => {
    try {
      const parsed = new URL(String(url || ''));
      if (!['http:', 'https:'].includes(parsed.protocol)) return false;
      // will-download handler assigns a unique name in the system Downloads
      // folder (name.ext, name (1).ext, ...) — no folder dialog ever appears.
      session.defaultSession.downloadURL(parsed.toString());
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('clipboard:image', async (_event, url) => {
    const res = await copyImageToClipboard(String(url || ''));
    return res && typeof res === 'object' ? res : { ok: !!res };
  });

  /* Chrome extensions: load an unpacked folder or a .crx file; the list of
     paths is persisted so extensions come back after a restart. */
  ipcMain.handle('extensions:list', () => [...loadedExtensions.values()]);

  ipcMain.handle('extensions:set-enabled', async (_event, id, enabled) => {
    const key = String(id || '');
    const rec = loadedExtensions.get(key);
    if (!rec) return { ok: false, error: 'Extension not found' };
    const want = !!enabled;
    try {
      if (want) {
        let already = false;
        try { already = !!(session.defaultSession.extensions.getExtension && session.defaultSession.extensions.getExtension(key)); } catch {}
        if (already) {
          rec.enabled = true;
        } else {
          const ext = await session.defaultSession.loadExtension(rec.path, { allowFileAccess: true });
          loadedExtensions.delete(key);
          loadedExtensions.set(ext.id, {
            ...rec,
            id: ext.id,
            name: ext.name || rec.name,
            version: ext.version || rec.version,
            enabled: true,
          });
        }
      } else {
        try { await session.defaultSession.removeExtension(key); } catch {}
        rec.enabled = false;
      }
      persistExtensionPaths();
      return { ok: true, enabled: want };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  });

  ipcMain.handle('extensions:reload', async (_event, id) => {
    const rec = loadedExtensions.get(id);
    if (!rec) return { ok: false, error: 'Extension not loaded' };
    loadedExtensions.delete(String(id));
    try { await session.defaultSession.removeExtension(String(id)); } catch {}
    try {
      const ext = await loadExtensionPath(rec.path);
      return { ok: true, extension: loadedExtensions.get(ext.id) || null };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  });

  ipcMain.handle('extensions:load-dialog', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const options = {
      title: 'Load Chrome extension (folder or .crx)',
      properties: ['openDirectory', 'openFile'],
      filters: [
        { name: 'Chrome extension', extensions: ['crx'] },
        { name: 'All files', extensions: ['*'] },
      ],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    try {
      const ext = await loadExtensionPath(result.filePaths[0]);
      return { ok: true, extension: loadedExtensions.get(ext.id) };
    } catch (error) {
      return { ok: false, error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('extensions:remove', async (_event, id) => {
    try {
      await session.defaultSession.removeExtension(String(id || ''));
      loadedExtensions.delete(String(id || ''));
      persistExtensionPaths();
      return true;
    } catch {
      return false;
    }
  });
}

/* ------------------------------------------------------------------ startup */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const [win] = BrowserWindow.getAllWindows();
    const url = urlFromArgs(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      if (url) sendToWindow(win, 'tabs:open-url', url);
    } else {
      createWindow();
    }
  });

  app.whenReady().then(async () => {
    store = new Store(path.join(app.getPath('userData'), 'byazen-state.json'));
    for (const record of store.downloads) {
      if (record.state === 'progressing' || record.state === 'started') record.state = 'interrupted';
      downloads.set(record.id, record);
    }

    setupSession();
    applyNetworkSettings();
    registerIpc();
    buildMenu();

    app.on('web-contents-created', (_event, contents) => attachContentHooks(contents));

    const savedExtensions = safeMode || !store || !Array.isArray(store.data.extensions) ? [] : store.data.extensions;
    for (const entry of savedExtensions) {
      const extPath = typeof entry === 'string' ? entry : entry && entry.path;
      const enabled = typeof entry === 'string' ? true : !entry || entry.enabled !== false;
      if (!extPath) continue;
      try {
        if (enabled) await loadExtensionPath(extPath);
        else registerDisabledExtension(extPath);
      } catch { /* extension moved or broken — skip */ }
    }

    const win = createWindow();
    const launchUrl = urlFromArgs(process.argv.slice(1));
    if (launchUrl) {
      win.webContents.once('did-finish-load', () => sendToWindow(win, 'tabs:open-url', launchUrl));
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });

  app.on('before-quit', () => {
    if (store) store.persistNow();
  });
}
