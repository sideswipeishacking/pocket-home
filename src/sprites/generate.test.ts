/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { categories } from '@/features/inventory/categories';
import { colors } from '@/theme/tokens';

import { buildSprite, integerScale, runsToPaths, spriteRuns, spriteToAscii } from './generate';
import { fnv1a32, mulberry32, normaliseProductKey, spriteSeedFor } from './hash';
import { spriteArt, spriteLibrary } from './library';
import { crc32, encodeSpritePng, spriteSvg } from './png';
import { SPRITE_SIZE } from './templates';

describe('hashing', () => {
  it('matches the published FNV-1a 32 test vectors', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });

  it('hashes UTF-8 bytes, so umlauts are stable', () => {
    expect(fnv1a32('Müsli')).toBe(fnv1a32('Müsli'.normalize('NFC')));
    expect(fnv1a32('Müsli')).not.toBe(fnv1a32('Musli'));
  });

  it('normalises the product key', () => {
    expect(normaliseProductKey('  Basmati   Rice ', null)).toBe('basmati rice');
    expect(normaliseProductKey('Rice', ' Happy Harvest ')).toBe('rice|happy harvest');
    expect(spriteSeedFor('RICE')).toBe(spriteSeedFor('rice '));
  });

  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const values = Array.from({ length: 1000 }, () => a());
    expect(values).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(values.slice(0, 3)).toEqual([
      0.6011037519201636, 0.44829055899754167, 0.8524657934904099,
    ]);
  });
});

describe('buildSprite', () => {
  const milk = spriteArt('milk')!;

  it('never uses Math.random', () => {
    const spy = jest.spyOn(Math, 'random');
    buildSprite(milk, 1);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('is pure: the same input gives the same sprite', () => {
    expect(buildSprite(milk, 123456, 'green')).toEqual(buildSprite(milk, 123456, 'green'));
  });

  it('only changes the label colour between brands', () => {
    const blue = buildSprite(milk, 1, 'blue');
    const red = buildSprite(milk, 1, 'red');
    expect(spriteToAscii(red)).toBe(spriteToAscii(blue));
    expect(red.palette).not.toEqual(blue.palette);
  });

  it('draws the navy outline around the silhouette', () => {
    const sprite = buildSprite(milk, 7);
    expect(sprite.palette[0]).toBe('transparent');
    expect(sprite.palette[1]).toBe(colors.outline);
    sprite.pixels.forEach((value, index) => {
      if (value === 0 || value === 1) return;
      const x = index % SPRITE_SIZE;
      const y = Math.floor(index / SPRITE_SIZE);
      // A coloured pixel never touches transparency directly.
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        expect(sprite.pixels[(y + dy) * SPRITE_SIZE + (x + dx)]).not.toBe(0);
      }
    });
  });

  it('merges pixels into runs and paths without losing any', () => {
    for (const art of spriteLibrary) {
      const sprite = buildSprite(art, 99);
      const runs = spriteRuns(sprite);
      const filled = sprite.pixels.filter((p) => p !== 0).length;
      expect(runs.reduce((sum, run) => sum + run.width, 0)).toBe(filled);
      const paths = runsToPaths(runs);
      // One path per colour, each made of `M x y h w v 1 h -w z` rectangles.
      expect(new Set(paths.map((p) => p.colour)).size).toBe(paths.length);
      const rects = paths.flatMap((p) => p.d.match(/M\d+ \d+h\d+v1h-\d+z/g) ?? []);
      expect(rects.join('')).toBe(paths.map((p) => p.d).join(''));
      expect(rects).toHaveLength(runs.length);
    }
  });
});

describe('scaling', () => {
  it('only uses whole-number scales', () => {
    expect(integerScale(15)).toBe(1);
    expect(integerScale(48)).toBe(3);
    expect(integerScale(50)).toBe(3);
    expect(integerScale(96)).toBe(6);
  });
});

describe('PNG export', () => {
  it.each([96, 192, 256])('writes a valid %ipx PNG', (size) => {
    const sprite = buildSprite(spriteArt('toothpaste')!, 7);
    const png = encodeSpritePng(sprite, size);
    const view = new DataView(png.buffer);
    expect([...png.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(String.fromCharCode(...png.slice(12, 16))).toBe('IHDR');
    expect(view.getUint32(16)).toBe(size);
    expect(view.getUint32(20)).toBe(size);
    // Every chunk's CRC checks out.
    let offset = 8;
    const types: string[] = [];
    while (offset < png.length) {
      const length = view.getUint32(offset);
      types.push(String.fromCharCode(...png.slice(offset + 4, offset + 8)));
      expect(view.getUint32(offset + 8 + length)).toBe(crc32(png, offset + 4, offset + 8 + length));
      offset += 12 + length;
    }
    expect(types).toEqual(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
  });

  it('writes an SVG with one crisp path per colour', () => {
    const sprite = buildSprite(spriteArt('cheese')!, 3);
    const runs = spriteRuns(sprite);
    const svg = spriteSvg(sprite, 48, runs);
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg.match(/<path /g)).toHaveLength(runsToPaths(runs).length);
  });
});

describe('categories', () => {
  it('match public.categories in the database migration', () => {
    const sql = readFileSync(
      join(__dirname, '../../supabase/migrations/20261215130000_household_schema.sql'),
      'utf8',
    );
    const rows = [
      ...sql.matchAll(/\('(\w+)',\s+'([^']+)',\s+'(#[0-9A-F]{6})',\s+array\[([^\]]+)\]/g),
    ].map((m) => ({
      key: m[1],
      label: m[2],
      accent: m[3],
      templates: m[4]!.split(',').map((t) => t.trim().replace(/'/g, '')),
    }));
    expect(rows).toEqual(
      categories.map(({ key, label, accent, templates: t }) => ({
        key,
        label,
        accent,
        templates: [...t],
      })),
    );
  });
});
