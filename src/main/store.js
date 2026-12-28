'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Tiny JSON store with atomic writes and a debounced persist. The renderer owns
 * the shape of `state`; the main process owns `downloads`.
 */
class Store {
  constructor(file) {
    this.file = file;
    this.data = this.read();
    this.timer = null;
  }

  read() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  persistNow() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const temporary = `${this.file}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(this.data));
      fs.renameSync(temporary, this.file);
    } catch (error) {
      console.error('ByAzen: could not persist state', error);
    }
  }

  persist(delay = 400) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.persistNow(), delay);
  }

  get state() {
    return this.data.state || null;
  }

  setState(state) {
    if (!state || typeof state !== 'object') return;
    this.data.state = state;
    this.persist(300);
  }

  get downloads() {
    return Array.isArray(this.data.downloads) ? this.data.downloads : [];
  }

  setDownloads(downloads) {
    this.data.downloads = downloads.slice(0, 300);
    this.persist(500);
  }
}

module.exports = Store;
