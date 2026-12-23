import {
  drawArt,
  FLOOR_Y,
  parseArt,
  SCENE_H,
  SCENE_W,
  serialiseArt,
} from '@/features/pixelart/art';
import { hexToRgb } from '@/sprites/rects';

import { colourFromWord, paintFromPhoto, PAINT_SWATCHES } from './colour';
import {
  BODY_LABELS,
  CAR_BODIES,
  CAR_EXTRAS,
  carScene,
  defaultLook,
  drawCar,
  EXTRA_LABELS,
  parseLook,
  WHEEL_LABELS,
  WHEEL_STYLES,
  type CarBody,
  type CarExtra,
  type CarLook,
} from './look';

const HEX = /^#[0-9A-F]{6}$/;
const look = (patch: Partial<CarLook> = {}): CarLook => ({ ...defaultLook('#C42A2F'), ...patch });

/** Colour of every pixel (null = clear), independent of palette order. */
function pixels(look: CarLook): (string | null)[] {
  const { palette, indices } = drawCar(look);
  return Array.from(indices, (i) => (i === 255 ? null : palette[i]!));
}

function subsets<T>(items: readonly T[]): T[][] {
  return Array.from({ length: 1 << items.length }, (_, mask) =>
    items.filter((_, i) => mask & (1 << i)),
  );
}

/** Bounding box of the car itself (the floor shadow row below the tyres left out). */
function bounds(look: CarLook) {
  const px = pixels(look);
  let x0 = SCENE_W;
  let x1 = -1;
  let y0 = SCENE_H;
  let y1 = -1;
  let filled = 0;
  for (let y = 0; y <= FLOOR_Y + 4; y += 1) {
    for (let x = 0; x < SCENE_W; x += 1) {
      if (!px[y * SCENE_W + x]) continue;
      filled += 1;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return { x0, x1, y0, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, filled };
}

describe('labels', () => {
  it('names every body, wheel style and extra', () => {
    expect(Object.keys(BODY_LABELS).sort()).toEqual([...CAR_BODIES].sort());
    expect(Object.keys(WHEEL_LABELS).sort()).toEqual([...WHEEL_STYLES].sort());
    expect(Object.keys(EXTRA_LABELS).sort()).toEqual([...CAR_EXTRAS].sort());
    expect(BODY_LABELS.sedan).toBe('Saloon');
    expect(BODY_LABELS.micro).toBe('Small car');
    expect(EXTRA_LABELS.stripe).toBe('Racing stripe');
  });
});

describe('parseLook', () => {
  it('round-trips the default look, as an object and as JSON text', () => {
    const base = defaultLook();
    expect(parseLook(base)).toEqual(base);
    expect(parseLook(JSON.stringify(base))).toEqual(base);
    const full = look({
      body: 'van',
      roof: '#ffffff',
      wheels: 'offroad',
      extras: ['roofbox', 'towbar'],
      facing: 'left',
    });
    expect(parseLook(JSON.parse(JSON.stringify(full)))).toEqual({ ...full, roof: '#FFFFFF' });
  });

  it('takes a valid paint for the default look and ignores a bad one', () => {
    expect(defaultLook('#abcdef').colour).toBe('#ABCDEF');
    expect(defaultLook('red').colour).toMatch(HEX);
  });

  it('repairs bad fields to their defaults', () => {
    const base = defaultLook();
    expect(
      parseLook({
        v: 1,
        body: 'tank',
        colour: 'red',
        roof: '#abc',
        wheels: 'wooden',
        rim: 7,
        extras: ['tinted', 'jetpack', 'spoiler', 'tinted', 3],
        facing: 'up',
      }),
    ).toEqual({ ...base, extras: ['spoiler', 'tinted'] });
    expect(parseLook({ v: 1 })).toEqual(base);
    expect(parseLook({ v: 1, extras: 'roofbox' })?.extras).toEqual([]);
  });

  it('rejects non-objects and other versions', () => {
    expect(parseLook(null)).toBeNull();
    expect(parseLook(undefined)).toBeNull();
    expect(parseLook(42)).toBeNull();
    expect(parseLook([defaultLook()])).toBeNull();
    expect(parseLook('not json')).toBeNull();
    expect(parseLook({ ...defaultLook(), v: 2 })).toBeNull();
  });
});

describe('drawCar', () => {
  it('draws every body, wheel and extras combination as a valid picture layer', () => {
    const extraSets = subsets(CAR_EXTRAS);
    let n = 0;
    for (const body of CAR_BODIES) {
      for (const wheels of WHEEL_STYLES) {
        for (const extras of extraSets) {
          const facing = n % 2 === 0 ? 'right' : 'left';
          n += 1;
          const pic = drawCar(look({ body, wheels, extras, facing, roof: '#F3F4F1' }));
          expect(pic.w).toBe(48);
          expect(pic.h).toBe(32);
          expect(pic.indices).toHaveLength(SCENE_W * SCENE_H);
          expect(pic.palette.length).toBeGreaterThan(0);
          expect(pic.palette.length).toBeLessThanOrEqual(32);
          expect(new Set(pic.palette).size).toBe(pic.palette.length);
          for (const c of pic.palette) expect(c).toMatch(HEX);
          for (const i of pic.indices) {
            if (i !== 255 && i >= pic.palette.length) throw new Error(`index ${i} out of range`);
          }
        }
      }
    }
    expect(n).toBe(CAR_BODIES.length * WHEEL_STYLES.length * 64);
  });

  it('is deterministic', () => {
    for (const body of CAR_BODIES) {
      const l = look({ body, extras: ['roofrails', 'stripe'] });
      expect(drawCar(l)).toEqual(drawCar({ ...l, extras: [...l.extras] }));
    }
  });

  it('mirrors exactly when facing left', () => {
    for (const body of CAR_BODIES) {
      for (const extras of [[], [...CAR_EXTRAS]] as CarExtra[][]) {
        const right = pixels(look({ body, extras }));
        const left = pixels(look({ body, extras, facing: 'left' }));
        for (let y = 0; y < SCENE_H; y += 1) {
          for (let x = 0; x < SCENE_W; x += 1) {
            expect(left[y * SCENE_W + x]).toBe(right[y * SCENE_W + (SCENE_W - 1 - x)]);
          }
        }
      }
    }
  });

  it('stands on the floor: tyres end on row 29, only the shadow below, nothing clipped', () => {
    for (const body of CAR_BODIES) {
      for (const wheels of WHEEL_STYLES) {
        for (const extras of [[], [...CAR_EXTRAS]] as CarExtra[][]) {
          const px = pixels(look({ body, wheels, extras }));
          const row = (y: number) => px.slice(y * SCENE_W, (y + 1) * SCENE_W);
          // Two tyres on the ground row (two separate runs of pixels).
          const ground = row(FLOOR_Y + 4);
          const runs = ground.filter((c, x) => c !== null && ground[x - 1] == null).length;
          expect(runs).toBe(2);
          // Row 30 is the shadow (one colour), row 31 stays clear.
          expect(new Set(row(FLOOR_Y + 5).filter(Boolean)).size).toBe(1);
          expect(row(FLOOR_Y + 6).every((c) => c === null)).toBe(true);
          // Nothing touches the grid's edges, so nothing was cut off.
          for (let y = 0; y < SCENE_H; y += 1) {
            expect(px[y * SCENE_W]).toBeNull();
            expect(px[y * SCENE_W + SCENE_W - 1]).toBeNull();
          }
          expect(row(0).every((c) => c === null)).toBe(true);
        }
      }
    }
  });

  it('gives each body its own silhouette', () => {
    const box = Object.fromEntries(
      CAR_BODIES.map((body) => [body, bounds(look({ body }))]),
    ) as Record<CarBody, ReturnType<typeof bounds>>;
    expect(box.van.h).toBeGreaterThan(box.coupe.h);
    expect(box.van.h).toBeGreaterThan(box.hatchback.h);
    expect(box.suv.h).toBeGreaterThan(box.sedan.h);
    expect(box.coupe.h).toBeLessThan(box.hatchback.h);
    expect(box.micro.w).toBeLessThan(box.estate.w);
    expect(box.micro.w).toBeLessThanOrEqual(31);
    for (const body of CAR_BODIES) {
      if (body !== 'micro') {
        expect(box[body].w).toBeGreaterThanOrEqual(36);
        expect(box[body].w).toBeLessThanOrEqual(44);
      }
      // Horizontally centred.
      expect(Math.abs(box[body].x0 - (SCENE_W - 1 - box[body].x1))).toBeLessThanOrEqual(1);
    }
    // No two bodies share a silhouette.
    const masks = CAR_BODIES.map((body) =>
      pixels(look({ body }))
        .map((c) => (c ? 1 : 0))
        .join(''),
    );
    expect(new Set(masks).size).toBe(CAR_BODIES.length);
  });

  it('draws the extras and wheel styles visibly', () => {
    const base = pixels(look());
    for (const extra of CAR_EXTRAS) {
      const changed = pixels(look({ extras: [extra] })).filter((c, i) => c !== base[i]).length;
      expect(changed).toBeGreaterThan(2);
    }
    const wheelPics = WHEEL_STYLES.map((wheels) => pixels(look({ wheels })).join());
    expect(new Set(wheelPics).size).toBe(WHEEL_STYLES.length);
    // Roof extras rise above the roof.
    expect(bounds(look({ extras: ['roofbox'] })).y0).toBeLessThan(bounds(look()).y0);
    // The tow bar sticks out behind the rear bumper.
    expect(bounds(look({ extras: ['towbar'] })).x0).toBeLessThan(bounds(look()).x0);
  });

  it('outlines light paint so a white car still reads', () => {
    const { palette } = drawCar(look({ colour: '#F3F4F1' }));
    const luma = (hex: string) => {
      const [r, g, b] = hexToRgb(hex);
      return 0.299 * r + 0.587 * g + 0.114 * b;
    };
    expect(palette).toContain('#F3F4F1');
    expect(Math.min(...palette.map(luma))).toBeLessThan(50);
  });

  it('uses the roof colour on the roof', () => {
    expect(drawCar(look({ roof: '#F3F4F1' })).palette).toContain('#F3F4F1');
    expect(drawCar(look()).palette).not.toContain('#F3F4F1');
  });
});

describe('carScene', () => {
  it('is pixel art the editor can store and draw', () => {
    const scene = carScene(look({ body: 'suv' }));
    expect(scene.w).toBe(48);
    expect(scene.h).toBe(32);
    expect(scene.pixels).toHaveLength(48 * 32);
    expect(scene.wall).toMatch(HEX);
    expect(scene.floor).toMatch(HEX);
    expect(parseArt(serialiseArt(scene))).toEqual(scene);
    expect(drawArt(scene).base.length).toBeGreaterThan(10);
  });

  it('takes a custom background', () => {
    const scene = carScene(look(), {
      wall: '#112233',
      floor: '#445566',
      wallStyle: 'plain',
      floorStyle: 'check',
    });
    expect(scene).toMatchObject({
      wall: '#112233',
      floor: '#445566',
      wallStyle: 'plain',
      floorStyle: 'check',
    });
  });
});

// ---------------------------------------------------------------------------------------------
// colour.ts
// ---------------------------------------------------------------------------------------------

type Rgb = readonly [number, number, number];

/** A synthetic 192×128 photo: `paint(x, y)` gives each pixel, a little noise added. */
function photo(paint: (x: number, y: number) => Rgb, w = 192, h = 128): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  let seed = 7;
  const noise = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed / 2147483648 - 0.5) * 12;
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = paint(x, y);
      const i = (y * w + x) * 4;
      out[i] = Math.max(0, Math.min(255, r + noise()));
      out[i + 1] = Math.max(0, Math.min(255, g + noise()));
      out[i + 2] = Math.max(0, Math.min(255, b + noise()));
      out[i + 3] = 255;
    }
  }
  return out;
}

/** A car-shaped blob in the middle of the frame, with a glare streak and dark wheels. */
function carPhoto(car: Rgb, background: (x: number, y: number) => Rgb, size = 1): Uint8Array {
  return photo((x, y) => {
    const dx = (x - 96) / (62 * size);
    const dy = (y - 70) / (26 * size);
    if (dx * dx + dy * dy <= 1) {
      if (y < 58 && x > 70 && x < 90) return [250, 250, 250]; // glare on the glass / roof
      if (y > 84 && (Math.abs(x - 60) < 9 || Math.abs(x - 132) < 9)) return [25, 25, 28]; // wheels
      return car;
    }
    return background(x, y);
  });
}

const skyAndRoad = (x: number, y: number): Rgb =>
  y < 40 ? [110, 160, 225] : y > 96 ? [95, 95, 98] : [140, 150, 140];

const lumaOf = (hex: string) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};
const chromaOf = (hex: string) => {
  const c = hexToRgb(hex);
  return Math.max(...c) - Math.min(...c);
};

describe('paintFromPhoto', () => {
  it('finds a red car between blue sky and a grey road', () => {
    const { hex, confidence } = paintFromPhoto(carPhoto([190, 30, 35], skyAndRoad), 192, 128);
    const [r, g, b] = hexToRgb(hex);
    expect(r).toBeGreaterThan(140);
    expect(r - g).toBeGreaterThan(90);
    expect(r - b).toBeGreaterThan(90);
    expect(confidence).toBeGreaterThan(0.3);
    expect(confidence).toBeLessThanOrEqual(1);
  });

  it('finds a white car on a dark background', () => {
    const { hex } = paintFromPhoto(
      carPhoto([236, 236, 232], () => [32, 34, 38]),
      192,
      128,
    );
    expect(lumaOf(hex)).toBeGreaterThan(205);
    expect(chromaOf(hex)).toBeLessThan(16);
  });

  it('finds a black car on a light background', () => {
    const { hex } = paintFromPhoto(
      carPhoto([20, 21, 24], () => [215, 214, 205]),
      192,
      128,
    );
    expect(lumaOf(hex)).toBeLessThan(45);
  });

  it('finds a silver car in a grey street, and a blue car in the same street', () => {
    const street = (x: number, y: number): Rgb => (y < 50 ? [200, 205, 210] : [90, 92, 95]);
    const silver = paintFromPhoto(carPhoto([178, 182, 188], street), 192, 128).hex;
    expect(lumaOf(silver)).toBeGreaterThan(150);
    expect(lumaOf(silver)).toBeLessThan(212);
    const blue = paintFromPhoto(carPhoto([30, 70, 170], street), 192, 128).hex;
    const [r, , b] = hexToRgb(blue);
    expect(b - r).toBeGreaterThan(80);
  });

  it('returns grey for a mostly grey image', () => {
    const { hex, confidence } = paintFromPhoto(
      photo(() => [128, 128, 130]),
      192,
      128,
    );
    expect(lumaOf(hex)).toBeGreaterThan(100);
    expect(lumaOf(hex)).toBeLessThan(160);
    expect(chromaOf(hex)).toBeLessThan(12);
    expect(confidence).toBeGreaterThan(0.8);
  });

  it('is more confident the more of the frame the paint fills', () => {
    const full = paintFromPhoto(
      photo(() => [190, 30, 35]),
      192,
      128,
    ).confidence;
    const big = paintFromPhoto(carPhoto([190, 30, 35], skyAndRoad, 1), 192, 128).confidence;
    const small = paintFromPhoto(carPhoto([190, 30, 35], skyAndRoad, 0.6), 192, 128).confidence;
    expect(full).toBeGreaterThan(big);
    expect(big).toBeGreaterThan(small);
    expect(full).toBeGreaterThan(0.9);
  });

  it('copes with empty or short input', () => {
    expect(paintFromPhoto(new Uint8Array(0), 0, 0)).toEqual({
      hex: expect.stringMatching(HEX),
      confidence: 0,
    });
    expect(paintFromPhoto(new Uint8Array(10), 4, 4).confidence).toBe(0);
  });
});

describe('colourFromWord', () => {
  it.each([
    ['schwarz', '#17181C'],
    ['black', '#17181C'],
    ['weiß', '#F3F4F1'],
    ['weiss', '#F3F4F1'],
    ['WEISS', '#F3F4F1'],
    ['white', '#F3F4F1'],
    ['silber', '#BCC1C7'],
    ['Silver', '#BCC1C7'],
    ['grau', '#80868F'],
    ['grey', '#80868F'],
    ['gray', '#80868F'],
    ['anthrazit', '#3E434B'],
    ['blau', '#2F6CC9'],
    ['blue', '#2F6CC9'],
    ['dunkelblau', '#1F3866'],
    ['hellblau', '#86BCE3'],
    ['rot', '#C42A2F'],
    ['red', '#C42A2F'],
    ['bordeaux', '#6D1C2C'],
    ['weinrot', '#6D1C2C'],
    ['grün', '#2E7A4B'],
    ['gruen', '#2E7A4B'],
    ['green', '#2E7A4B'],
    ['dunkelgrün', '#1E4632'],
    ['gelb', '#F0C231'],
    ['yellow', '#F0C231'],
    ['orange', '#EC7A26'],
    ['braun', '#6A4A33'],
    ['brown', '#6A4A33'],
    ['beige', '#D6C6A2'],
    ['gold', '#B5974F'],
    ['violett', '#5A3D8A'],
    ['lila', '#5A3D8A'],
    ['purple', '#5A3D8A'],
    ['türkis', '#2A9D96'],
    ['bronze', '#8E6B45'],
    ['kupfer', '#B06238'],
  ])('%s', (word, hex) => {
    expect(colourFromWord(word)).toBe(hex);
  });

  it('reads registration-style and compound spellings', () => {
    expect(colourFromWord('SCHWARZ MET.')).toBe('#17181C');
    expect(colourFromWord('SCHWARZ METALLIC')).toBe('#17181C');
    expect(colourFromWord('Blau Metallic')).toBe('#2F6CC9');
    expect(colourFromWord('Blau-Met.')).toBe('#2F6CC9');
    expect(colourFromWord('  Dunkelgrün-Metallic ')).toBe('#1E4632');
    expect(colourFromWord('GRUEN')).toBe('#2E7A4B');
    expect(colourFromWord('Tuerkis')).toBe('#2A9D96');
    expect(colourFromWord('dark blue')).toBe('#1F3866');
  });

  it('returns null for words that are not colours', () => {
    expect(colourFromWord('')).toBeNull();
    expect(colourFromWord('   ')).toBeNull();
    expect(colourFromWord('metallic')).toBeNull();
    expect(colourFromWord('Volkswagen Golf')).toBeNull();
    expect(colourFromWord('1234')).toBeNull();
  });
});

describe('PAINT_SWATCHES', () => {
  it('offers about sixteen distinct paints including the common ones', () => {
    expect(PAINT_SWATCHES.length).toBeGreaterThanOrEqual(14);
    expect(PAINT_SWATCHES.length).toBeLessThanOrEqual(20);
    expect(new Set(PAINT_SWATCHES).size).toBe(PAINT_SWATCHES.length);
    for (const hex of PAINT_SWATCHES) expect(hex).toMatch(HEX);
    for (const word of [
      'black',
      'white',
      'silver',
      'grey',
      'dark blue',
      'red',
      'green',
      'yellow',
    ]) {
      expect(PAINT_SWATCHES).toContain(colourFromWord(word));
    }
    for (const word of ['orange', 'brown', 'beige']) {
      expect(PAINT_SWATCHES).toContain(colourFromWord(word));
    }
  });
});
