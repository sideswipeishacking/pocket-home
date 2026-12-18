/**
 * Minimal PNG encoder for sprites: indexed colour (palette + tRNS), whole-number scaling with
 * nearest neighbour, zlib "stored" blocks (no compression library needed). Pure, so it runs in
 * the app, the Android widget task and unit tests alike.
 */
import { runsToPaths, type PixelRun, type Sprite } from './generate';
import { SPRITE_SIZE } from './templates';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i += 1) {
    crc = (CRC_TABLE[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + (bytes[i] ?? 0)) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function zlibStored(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  let o = 0;
  out[o++] = 0x78;
  out[o++] = 0x01;
  for (let i = 0; i < blocks; i += 1) {
    const start = i * 65535;
    const len = Math.min(65535, data.length - start);
    out[o++] = i === blocks - 1 ? 1 : 0;
    out[o++] = len & 0xff;
    out[o++] = (len >>> 8) & 0xff;
    out[o++] = ~len & 0xff;
    out[o++] = (~len >>> 8) & 0xff;
    out.set(data.subarray(start, start + len), o);
    o += len;
  }
  const check = adler32(data);
  out[o++] = (check >>> 24) & 0xff;
  out[o++] = (check >>> 16) & 0xff;
  out[o++] = (check >>> 8) & 0xff;
  out[o++] = check & 0xff;
  return out;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

function parseHex(colour: string): [number, number, number, number] {
  if (colour === 'transparent') return [0, 0, 0, 0];
  const match = /^#([0-9a-f]{6})$/i.exec(colour);
  const value = match?.[1] ? parseInt(match[1], 16) : 0;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, 255];
}

/**
 * PNG bytes for an indexed image (palette + tRNS): `pixels` holds `width * height` palette
 * indices, row-major, and each is drawn as a `scale` x `scale` block (nearest neighbour).
 */
export function encodeIndexedPng(
  width: number,
  height: number,
  pixels: ArrayLike<number>,
  palette: readonly string[],
  scale = 1,
): Uint8Array {
  const outWidth = width * scale;
  const outHeight = height * scale;

  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, outWidth);
  hv.setUint32(4, outHeight);
  header[8] = 8; // bit depth
  header[9] = 3; // indexed colour
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const rgba = palette.map(parseHex);
  const plte = new Uint8Array(rgba.length * 3);
  const trns = new Uint8Array(rgba.length);
  rgba.forEach(([r, g, b, a], i) => {
    plte[i * 3] = r;
    plte[i * 3 + 1] = g;
    plte[i * 3 + 2] = b;
    trns[i] = a;
  });

  const raw = new Uint8Array(outHeight * (outWidth + 1));
  for (let y = 0; y < outHeight; y += 1) {
    const row = y * (outWidth + 1);
    raw[row] = 0; // filter: none
    const sy = Math.floor(y / scale);
    for (let x = 0; x < outWidth; x += 1) {
      raw[row + 1 + x] = pixels[sy * width + Math.floor(x / scale)] ?? 0;
    }
  }

  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', plte),
    chunk('tRNS', trns),
    chunk('IDAT', zlibStored(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** PNG bytes for a sprite at `size` px (rounded down to a whole multiple of 16, at least 16). */
export function encodeSpritePng(sprite: Sprite, size: number): Uint8Array {
  const scale = Math.max(1, Math.floor(size / SPRITE_SIZE));
  return encodeIndexedPng(SPRITE_SIZE, SPRITE_SIZE, sprite.pixels, sprite.palette, scale);
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += BASE64[(n >> 18) & 63];
    out += BASE64[(n >> 12) & 63];
    out += b === undefined ? '=' : BASE64[(n >> 6) & 63];
    out += c === undefined ? '=' : BASE64[n & 63];
  }
  return out;
}

/**
 * SVG markup for a sprite (crisp edges, one path per colour), used by Android widgets that take
 * an SVG string.
 */
export function spriteSvg(sprite: Sprite, size: number, runs: readonly PixelRun[]): string {
  const paths = runsToPaths(runs)
    .map((p) => `<path d="${p.d}" fill="${p.colour}"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges">${paths}</svg>`;
}
