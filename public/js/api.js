/** Обёртки над серверным API + локальное зеркало в localStorage. */

const LS_KEY = 'byazen:mirror:v1';

async function request(method, path, body, opts = {}) {
  const init = { method, headers: {}, credentials: 'same-origin', ...opts };
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path, init);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.message || `HTTP ${res.status}`);
    err.code = data?.error || `HTTP_${res.status}`;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  state: () => request('GET', '/api/state'),
  config: () => request('GET', '/api/config'),
  health: () => request('GET', '/api/health'),
  saveSettings: (patch) => request('PUT', '/api/settings', patch),
  saveTabs: (tabs, activeTab) => request('PUT', '/api/tabs', { tabs, activeTab }),
  saveTiles: (tiles) => request('PUT', '/api/tiles', { tiles }),
  history: (q = '') => request('GET', `/api/history?q=${encodeURIComponent(q)}`),
  logHistory: (url, title) => request('POST', '/api/history', { url, title }),
  removeHistory: (id) => request('DELETE', `/api/history/${id}`),
  clearHistory: () => request('DELETE', '/api/history'),
  bookmarks: () => request('GET', '/api/bookmarks'),
  addBookmark: (payload) => request('POST', '/api/bookmarks', payload),
  updateBookmark: (id, patch) => request('PATCH', `/api/bookmarks/${id}`, patch),
  removeBookmark: (id) => request('DELETE', `/api/bookmarks/${id}`),
  downloads: () => request('GET', '/api/downloads'),
  addDownload: (payload) => request('POST', '/api/downloads', payload),
  removeDownload: (id) => request('DELETE', `/api/downloads/${id}`),
  clearDownloads: () => request('DELETE', '/api/downloads'),
  suggest: (q) => request('GET', `/api/suggest?q=${encodeURIComponent(q)}`),
  meta: (url) => request('GET', `/api/meta?url=${encodeURIComponent(url)}`),
  reader: (url) => request('GET', `/api/reader?url=${encodeURIComponent(url)}`),
  resolve: (q) => request('GET', `/api/resolve?q=${encodeURIComponent(q)}`),
  clearCookies: () => request('DELETE', '/api/cookies'),
  wipe: (what = 'all', cookies = false) => request('POST', '/api/wipe', { what, cookies }),
};

export const mirror = {
  write(obj) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  },
  read() {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    } catch {
      return null;
    }
  },
  clear() {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* noop */
    }
  },
};

export const offline = { on: false };
