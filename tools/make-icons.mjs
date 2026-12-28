#!/usr/bin/env node
/**
 * Generates every ByAzen icon asset from the geometry in tools/mark.mjs.
 *
 *   node tools/make-icons.mjs
 *
 * No dependencies: the PNG encoder and the (supersampled) rasteriser are
 * implemented here with plain Node APIs so the repo stays portable.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import {
  ICON_GRADIENT_STOPS,
  SPARKLE,
  STARS,
  STROKES,
  VIEWBOX,
  iconSVG,
  markSVG,
  sparklePoints,
} from './mark.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SS = 4; // supersampling factor per axis

/* ------------------------------------------------------------------ colour */

const mixStops = (t, stops) => {
  const clamped = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i += 1) {
    if (clamped <= stops[i].t) {
      const a = stops[i - 1];
      const b = stops[i];
      const k = (clamped - a.t) / (b.t - a.t || 1);
      return a.color.map((c, j) => c + (b.color[j] - c) * k);
    }
  }
  return stops[stops.length - 1].color.slice();
};

/* --------------------------------------------------------------- geometry */

function roundedRectDistance(x, y, size, radius) {
  const half = size / 2;
  const qx = Math.abs(x - half) - (half - radius);
  const qy = Math.abs(y - half) - (half - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

function segmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/* ------------------------------------------------------------------ raster */

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function render(
  size,
  { bleed = 0.55, radiusRatio = 0.235, background = true, withStars = true, strokeScale = 1 } = {},
) {
  const px = size * SS;
  const radius = size * radiusRatio;
  const scale = (size * bleed) / VIEWBOX;
  const offset = (size - VIEWBOX * scale) / 2;
  const borderInset = size * 0.006;
  const borderWidth = Math.max(SS * 0.75, size * 0.005);
  const glowRadius = size * 0.72;
  const vignetteRadius = size * 0.72;
  const sparkle = sparklePoints({
    x: (SPARKLE.x / 100) * size,
    y: (SPARKLE.y / 100) * size,
    r: (SPARKLE.r / 100) * size,
    waist: SPARKLE.waist,
  });
  const stars = withStars
    ? STARS.map(([x, y, r, a]) => ({
        cx: (x / 100) * size,
        cy: (y / 100) * size,
        r: Math.max(size * 0.0035, (r / 100) * size),
        a,
      }))
    : [];
  const showSparkle = withStars && size >= 48;
  const showStars = withStars && size >= 64;

  // premultiplied float accumulation
  const acc = new Float64Array(px * px * 4);

  for (let y = 0; y < px; y += 1) {
    for (let x = 0; x < px; x += 1) {
      const cx = x / SS + 0.5 / SS;
      const cy = y / SS + 0.5 / SS;

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (background) {
        const d = roundedRectDistance(cx, cy, size, radius);
        if (d <= 0) {
          const t = ((size - cx) / size) * 0.5 + (cy / size) * 0.5;
          const [cr, cg, cb] = mixStops(t, ICON_GRADIENT_STOPS);
          r = cr;
          g = cg;
          b = cb;
          a = 1;

          // soft glow in the upper right corner
          const gd = Math.hypot(cx - size * 0.78, cy - size * 0.14) / glowRadius;
          const glow = gd >= 1 ? 0 : 0.12 * Math.max(0, 1 - gd) ** 2;
          if (glow > 0) {
            r += (255 - r) * glow;
            g += (255 - g) * glow;
            b += (255 - b) * glow;
          }

          // vignette: darker towards the edges
          const vd = Math.hypot(cx - size / 2, cy - size * 0.55) / vignetteRadius;
          if (vd > 0.55) {
            const k = Math.min(1, (vd - 0.55) / 0.45) * 0.5;
            r *= 1 - k;
            g *= 1 - k;
            b *= 1 - k;
          }

          // hairline inner border
          if (Math.abs(d + borderInset) <= borderWidth / 2) {
            const k = 0.1;
            r += (255 - r) * k;
            g += (255 - g) * k;
            b += (255 - b) * k;
          }

          // stars
          if (showStars) {
            for (const star of stars) {
              const sd = Math.hypot(cx - star.cx, cy - star.cy);
              if (sd <= star.r) {
                const k = star.a;
                r += (255 - r) * k;
                g += (255 - g) * k;
                b += (255 - b) * k;
              }
            }
          }
          if (showSparkle && pointInPolygon(cx, cy, sparkle)) {
            const k = 0.92;
            r += (255 - r) * k;
            g += (255 - g) * k;
            b += (255 - b) * k;
          }
        }
      }

      // glyph strokes
      for (const [x1, y1, x2, y2, w] of STROKES) {
        const dist = segmentDistance(
          cx,
          cy,
          x1 * scale + offset,
          y1 * scale + offset,
          x2 * scale + offset,
          y2 * scale + offset,
        );
        if (dist <= (w * strokeScale * scale) / 2) {
          r = 255;
          g = 255;
          b = 255;
          a = 1;
          break;
        }
      }

      const i = (y * px + x) * 4;
      acc[i] = r;
      acc[i + 1] = g;
      acc[i + 2] = b;
      acc[i + 3] = a * 255;
    }
  }

  // box filter down to the output resolution
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const i = ((y * SS + sy) * px + (x * SS + sx)) * 4;
          r += acc[i];
          g += acc[i + 1];
          b += acc[i + 2];
          a += acc[i + 3];
        }
      }
      const n = SS * SS;
      r /= n;
      g /= n;
      b /= n;
      a /= n;
      const o = (y * size + x) * 4;
      // premultiplied -> straight alpha
      const alpha = a / 255;
      out[o] = alpha > 0 ? Math.min(255, Math.round(r / alpha)) : 0;
      out[o + 1] = alpha > 0 ? Math.min(255, Math.round(g / alpha)) : 0;
      out[o + 2] = alpha > 0 ? Math.min(255, Math.round(b / alpha)) : 0;
      out[o + 3] = Math.round(a);
    }
  }
  return out;
}

/* -------------------------------------------------------------- png writer */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePNG(rgba, width, height) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const write = (path, data) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
  const kb = typeof data === 'string' ? Buffer.byteLength(data) / 1024 : data.length / 1024;
  console.log(`  ${path.replace(ROOT + '/', '')}  ${kb.toFixed(1)} kB`);
};

/* -------------------------------------------------------------------- main */

console.log('ByAzen icon build');

write(join(ROOT, 'assets/mark.svg'), markSVG({ size: 100 }));
write(join(ROOT, 'assets/icon.svg'), iconSVG({ size: 512 }));

const targets = [
  ['assets/icon.png', 512, { bleed: 0.55 }],
  ['build/icon.png', 1024, { bleed: 0.55 }],
  ['build/icons/1024x1024.png', 1024, { bleed: 0.55 }],
  ['build/icons/512x512.png', 512, { bleed: 0.55 }],
  ['build/icons/256x256.png', 256, { bleed: 0.56 }],
  ['build/icons/128x128.png', 128, { bleed: 0.58 }],
  ['build/icons/64x64.png', 64, { bleed: 0.6 }],
  ['build/icons/48x48.png', 48, { bleed: 0.62 }],
  ['build/icons/32x32.png', 32, { bleed: 0.64, withStars: false }],
  ['build/icons/16x16.png', 16, { bleed: 0.7, withStars: false, strokeScale: 1.25 }],
];

for (const [relative, size, options] of targets) {
  const rgba = render(size, options);
  write(join(ROOT, relative), encodePNG(rgba, size, size));
}

// A white-on-transparent glyph, handy for favicons and social previews.
const glyph = encodePNG(render(256, { background: false, bleed: 0.8, withStars: false }), 256, 256);
write(join(ROOT, 'assets/mark-256.png'), glyph);

console.log('done');
