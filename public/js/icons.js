/**
 * Иконки ByAzen — один источник SVG на весь интерфейс (монохром, 24×24, stroke 1.6).
 * Никаких внешних шрифтов и зависимостей.
 */

const S = (paths, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${paths}</svg>`;

export const ICONS = {
  search: S('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>'),
  reload: S('<path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 5v6h-6"/>'),
  back: S('<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>'),
  forward: S('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>'),
  home: S('<path d="m4 10 8-6 8 6v9a1.6 1.6 0 0 1-1.6 1.6H15V14H9v6.6H5.6A1.6 1.6 0 0 1 4 19z"/>'),
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  close: S('<path d="M18 6 6 18M6 6l12 12"/>'),
  minus: S('<path d="M5 12h14"/>'),
  square: S('<rect x="5" y="5" width="14" height="14" rx="2"/>'),
  pencil: S('<path d="M4 20h4L20 8a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m15 6 3 3"/>'),
  cog: S('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/>'),
  star: S('<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9L3.5 9.8l5.9-.8z"/>'),
  'star-filled': S('<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9L3.5 9.8l5.9-.8z"/>', 'fill="currentColor"'),
  clock: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.4V12l3.4 2.2"/>'),
  bookmark: S('<path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4-6.5 4v-16a1 1 0 0 1 1-1z"/>'),
  download: S('<path d="M12 3.5v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 19.5h15"/>'),
  menu: S('<circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none"/>'),
  shield: S('<path d="M12 3 5 5.8v5.4c0 4.4 3 7.6 7 9.8 4-2.2 7-5.4 7-9.8V5.8z"/>'),
  globe: S('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.4 3.4 5.4 3.4 8.5S14.4 18.1 12 20.5c-2.4-2.4-3.4-5.4-3.4-8.5S9.6 5.9 12 3.5z"/>'),
  video: S('<rect x="2.5" y="6" width="13" height="12" rx="2.4"/><path d="m15.5 12 6-3.6v7.2l-6-3.6z"/>'),
  chat: S('<path d="M20 12.5c0 4-3.6 7-8 7-1.1 0-2.2-.2-3.1-.5L4 20.5l1.7-4A6.7 6.7 0 0 1 4 12.5c0-4 3.6-7 8-7s8 3 8 7z"/>'),
  cloud: S('<path d="M7.5 18.5h9.7a3.8 3.8 0 0 0 .4-7.6 5.6 5.6 0 0 0-10.7-1.4 3.9 3.9 0 0 0 .6 9z"/>'),
  code: S('<path d="m8.5 8.5-4 3.5 4 3.5"/><path d="m15.5 8.5 4 3.5-4 3.5"/><path d="m13.5 5-3 14"/>'),
  reader: S('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/>'),
  external: S('<path d="M14 4h6v6"/><path d="m10.5 13.5 9.5-9.5"/><path d="M19 14v5a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 19V6.6A1.6 1.6 0 0 1 5.6 5H11"/>'),
  trash: S('<path d="M4.5 7.5h15"/><path d="M9.5 7.5V5h5v2.5"/><path d="M6.5 7.5 7.4 20h9.2l.9-12.5"/><path d="M10 11v6M14 11v6"/>'),
  chevron: S('<path d="m9 6 6 6-6 6"/>'),
  chevronDown: S('<path d="m6 9 6 6 6-6"/>'),
  check: S('<path d="m5 12.5 4.5 4.5L19 7"/>'),
  alert: S('<path d="M12 4.5 21 19.5H3z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>'),
  eye: S('<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  'eye-off': S('<path d="M4 4l16 16"/><path d="M9.9 6.9A8.7 8.7 0 0 1 12 6.5c6 0 9.5 5.5 9.5 5.5a17 17 0 0 1-2.6 3.2"/><path d="M6.3 8.4A16.4 16.4 0 0 0 2.5 12S6 17.5 12 17.5c1 0 2-.2 2.8-.5"/>'),
  lock: S('<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  unlock: S('<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7"/>'),
  sliders: S('<path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2"/><circle cx="10" cy="16" r="2"/>'),
  copy: S('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5.5A1.5 1.5 0 0 0 4 5v8.5A1.5 1.5 0 0 0 5.5 15H6"/>'),
  pin: S('<path d="M9 4h6l-1 5 3.5 3.5H5.5L9 9z"/><path d="M12 12.5v8"/>'),
  grid: S('<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>'),
  window: S('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9.5h17"/>'),
  layers: S('<path d="m12 3 8.5 4.5L12 12 3.5 7.5z"/><path d="m4.5 12 7.5 4 7.5-4"/><path d="m4.5 16 7.5 4 7.5-4"/>'),
  incognito: S('<path d="M3.5 8.5h17"/><path d="M6 12.5c1.4-1 2.6-1.5 3.6-1.5s2 .5 2.4 1.5"/><path d="M14 12.5c1-.8 2-1.5 3-1.5"/>'),
  wifi: S('<path d="M4 9a12 12 0 0 1 16 0"/><path d="M7 12.5a7.5 7.5 0 0 1 10 0"/><path d="M10 16a3 3 0 0 1 4 0"/><circle cx="12" cy="19" r=".8" fill="currentColor"/>'),
  bolt: S('<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>'),
  image: S('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17.5 4.5-4.5 3.5 3 2.5-2 4 4"/>'),
};

/** Логотип-марка ByAzen: белый геометрический «A»-флаг. */
export const LOGO_MARK = `<svg viewBox="0 0 100 100" class="mark" aria-label="ByAzen" role="img">
  <g fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="butt" stroke-linejoin="miter">
    <path d="M50 9 17 81"/><path d="M50 9 66 45"/><path d="M17 81 84 33"/><path d="M66 45 84 81"/>
  </g>
</svg>`;

export function icon(name, cls = '') {
  const svg = ICONS[name] || ICONS.globe;
  return cls ? svg.replace('<svg ', `<svg class="${cls}" `) : svg;
}
