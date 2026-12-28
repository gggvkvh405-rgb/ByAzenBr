/**
 * ByAzen brand mark — single source of truth.
 *
 * The mark is a thin, architectural "winged N": a left stem, a long diagonal,
 * a crossbar and a short right stem. The icon adds a quiet starfield, because
 * every ByAzen surface is a night sky.
 *
 * Geometry lives in a 100 x 100 space and is reused by the SVG writer, the PNG
 * rasteriser and (through the generated SVG files) the user interface.
 */

export const VIEWBOX = 100;

/** Strokes in the 100 x 100 space: [x1, y1, x2, y2, width]. */
export const STROKES = [
  [19, 18, 19, 82, 6.0], // left stem
  [19, 18, 81, 82, 5.2], // long diagonal
  [19, 50, 50, 50, 4.6], // crossbar (meets the diagonal exactly at 50,50)
  [81, 50, 81, 82, 5.6], // short right stem
];

/** Backwards-compatible plain segment list (x1, y1, x2, y2). */
export const SEGMENTS = STROKES.map(([x1, y1, x2, y2]) => [x1, y1, x2, y2]);

/** Stars scattered across the icon background: [x, y, radius, opacity]. */
export const STARS = [
  [86, 34, 1.5, 0.5],
  [67, 12, 1.1, 0.4],
  [91, 62, 1.15, 0.34],
  [55, 7, 0.85, 0.3],
  [74, 74, 0.95, 0.26],
  [12, 88, 1.0, 0.22],
  [30, 9, 0.8, 0.24],
];

/** The one brighter sparkle next to the monogram: x, y, radius. */
export const SPARKLE = { x: 76, y: 22, r: 7.4, waist: 0.16 };

/** Eight-point polygon for the sparkle (concave four-point star). */
export function sparklePoints({ x, y, r, waist = 0.16 }) {
  const d = r * waist;
  return [
    [x, y - r],
    [x + d, y - d],
    [x + r, y],
    [x + d, y + d],
    [x, y + r],
    [x - d, y + d],
    [x - r, y],
    [x - d, y - d],
  ];
}

const round = (n) => Number(n.toFixed(3));

/** The bare glyph: white strokes on a transparent background. */
export function markSVG({ size = 100, color = '#ffffff', scale = 1 } = {}) {
  const lines = STROKES.map(
    ([x1, y1, x2, y2, w]) =>
      `    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${round(w * scale)}" />`,
  ).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-linecap="round">
  <g>
${lines}
  </g>
</svg>
`;
}

/**
 * The application icon: the glyph in white on a soft black squircle with a
 * starfield. `bleed` controls how much of the square the glyph occupies.
 */
export function iconSVG({ size = 512, bleed = 0.55, radius = 0.235, withStars = true } = {}) {
  const s = (size * bleed) / VIEWBOX;
  const offset = (size - VIEWBOX * s) / 2;
  const inner = size * 0.006;
  const corners = round(size * radius);

  const starLayer = withStars
    ? `<g fill="#ffffff">
${STARS.map(([x, y, r, a]) => `    <circle cx="${round(x * 0.01 * size)}" cy="${round(y * 0.01 * size)}" r="${round(r * 0.01 * size)}" fill-opacity="${a}" />`).join('\n')}
  </g>
  <polygon fill="#ffffff" fill-opacity="0.92" points="${sparklePoints(SPARKLE)
    .map(([px, py]) => `${round(px * 0.01 * size)},${round(py * 0.01 * size)}`)
    .join(' ')}" />`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <linearGradient id="byazen-bg" x1="1" y1="0" x2="0.05" y2="1">
      <stop offset="0" stop-color="#2b2b33" />
      <stop offset="0.46" stop-color="#121216" />
      <stop offset="1" stop-color="#040406" />
    </linearGradient>
    <radialGradient id="byazen-glow" cx="0.76" cy="0.16" r="0.72">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.12" />
      <stop offset="0.55" stop-color="#ffffff" stop-opacity="0.03" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="byazen-vignette" cx="0.5" cy="0.55" r="0.72">
      <stop offset="0.55" stop-color="#000000" stop-opacity="0" />
      <stop offset="1" stop-color="#000000" stop-opacity="0.55" />
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${corners}" fill="url(#byazen-bg)" />
  <rect width="${size}" height="${size}" rx="${corners}" fill="url(#byazen-vignette)" />
  <rect width="${size}" height="${size}" rx="${corners}" fill="url(#byazen-glow)" />
  ${starLayer}
  <rect x="${round(inner)}" y="${round(inner)}" width="${round(size - inner * 2)}" height="${round(
    size - inner * 2,
  )}" rx="${round(corners - inner)}" fill="none" stroke="#ffffff" stroke-opacity="0.1" stroke-width="${round(size * 0.005)}" />
  <g transform="translate(${round(offset)} ${round(offset)}) scale(${round(s)})" fill="none" stroke="#ffffff" stroke-linecap="round">
${STROKES.map(([x1, y1, x2, y2, w]) => `    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}" />`).join('\n')}
  </g>
</svg>
`;
}

export const ICON_GRADIENT_STOPS = [
  { t: 0, color: [43, 43, 51] },
  { t: 0.46, color: [18, 18, 22] },
  { t: 1, color: [4, 4, 6] },
];
