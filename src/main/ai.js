'use strict';

/**
 * ByAzen AI bridge.
 *
 * The assistant talks to a **local** model server over the OpenAI-compatible
 * HTTP API (Ollama, LM Studio, llama.cpp, Jan, LocalAI, vLLM …). Nothing is sent
 * anywhere except the endpoint the user configures, which by default is
 * 127.0.0.1 — there is no ByAzen cloud and no telemetry.
 *
 * Speech-to-text works the same way: an OpenAI-compatible
 * `/v1/audio/transcriptions` endpoint (speaches, faster-whisper-server, LocalAI,
 * whisper.cpp's `/inference`) receives the WAV the renderer recorded.
 *
 * Everything in this file is plain Node (global fetch/FormData/Blob) so it can
 * be unit-tested without Electron.
 */

const LOCAL_HOSTS = /^(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)$/i;

/** Known local servers, in the order the app probes them. */
const KNOWN_ENDPOINTS = [
  { name: 'Ollama', base: 'http://127.0.0.1:11434/v1' },
  { name: 'LM Studio', base: 'http://127.0.0.1:1234/v1' },
  { name: 'llama.cpp', base: 'http://127.0.0.1:8080/v1' },
  { name: 'Jan', base: 'http://127.0.0.1:1337/v1' },
  { name: 'LocalAI', base: 'http://127.0.0.1:8081/v1' },
  { name: 'vLLM', base: 'http://127.0.0.1:8000/v1' },
];

const KNOWN_STT = [
  { name: 'speaches', url: 'http://127.0.0.1:8000/v1/audio/transcriptions' },
  { name: 'faster-whisper-server', url: 'http://127.0.0.1:8001/v1/audio/transcriptions' },
  { name: 'whisper.cpp', url: 'http://127.0.0.1:8080/inference' },
];

/**
 * Turn whatever the user typed into a base URL that answers /chat/completions.
 * Accepts `127.0.0.1:11434`, `http://localhost:1234/v1/chat/completions`, etc.
 */
function normaliseBase(input) {
  let value = String(input || '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  value = value.replace(/\/+$/, '');
  value = value.replace(/\/chat\/completions$/i, '');
  value = value.replace(/\/completions$/i, '');
  // A bare host:port is almost always a server root: point it at the v1 API.
  if (!/\/v\d+(\.\d+)?$/i.test(value) && !/\/api$/i.test(value)) value = `${value}/v1`;
  return value;
}

function isLocalUrl(url) {
  try {
    const host = new URL(String(url)).hostname;
    return LOCAL_HOSTS.test(host);
  } catch {
    return false;
  }
}

async function fetchJson(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return { ok: response.ok, status: response.status, body, text };
  } catch (error) {
    const aborted = error && (error.name === 'AbortError' || error.name === 'TimeoutError');
    return { ok: false, status: 0, body: null, text: '', error: aborted ? 'timeout' : String((error && error.message) || error) };
  } finally {
    clearTimeout(timer);
  }
}

/** Ask one server which models it has. */
async function listModels(base, timeoutMs = 2500) {
  const url = `${normaliseBase(base)}/models`;
  const result = await fetchJson(url, { headers: { Accept: 'application/json' } }, timeoutMs);
  if (!result.ok || !result.body) return { ok: false, error: result.error || `HTTP ${result.status}`, models: [] };
  const list = Array.isArray(result.body.data) ? result.body.data : Array.isArray(result.body.models) ? result.body.models : [];
  const models = list
    .map((item) => (typeof item === 'string' ? item : item && (item.id || item.name)))
    .filter((id) => typeof id === 'string' && id.length);
  return { ok: true, models };
}

/**
 * Probe the well-known local servers in parallel. The first one that answers is
 * reported as `best`, so the UI can pick something sensible without asking.
 */
async function detectEndpoints(customBase = '', timeoutMs = 1500) {
  const candidates = KNOWN_ENDPOINTS.slice();
  const custom = normaliseBase(customBase);
  if (custom && !candidates.some((item) => item.base === custom)) candidates.unshift({ name: 'Custom', base: custom });
  const results = await Promise.all(
    candidates.map(async (candidate) => {
      const models = await listModels(candidate.base, timeoutMs);
      return { ...candidate, ok: !!models.ok, models: models.models || [], error: models.error || '' };
    }),
  );
  const found = results.filter((item) => item.ok);
  return {
    found,
    best: found[0] || null,
    tried: results.length,
    stt: KNOWN_STT.slice(),
  };
}

/** Build the request body for /chat/completions. Kept pure for the tests. */
function buildChatBody({ model, messages, tools, temperature = 0.3 }) {
  const body = {
    model: String(model || '').trim(),
    messages: Array.isArray(messages) ? messages : [],
    stream: false,
  };
  if (Number.isFinite(temperature)) body.temperature = temperature;
  if (Array.isArray(tools) && tools.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }
  return body;
}

/** Normalise whatever the server answered into {content, toolCalls}. */
function parseChatResponse(body) {
  const choice = body && Array.isArray(body.choices) ? body.choices[0] : null;
  const message = (choice && choice.message) || (body && body.message) || null;
  if (!message) return null;
  const content = typeof message.content === 'string' ? message.content : Array.isArray(message.content)
    ? message.content.map((part) => (typeof part === 'string' ? part : (part && part.text) || '')).join('')
    : '';
  const calls = [];
  // OpenAI shape
  if (Array.isArray(message.tool_calls)) {
    for (const call of message.tool_calls) {
      const fn = call && call.function;
      if (!fn || !fn.name) continue;
      calls.push({ id: call.id || `call_${calls.length}`, name: fn.name, args: safeJson(fn.arguments) });
    }
  }
  // Ollama's native shape uses the same tool_calls array, so the loop above
  // already covers it — parsing twice would duplicate every call.
  return { role: 'assistant', content, toolCalls: calls };
}

function safeJson(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * A model without tool-calling support still has to be able to act, so the app
 * also accepts a plain JSON action in the text:
 *   {"action": "open_url", "args": {"url": "…"}}
 */
function parseActionFromText(content) {
  const text = String(content || '');
  if (!text) return null;
  for (const candidate of jsonObjects(text)) {
    const parsed = safeJson(candidate);
    if (!parsed || typeof parsed.action !== 'string') continue;
    const args = parsed.args && typeof parsed.args === 'object'
      ? parsed.args
      : parsed.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : {};
    return { name: parsed.action, args };
  }
  return null;
}

/**
 * Every balanced `{…}` block in a piece of text. A plain regex cannot do this:
 * the arguments are nested, so it stops at the first closing brace and the JSON
 * never parses.
 */
function jsonObjects(text) {
  const found = [];
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) { found.push(text.slice(start, i + 1)); break; }
      }
    }
  }
  return found;
}

async function chat({ base, model, messages, tools, temperature, timeoutMs = 120000 }) {
  const url = `${normaliseBase(base)}/chat/completions`;
  if (!normaliseBase(base)) return { ok: false, error: 'no endpoint configured' };
  const body = buildChatBody({ model, messages, tools, temperature });
  const result = await fetchJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  }, timeoutMs);
  if (!result.ok) {
    const detail = (result.body && (result.body.error && (result.body.error.message || result.body.error) || result.body.detail)) || result.error || `HTTP ${result.status}`;
    return { ok: false, error: String(detail).slice(0, 400), status: result.status };
  }
  const message = parseChatResponse(result.body);
  if (!message) return { ok: false, error: 'the server answered without a message', raw: result.text.slice(0, 400) };
  return { ok: true, message };
}

/** Speech-to-text: POST the recorded WAV to the configured endpoint. */
async function transcribe({ endpoint, model, audioBase64, mime = 'audio/wav', language = '', timeoutMs = 60000 }) {
  const target = String(endpoint || '').trim();
  if (!target) return { ok: false, error: 'no speech-to-text endpoint configured' };
  if (!audioBase64) return { ok: false, error: 'nothing recorded' };
  let bytes;
  try {
    bytes = Buffer.from(String(audioBase64), 'base64');
  } catch {
    return { ok: false, error: 'recording could not be decoded' };
  }
  if (!bytes.length) return { ok: false, error: 'empty recording' };
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime }), 'speech.wav');
  if (model) form.append('model', String(model));
  if (language) form.append('language', String(language));
  // whisper.cpp's server wants this name too; harmless everywhere else.
  form.append('response_format', 'json');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(target, { method: 'POST', body: form, signal: controller.signal });
    const text = await response.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}: ${String((body && (body.error || body.detail)) || text).slice(0, 200)}` };
    }
    const transcript = body && (body.text || (body.segments && body.segments.map((s) => s.text).join(' ')) || body.transcription);
    if (!transcript) return { ok: false, error: 'the server returned no text' };
    return { ok: true, text: String(transcript).trim() };
  } catch (error) {
    const aborted = error && (error.name === 'AbortError' || error.name === 'TimeoutError');
    return { ok: false, error: aborted ? 'timeout' : String((error && error.message) || error) };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  KNOWN_ENDPOINTS,
  KNOWN_STT,
  normaliseBase,
  isLocalUrl,
  listModels,
  detectEndpoints,
  buildChatBody,
  parseChatResponse,
  parseActionFromText,
  jsonObjects,
  chat,
  transcribe,
};
