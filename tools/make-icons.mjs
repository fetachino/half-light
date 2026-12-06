/**
 * Half-Light — icon builder.
 *
 * Rasterises the mark (a sun half-set on a dark horizon) into real PNG bytes,
 * then wraps the 32px version in an ICO container. No image libraries, no
 * dependencies: just a tiny PNG encoder and a lot of supersampling.
 *
 *   node tools/make-icons.mjs
 */

import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "assets");

const INK = [0x14, 0x16, 0x1b];
const SUN = [0xf2, 0xa6, 0x5a];
const LINE = [0xf2, 0xed, 0xe3];
const STAR = [0xe9, 0xef, 0xff];

const STARS = [
  [0.26, 0.25, 0.011],
  [0.75, 0.29, 0.009],
  [0.41, 0.19, 0.007],
  [0.62, 0.14, 0.006],
  [0.86, 0.40, 0.007],
  [0.17, 0.40, 0.006],
];

const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

const dist = (x, y, cx, cy) => Math.hypot(x - cx, y - cy);

// Signed distance to a rounded rectangle centred at (cx, cy).
function roundedRectSDF(x, y, cx, cy, half, radius) {
  const dx = Math.abs(x - cx) - (half - radius);
  const dy = Math.abs(y - cy) - (half - radius);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) - radius;
}

// One colour sample at a normalised coordinate.
function sample(u, v) {
  if (roundedRectSDF(u, v, 0.5, 0.5, 0.5, 0.22) > 0) return null;

  let rgb = INK;

  // Warm bloom around the disc.
  const bloom = Math.max(0, 1 - dist(u, v, 0.5, 0.5) / 0.62);
  rgb = mix(rgb, SUN, bloom * bloom * 0.34);

  // Stars, above the horizon only.
  for (const [sx, sy, sr] of STARS) {
    if (dist(u, v, sx, sy) < sr) rgb = mix(rgb, STAR, 0.7);
  }

  // The sun.
  if (dist(u, v, 0.5, 0.5) <= 0.235) rgb = SUN;

  // The horizon: everything below the line belongs to the dark.
  if (v >= 0.5) rgb = mix(rgb, INK, 1);

  // And a hairline of light along it.
  if (Math.abs(v - 0.5) < 0.0085) rgb = mix(rgb, LINE, 0.5);

  return rgb;
}

function renderRGBA(size) {
  const SS = 4;
  const out = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;

      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          const c = sample(u, v);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          a += 1;
        }
      }

      const total = SS * SS;
      const i = (y * size + x) * 4;
      out[i] = a ? Math.round(r / a) : 0;
      out[i + 1] = a ? Math.round(g / a) : 0;
      out[i + 2] = a ? Math.round(b / a) : 0;
      out[i + 3] = Math.round((a / total) * 255);
    }
  }

  return out;
}

/* ------------------------------------------------------------ PNG encoder */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);

  return Buffer.concat([length, body, crc]);
}

function encodePNG(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);

  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function encodeICO(png, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);

  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);

  return Buffer.concat([header, entry, png]);
}

/* ---------------------------------------------------------------- build */

mkdirSync(OUT, { recursive: true });

const build = (size, file) => {
  const png = encodePNG(size, renderRGBA(size));
  writeFileSync(join(OUT, file), png);
  console.log("  " + file.padEnd(24) + size + "×" + size + "  " + png.length + " bytes");
  return png;
};

console.log("Half-Light icons:");
const icoPNG = encodePNG(32, renderRGBA(32));
writeFileSync(join(OUT, "favicon.ico"), encodeICO(icoPNG, 32));
console.log("  favicon.ico              32×32  " + (icoPNG.length + 22) + " bytes");

build(180, "apple-touch-icon.png");
build(192, "icon-192.png");
build(512, "icon-512.png");
console.log("Done.");