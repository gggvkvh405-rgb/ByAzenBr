/**
 * Smoke test for src/main/ai.js — the local-model bridge.
 *
 * No Electron and no network: `fetch` is stubbed with canned OpenAI / Ollama
 * answers, so the request shape, the parsing and the tool-calling path are all
 * checked offline. The renderer side of the assistant is covered by
 * tools/smoke-renderer.mjs.
 *
 *   node tools/smoke-ai.mjs
 */
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const AI = require(path.join(root, 'src', 'main', 'ai.js'));

let passed = 0;
const failures = [];
function check(name, condition) {
  if (condition) { passed += 1; console.log(`ok   ${name}`); }
  else { failures.push(name); console.log(`FAIL ${name}`); }
}

/* ------------------------------------------------------------ endpoint handling */

check('a bare host:port becomes an OpenAI base', AI.normaliseBase('127.0.0.1:11434') === 'http://127.0.0.1:11434/v1');
check('a pasted chat URL is cut back to the base', AI.normaliseBase('http://localhost:1234/v1/chat/completions') === 'http://localhost:1234/v1');
check('a trailing slash does not double up', AI.normaliseBase('http://127.0.0.1:8080/v1/') === 'http://127.0.0.1:8080/v1');
check('an empty endpoint stays empty', AI.normaliseBase('   ') === '');
check('localhost counts as local', AI.isLocalUrl('http://localhost:11434/v1'));
check('127.0.0.1 counts as local', AI.isLocalUrl('http://127.0.0.1:1234/v1'));
check('a remote server is not local', AI.isLocalUrl('https://api.example.com/v1') === false);
check('garbage is not local', AI.isLocalUrl('not a url') === false);
check('every known server is probed on loopback', AI.KNOWN_ENDPOINTS.every((item) => AI.isLocalUrl(item.base)));
check('Ollama is in the known list', AI.KNOWN_ENDPOINTS.some((item) => /11434/.test(item.base)));
check('a speech-to-text server is known', AI.KNOWN_STT.some((item) => /audio\/transcriptions|inference/.test(item.url)));

/* ------------------------------------------------------------------- chat body */

const tools = [{ type: 'function', function: { name: 'open_url', parameters: { type: 'object' } } }];
const body = AI.buildChatBody({ model: ' llama3.1 ', messages: [{ role: 'user', content: 'hi' }], tools });
check('the model name is trimmed', body.model === 'llama3.1');
check('the conversation is passed through', body.messages.length === 1 && body.messages[0].content === 'hi');
check('tools are offered with tool_choice', body.tools.length === 1 && body.tool_choice === 'auto');
check('streaming is off, so one answer comes back', body.stream === false);
check('no tools means no tools key', !('tools' in AI.buildChatBody({ model: 'm', messages: [] })));

/* -------------------------------------------------------------- response parsing */

const openai = AI.parseChatResponse({
  choices: [{
    message: {
      role: 'assistant',
      content: 'Opening YouTube.',
      tool_calls: [{ id: 'call_1', function: { name: 'open_url', arguments: '{"url":"https://youtube.com"}' } }],
    },
  }],
});
check('an OpenAI answer is read', openai && openai.content === 'Opening YouTube.');
check('an OpenAI tool call is read', openai.toolCalls.length === 1 && openai.toolCalls[0].name === 'open_url');
check('tool arguments are decoded, not left as a string', openai.toolCalls[0].args.url === 'https://youtube.com');

const ollama = AI.parseChatResponse({
  message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_page', arguments: { max_chars: 1200 } } }] },
});
check('an Ollama answer is read', ollama && ollama.toolCalls.length === 1);
check('an Ollama object argument stays an object', ollama.toolCalls[0].args.max_chars === 1200);

check('broken arguments do not throw', AI.parseChatResponse({ message: { tool_calls: [{ function: { name: 'open_url', arguments: '{oops' } }] } }).toolCalls[0].args.url === undefined);
check('an answer without a message is null', AI.parseChatResponse({}) === null);

/* ------------------------------------------------------ JSON action in plain text */

const plain = AI.parseActionFromText('Sure: {"action":"open_url","args":{"url":"https://ya.ru"}} — done');
check('an action in plain text is found', plain && plain.name === 'open_url');
check('its arguments come along', plain.args.url === 'https://ya.ru');
check('"arguments" is accepted too', AI.parseActionFromText('{"action":"new_tab","arguments":{"url":"https://x.test"}}').args.url === 'https://x.test');
check('normal prose has no action', AI.parseActionFromText('The page is about trains.') === null);

/* ------------------------------------------------------- chat against a stub fetch */

const calls = [];
function stubFetch(handler) {
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const result = handler(String(url), options);
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status || 200,
      text: async () => (typeof result.body === 'string' ? result.body : JSON.stringify(result.body)),
    };
  };
}

stubFetch(() => ({ status: 200, body: { choices: [{ message: { role: 'assistant', content: 'Привет!' } }] } }));
const ok = await AI.chat({ base: '127.0.0.1:11434', model: 'llama3.1', messages: [{ role: 'user', content: 'привет' }], tools });
check('chat() posts to /chat/completions', calls[0].url === 'http://127.0.0.1:11434/v1/chat/completions');
check('chat() sends JSON', calls[0].options.method === 'POST' && /application\/json/.test(calls[0].options.headers['Content-Type']));
check('chat() returns the text', ok.ok && ok.message.content === 'Привет!');
check('chat() keeps the tool list in the request', JSON.parse(calls[0].options.body).tools.length === 1);

stubFetch(() => ({ status: 404, body: { error: { message: 'model "nope" not found' } } }));
const bad = await AI.chat({ base: 'http://127.0.0.1:11434/v1', model: 'nope', messages: [] });
check('a server error is reported, not thrown', bad.ok === false);
check('the server message survives', /model "nope" not found/.test(bad.error));

stubFetch(() => ({ status: 200, body: { nothing: true } }));
const empty = await AI.chat({ base: 'http://127.0.0.1:1/v1', model: 'm', messages: [] });
check('an answer without a message is an error', empty.ok === false && /without a message/.test(empty.error));

check('chat() without an endpoint is refused', (await AI.chat({ base: '', model: 'm', messages: [] })).ok === false);

/* -------------------------------------------------------------- models + detect */

calls.length = 0;
stubFetch((url) => (url.includes('11434')
  ? { status: 200, body: { data: [{ id: 'llama3.1:latest' }, { id: 'qwen2.5:7b' }] } }
  : { status: 503, body: { error: 'nope' } }));
const models = await AI.listModels('http://127.0.0.1:11434/v1');
check('models are listed', models.ok && models.models.length === 2);
check('model ids are kept verbatim', models.models[0] === 'llama3.1:latest');

const ollamaModels = await (async () => {
  const saved = globalThis.fetch;
  stubFetch(() => ({ status: 200, body: { models: [{ name: 'gemma3' }] } }));
  const result = await AI.listModels('http://127.0.0.1:11434/v1');
  globalThis.fetch = saved;
  return result;
})();
check("Ollama's /api shape is understood too", ollamaModels.models[0] === 'gemma3');

calls.length = 0;
stubFetch((url) => (url.includes('11434')
  ? { status: 200, body: { data: [{ id: 'llama3.1' }] } }
  : { status: 500, body: {} }));
const detect = await AI.detectEndpoints('');
check('detect finds the running server', !!detect.best && /11434/.test(detect.best.base));
check('detect reports a friendly name', detect.best.name === 'Ollama');
check('detect lists what it tried', detect.tried >= AI.KNOWN_ENDPOINTS.length);
check('detect offers speech-to-text servers', Array.isArray(detect.stt) && detect.stt.length > 0);

calls.length = 0;
stubFetch(() => ({ status: 500, body: {} }));
const none = await AI.detectEndpoints('');
check('nothing running means no best server', none.best === null && none.found.length === 0);

/* ----------------------------------------------------------------- transcribe */

calls.length = 0;
stubFetch(() => ({ status: 200, body: { text: ' открой ютуб ' } }));
const audio = Buffer.from('RIFF....WAVE').toString('base64');
const stt = await AI.transcribe({ endpoint: 'http://127.0.0.1:8000/v1/audio/transcriptions', model: 'Systran/faster-whisper-small', audioBase64: audio });
check('speech is posted to the STT endpoint', calls[0].url === 'http://127.0.0.1:8000/v1/audio/transcriptions');
check('the recording is sent as multipart', typeof FormData !== 'undefined' && calls[0].options.body instanceof FormData);
check('the transcript is trimmed', stt.ok && stt.text === 'открой ютуб');

stubFetch(() => ({ status: 200, body: { segments: [{ text: 'открой' }, { text: 'ютуб' }] } }));
const segments = await AI.transcribe({ endpoint: 'http://127.0.0.1:8000/inference', audioBase64: audio });
check("whisper.cpp's segments are joined", segments.ok && segments.text === 'открой ютуб');

stubFetch(() => ({ status: 200, body: {} }));
const noText = await AI.transcribe({ endpoint: 'http://127.0.0.1:8000/inference', audioBase64: audio });
check('an empty transcript is an error', noText.ok === false && /no text/.test(noText.error));
check('transcribing nothing is refused', (await AI.transcribe({ endpoint: 'http://127.0.0.1:8000/inference', audioBase64: '' })).ok === false);
check('transcribing without an endpoint is refused', (await AI.transcribe({ audioBase64: audio })).ok === false);

/* --------------------------------------------------------- renderer alpha check */

import fs from 'node:fs';
const appSource = fs.readFileSync(path.join(root, 'src', 'renderer', 'app.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(root, 'src', 'renderer', 'index.html'), 'utf8');
check('the AI panel exists in the markup', /id="aiPanel"/.test(htmlSource) && /id="aiMic"/.test(htmlSource));
check('the sidebar has an assistant button', /id="sideAssistant"/.test(htmlSource));
check('wireAssistant() is called at boot', /wireAssistant\(\);/.test(appSource));
check('Ctrl+Shift+A is wired in the renderer', /mod && e\.shiftKey && key === 'a'/.test(appSource));
check('the settings page offers a local model picker', /id="setAiEndpoint"/.test(appSource) && /id="aiDetectApi"/.test(appSource));
check('the assistant reports itself in diagnostics', /function aiDiagnosticsLine/.test(appSource) && /ai: \(typeof aiDiagnosticsLine/.test(appSource));
check('tool calls are executed in the renderer', /function aiExecuteTool/.test(appSource));
check('a broken page is described to the model, not ordered about', /page_state: site-error/.test(appSource) && !/Tell the user the site failed/.test(appSource));
check('the model is told which language the user writes in', /answer in \$\{language\}/.test(appSource));
check('the microphone records 16 kHz WAV', /encodeWav16k/.test(appSource) && /16000/.test(appSource));

console.log(`\n${passed}/${passed + failures.length} checks passed`);
if (failures.length) { console.log(`failed: ${failures.join(', ')}`); process.exit(1); }
