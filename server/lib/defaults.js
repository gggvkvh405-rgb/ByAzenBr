/**
 * Дефолтные значения ByAzen: настройки стартовой страницы, движки поиска, плитки.
 * Единый источник правды и для сервера, и для клиента.
 */

export const SEARCH_ENGINES = [
  {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    template: 'https://duckduckgo.com/?q={query}',
    bangs: 'https://duckduckgo.com/?q={query}',
  },
  { id: 'google', label: 'Google', template: 'https://www.google.com/search?q={query}' },
  { id: 'bing', label: 'Bing', template: 'https://www.bing.com/search?q={query}' },
  { id: 'brave', label: 'Brave Search', template: 'https://search.brave.com/search?q={query}' },
  { id: 'yandex', label: 'Яндекс', template: 'https://yandex.ru/search/?text={query}' },
  { id: 'mojeek', label: 'Mojeek', template: 'https://www.mojeek.com/search?q={query}' },
  { id: 'startpage', label: 'Startpage', template: 'https://www.startpage.com/sp/search?query={query}' },
];

export const WALLPAPERS = [
  { id: 'manga-noir', label: 'Manga Noir', file: 'assets/wallpapers/manga-noir.jpg', kind: 'image' },
  { id: 'void-dust', label: 'Void Dust', file: 'assets/wallpapers/void-dust.jpg', kind: 'image' },
  { id: 'starfield', label: 'Starfield (CSS)', file: null, kind: 'css' },
  { id: 'eclipse', label: 'Eclipse (CSS)', file: null, kind: 'css' },
  { id: 'carbon', label: 'Carbon (CSS)', file: null, kind: 'css' },
  { id: 'plain', label: 'Plain black', file: null, kind: 'css' },
];

export const THEMES = [
  { id: 'midnight', label: 'Midnight', hint: 'Чёрный + серебро' },
  { id: 'graphite', label: 'Graphite', hint: 'Графит, мягкий контраст' },
  { id: 'paper', label: 'Paper', hint: 'Светлая тема' },
  { id: 'contrast', label: 'Noir HC', hint: 'Максимальный контраст' },
];

export const ACCENTS = [
  { id: 'silver', label: 'Silver', value: '#e6e8ec' },
  { id: 'ice', label: 'Ice', value: '#9db8d8' },
  { id: 'violet', label: 'Violet', value: '#b39ddb' },
  { id: 'amber', label: 'Amber', value: '#d8b98a' },
  { id: 'mint', label: 'Mint', value: '#8fd3bd' },
  { id: 'rose', label: 'Rose', value: '#d99a9a' },
];

/** Плитки быстрый категорий как на макете: Video / Messenger / Social / Code / Cloud */
export const DEFAULT_TILES = [
  { id: 'video', label: 'Video', icon: 'video', url: 'https://www.youtube.com' },
  { id: 'messenger', label: 'Messenger', icon: 'chat', url: 'https://web.telegram.org' },
  { id: 'social', label: 'Social', icon: 'globe', url: 'https://old.reddit.com' },
  { id: 'code', label: 'Code', icon: 'code', url: 'https://github.com' },
  { id: 'cloud', label: 'Cloud', icon: 'cloud', url: 'https://archive.org' },
];

/** Сайты, которые прокси-движок переносит лучше всего — подсказка в «Открыть напрямую». */
export const POPULAR_SITES = [
  { host: 'github.com', label: 'GitHub', icon: 'code' },
  { host: 'old.reddit.com', label: 'Reddit', icon: 'globe' },
  { host: 'archive.org', label: 'Internet Archive', icon: 'cloud' },
  { host: 'wikipedia.org', label: 'Wikipedia', icon: 'globe' },
  { host: 'news.ycombinator.com', label: 'Hacker News', icon: 'chat' },
  { host: 'duckduckgo.com', label: 'DuckDuckGo', icon: 'search' },
  { host: 'developer.mozilla.org', label: 'MDN', icon: 'code' },
  { host: 'stackoverflow.com', label: 'Stack Overflow', icon: 'code' },
  { host: 'youtube.com', label: 'YouTube', icon: 'video' },
  { host: 't.me', label: 'Telegram', icon: 'chat' },
  { host: 'openstreetmap.org', label: 'OpenStreetMap', icon: 'globe' },
  { host: 'arxiv.org', label: 'arXiv', icon: 'cloud' },
];

export const DEFAULT_SETTINGS = {
  version: 1,
  ui: {
    theme: 'midnight',
    accent: 'silver',
    density: 'comfortable',
    showClockSeconds: false,
    clock24: true,
    language: 'ru',
  },
  start: {
    wallpaper: 'manga-noir',
    customWallpaper: '',
    alignment: 'right',
    blur: 0,
    dim: 18,
    stars: true,
    starDensity: 1,
    showTiles: true,
    tileStyle: 'circle',
    showRecent: false,
    showNote: false,
    note: '',
    slogan: 'Search or enter address',
  },
  browser: {
    searchEngine: 'duckduckgo',
    homePage: 'byazen://newtab',
    engineMode: 'proxy',
    httpsFirst: true,
    stripTracking: true,
    doNotTrack: true,
    blockThirdPartyCookies: true,
    isolation: 'compat',
    userAgent: 'auto',
    images: true,
    searchSuggestions: true,
    allowLocal: false,
    zoom: 1,
    tabLimitWarn: 25,
  },
  privacy: {
    history: true,
    persistTabs: true,
    clearOnExit: false,
  },
  shortcuts: {},
};

/** Глубокое слияние пользовательских настроек поверх дефолтных (без потери новых полей). */
export function mergeSettings(base = DEFAULT_SETTINGS, patch = {}) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(patch || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof out[key] === 'object' && out[key] !== null && !Array.isArray(out[key])) {
      out[key] = mergeSettings(out[key], value);
    } else if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}
