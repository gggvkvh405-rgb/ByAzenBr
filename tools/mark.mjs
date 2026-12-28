/**
 * ByAzen brand mark — single source of truth.
 *
 * The mark is a thin, architectural "winged N": a left stem, a long diagonal,
 * a crossbar and a short right stem. Geometry lives in a 100 x 100 space and is
 * reused by the SVG writer, the PNG rasteriser and (through the generated SVG
 * files) the user interface.
 */

export const VIEWBOX = 100;

/** Line segments [x1, y1, x2, y2] in the 100 x 100 space. */
export const STROKES = [
  [16, 14, 16, 86], // left stem
  [16, 14, 84, 86], // long diagonal
  [16, 50, 50, 50], // crossbar (meets the diagonal exactly at 50,50)
  [84, 50, 84, 86], // short right stem
];

const round = (n) => Number(n.toFixed(3));

/** The bare glyph: white strokes on a transparent background. */
export function markSVG({ size = 100, stroke = 5, color = '#ffffff' } = {}) {
  const lines = STROKES.map(
    ([x1, y1, x2, y2]) =>
      `    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`,
  ).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round">
  <g>
${lines}
  </g>
</svg>
`;
}

/**
 * The application icon: the glyph in white on a soft black squircle.
 * `bleed` controls how much of the square the glyph occupies.
 */
export function iconSVG({ size = 512, bleed = 0.56, stroke = 5, radius = 112 } = {}) {
  const s = (size * bleed) / VIEWBOX;
  const offset = (size - VIEWBOX * s) / 2;
  const lineWidth = round(stroke * s);
  const inner = round(3);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <linearGradient id="byazen-bg" x1="1" y1="0" x2="0.05" y2="1">
      <stop offset="0" stop-color="#2a2a30" />
      <stop offset="0.48" stop-color="#111114" />
      <stop offset="1" stop-color="#040405" />
    </linearGradient>
    <radialGradient id="byazen-glow" cx="0.78" cy="0.14" r="0.75">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.10" />
      <stop offset="0.55" stop-color="#ffffff" stop-opacity="0.02" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#byazen-bg)" />
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#byazen-glow)" />
  <rect x="${inner}" y="${inner}" width="${size - inner * 2}" height="${size - inner * 2}" rx="${radius - inner}" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="${round(size * 0.006)}" />
  <g transform="translate(${round(offset)} ${round(offset)}) scale(${round(s)})" fill="none" stroke="#ffffff" stroke-width="${round(stroke)}" stroke-linecap="round">
${STROKES.map(([x1, y1, x2, y2]) => `    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`).join('\n')}
  </g>
</svg>
`;
}

export const ICON_GRADIENT_STOPS = [
  { t: 0, color: [42, 42, 48] },
  { t: 0.48, color: [17, 17, 20] },
  { t: 1, color: [4, 4, 5] },
];
