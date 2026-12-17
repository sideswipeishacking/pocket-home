import { gridRects } from '@/sprites/rects';

import {
  artBytes,
  blankArt,
  CLEAR_PIXEL,
  decodePixels,
  drawArt,
  dropPosition,
  encodePixels,
  MAX_ART_BYTES,
  parseArt,
  SCENE_H,
  SCENE_W,
  serialiseArt,
  withPicture,
} from './art';

describe('pixel encoding', () => {
  it('round-trips palette indices, with 255 as a clear pixel', () => {
    const indices = [0, 1, 9, 10, 31, 255, 3];
    const text = encodePixels(indices);
    expect(text).toBe(`019av${CLEAR_PIXEL}3`);
    expect(Array.from(decodePixels(text))).toEqual(indices);
  });
});

describe('parseArt', () => {
  it('reads what serialiseArt writes, from an object or JSON text', () => {
    const art = withPicture(
      {
        ...blankArt('#112233', '#445566', 'tiles', 'check'),
        stamps: [{ id: 'sofa', x: 3, y: 4, flip: true }],
      },
      { w: 2, h: 2, palette: ['#ff0000', '#00ff00'], indices: [0, 1, 255, 0] },
    );
    const stored = serialiseArt(art);
    expect(parseArt(stored)).toEqual(art);
    expect(parseArt(JSON.stringify(stored))).toEqual(art);
    expect(stored).toEqual({
      v: 1,
      w: 2,
      h: 2,
      palette: ['#FF0000', '#00FF00'],
      pixels: '01.0',
      stamps: [{ id: 'sofa', x: 3, y: 4, flip: true }],
      wall: '#112233',
      floor: '#445566',
      wallStyle: 'tiles',
      floorStyle: 'check',
    });
  });

  it('rejects other versions and non-objects', () => {
    expect(parseArt(null)).toBeNull();
    expect(parseArt('not json')).toBeNull();
    expect(parseArt([1, 2])).toBeNull();
    expect(parseArt({ ...serialiseArt(blankArt()), v: 2 })).toBeNull();
  });

  it('drops a picture layer that does not match its size or palette', () => {
    const base = { v: 1, w: 2, h: 2, palette: ['#000000'], stamps: [] };
    expect(parseArt({ ...base, pixels: '000' })?.pixels).toBeNull();
    expect(parseArt({ ...base, pixels: '0001' })?.pixels).toBeNull(); // index 1 is not in the palette
    expect(parseArt({ ...base, pixels: '0.00' })?.pixels).toBe('0.00');
  });

  it('keeps valid stamps, rounds positions and drops junk', () => {
    const art = parseArt({
      v: 1,
      w: 48,
      h: 32,
      palette: ['bad', '#ABCDEF'],
      pixels: null,
      stamps: [
        { id: 'bed', x: 2.6, y: -500 },
        { x: 1 },
        'x',
        { id: 'plant', x: 1, y: 2, flip: 'yes' },
      ],
      wall: 'red',
      wallStyle: 'polka',
    });
    expect(art).toEqual({
      v: 1,
      w: 48,
      h: 32,
      palette: ['#ABCDEF'],
      pixels: null,
      stamps: [
        { id: 'bed', x: 3, y: -SCENE_H },
        { id: 'plant', x: 1, y: 2 },
      ],
    });
  });
});

describe('art size', () => {
  it('keeps the finest photo with a full palette well under the limit', () => {
    const indices = Array.from({ length: 96 * 64 }, (_, i) => i % 16);
    const palette = Array.from({ length: 16 }, (_, i) => `#${i.toString(16).repeat(6)}`);
    const art = withPicture(blankArt(), { w: 96, h: 64, palette, indices });
    const stamps = Array.from({ length: 40 }, (_, i) => ({ id: 'plant', x: i, y: i }));
    expect(artBytes({ ...art, stamps })).toBeLessThan(MAX_ART_BYTES);
  });
});

describe('drawing', () => {
  it('merges equal runs across rows into rectangles', () => {
    const rects = gridRects(3, 3, (x, y) => (x < 2 ? '#111111' : y === 1 ? '#222222' : null));
    expect(rects).toEqual([
      { x: 0, y: 0, w: 2, h: 3, c: '#111111' },
      { x: 2, y: 1, w: 1, h: 1, c: '#222222' },
    ]);
  });

  it('covers the whole scene with wall and floor, and stays inside it', () => {
    const art = { ...blankArt(), stamps: [{ id: 'sofa', x: 40, y: 20 }] };
    const { base } = drawArt(art);
    let area = 0;
    for (const r of base) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(SCENE_W);
      expect(r.y + r.h).toBeLessThanOrEqual(SCENE_H);
    }
    for (const r of drawArt(blankArt()).base) area += r.w * r.h;
    expect(area).toBe(SCENE_W * SCENE_H);
  });

  it('stretches a picture layer over the whole scene whatever its detail', () => {
    const art = withPicture(blankArt(), {
      w: 2,
      h: 2,
      palette: ['#FF0000'],
      indices: [0, 0, 0, 0],
    });
    const red = drawArt(art).base.filter((r) => r.c === '#FF0000');
    expect(red).toEqual([{ x: 0, y: 0, w: SCENE_W, h: SCENE_H, c: '#FF0000' }]);
  });

  it('moves animated stamps to two frames and reports lights when split', () => {
    const art = {
      ...blankArt(),
      stamps: [
        { id: 'plant', x: 2, y: 10 },
        { id: 'lamp', x: 20, y: 10, flip: true },
      ],
    };
    const joined = drawArt(art);
    const split = drawArt(art, { split: true });
    expect(joined.frameA).toHaveLength(0);
    expect(split.frameA.length).toBeGreaterThan(0);
    expect(split.frameB.length).toBeGreaterThan(0);
    expect(split.base.length).toBeLessThan(joined.base.length);
    expect(split.glows).toEqual([{ x: 20 + (8 - 1 - 4) + 0.5, y: 13.5, r: 9 }]);
  });

  it('drops new stamps on the floor or the wall, inside the scene', () => {
    expect(dropPosition('sofa')).toEqual({ x: 13, y: 17 });
    const wall = dropPosition('window');
    expect(wall.y + 14).toBeLessThan(25);
    expect(dropPosition('nope')).toEqual({ x: 0, y: 0 });
  });
});
