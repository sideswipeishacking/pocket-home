/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { categories } from '@/features/inventory/categories';

import { generateSprite, integerScale, Pixel, spriteRuns, spriteToAscii } from './generate';
import { fnv1a32, mulberry32, normaliseProductKey, spriteSeedFor } from './hash';
import { crc32, encodeSpritePng } from './png';
import { resolveSprite, spriteFieldsFor } from './product-sprite';
import { SPRITE_SIZE, templateNames, templates } from './templates';

describe('hashing', () => {
  it('matches the published FNV-1a 32 test vectors', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });

  it('hashes UTF-8 bytes, so umlauts are stable', () => {
    expect(fnv1a32('Müsli')).toBe(fnv1a32('Müsli'.normalize('NFC')));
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
    expect(values.slice(0, 3)).toMatchSnapshot();
  });
});

describe('generateSprite', () => {
  const accent = '#6FE3C4';

  it('never uses Math.random', () => {
    const spy = jest.spyOn(Math, 'random');
    generateSprite({ seed: 1, accent, templates: ['box', 'bag'] });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('is pure: the same input gives the same sprite', () => {
    const one = generateSprite({ seed: 123456, accent, templates: ['jar', 'can'] });
    const two = generateSprite({ seed: 123456, accent, templates: ['jar', 'can'] });
    expect(two).toEqual(one);
  });

  it('draws different products differently', () => {
    const rice = generateSprite({ seed: spriteSeedFor('rice'), accent, template: 'bag' });
    const pasta = generateSprite({ seed: spriteSeedFor('pasta'), accent, template: 'bag' });
    expect(rice.pixels).not.toEqual(pasta.pixels);
  });

  it.each(templateNames)('keeps the %s template rules', (template) => {
    for (let seed = 0; seed < 200; seed += 1) {
      const sprite = generateSprite({ seed: seed * 7919, accent, template });
      expect(sprite.pixels).toHaveLength(SPRITE_SIZE * SPRITE_SIZE);
      expect(sprite.pixels.filter((p) => p === Pixel.accent).length).toBeLessThanOrEqual(2);
      // Navy outline, base colour from the category accent and a darker second tone.
      expect(sprite.palette[Pixel.outline]).toBe('#0E1430');
      expect(sprite.palette[Pixel.base]).toBe(accent);
      expect(sprite.pixels).toContain(Pixel.outline);
      expect(sprite.pixels).toContain(Pixel.label);
      // Every body pixel of the template is filled; nothing is drawn outside shape + outline.
      const mask = templates[template].mask;
      sprite.pixels.forEach((value, index) => {
        const char = mask[Math.floor(index / SPRITE_SIZE)]?.[index % SPRITE_SIZE];
        if (char === '.') expect([Pixel.empty, Pixel.outline]).toContain(value);
        else expect([Pixel.empty, Pixel.outline]).not.toContain(value);
      });
    }
  });

  it('picks the template from the category list by seed', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 100; seed += 1) {
      seen.add(generateSprite({ seed, accent, templates: ['bottle', 'carton', 'can'] }).template);
    }
    expect([...seen].sort()).toEqual(['bottle', 'can', 'carton']);
  });

  it.each([
    ['Basmati Rice', null, 'food'],
    ['Vollmilch', 'Ja! Natürlich', 'dairy'],
    ['Spülmittel', null, 'cleaning'],
    ['Toilet paper', null, 'household'],
    ['Erdbeeren', null, 'produce'],
  ])('snapshot: %s', (name, brand, category) => {
    const fields = spriteFieldsFor(name, brand, category);
    const resolved = resolveSprite({ name, brand, category, ...fields });
    expect(resolved).not.toBeNull();
    expect(
      `${fields.sprite_template} ${fields.sprite_seed}\n${spriteToAscii(resolved!.sprite)}`,
    ).toMatchSnapshot();
  });

  it('merges pixels into runs without losing any', () => {
    const sprite = generateSprite({ seed: 99, accent, template: 'bottle' });
    const covered = spriteRuns(sprite).reduce((sum, run) => sum + run.width, 0);
    expect(covered).toBe(sprite.pixels.filter((p) => p !== Pixel.empty).length);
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
    const sprite = generateSprite({ seed: 7, accent: '#B79CFF', template: 'tube' });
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
