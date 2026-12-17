/**
 * Builds the dollhouse as draw lists (art-pixel rectangles), split into what never moves (drawn
 * once) and small animated layers the renderer moves or fades with the scene clock. Pure: no
 * React, no Skia, so it is tested directly and shared by the native and web renderers.
 */
import { drawArt, FLOOR_Y, type PixelArt } from '@/features/pixelart/art';
import { spriteRects, spriteSize, type Sprite } from '@/features/pixelart/sprite';
import type { HouseDecoration } from '@/features/rewards/levels';
import { mulberry32 } from '@/sprites/hash';
import { clipRects, gridRects, mixHex, offsetRects, type PixelRect } from '@/sprites/rects';
import { shade } from '@/theme/color';

import {
  balloonsSprite,
  birdHouseSprite,
  catSprite,
  flagSprite,
  flowersSprite,
  mailboxSprite,
  pondSprite,
  telescopeSprite,
  treeSprite,
} from './decorations';
import { DIVIDER, ROOM_H, ROOM_W, SLAB, WALL, type HouseLayout } from './layout';
import type { Motion } from './motion';
import type { SkyState } from './sky';

export type SceneLayer = {
  key: string;
  rects: PixelRect[];
  motion: Motion;
  /** Opacity at full strength (e.g. how dark it is for stars and lamp glows). */
  strength: number;
};

export type SceneLight = {
  /** 0 by day .. 1 at night, in quarter steps (the house is redrawn only when this changes). */
  dark: number;
  /** Indoor lights 0..1, in quarter steps. */
  lights: number;
};

export type SkyScene = { rects: PixelRect[]; layers: SceneLayer[] };
export type HouseScene = { rects: PixelRect[]; layers: SceneLayer[] };

const INK = '#1B1530';
const NIGHT_TINT = '#141A45';

const quarter = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 4) / 4;

export function lightFor(sky: SkyState): SceneLight {
  return { dark: quarter(1 - sky.daylight), lights: quarter(sky.lights) };
}

// ---------------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------------

/** A filled pixel circle centred on (cx, cy). */
export function disc(cx: number, cy: number, r: number, c: string, a?: number): PixelRect[] {
  const out: PixelRect[] = [];
  for (let dy = -r; dy <= r; dy += 1) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy) + 0.35);
    out.push({
      x: cx - half,
      y: cy + dy,
      w: half * 2 + 1,
      h: 1,
      c,
      ...(a !== undefined ? { a } : {}),
    });
  }
  return out;
}

function sprite(s: Sprite, x: number, y: number, frame: 'base' | 'alt' = 'base', flip = false) {
  return offsetRects(spriteRects(s, frame, flip), x, y);
}

const recolour = (rects: readonly PixelRect[], f: (c: string) => string): PixelRect[] =>
  rects.map((r) => ({ ...r, c: f(r.c) }));

function grid(
  rows: readonly string[],
  colours: Record<string, string>,
  x: number,
  y: number,
): PixelRect[] {
  const w = rows[0]?.length ?? 0;
  return gridRects(w, rows.length, (cx, cy) => colours[rows[cy]![cx]!] ?? null, 1, 1, x, y);
}

// ---------------------------------------------------------------------------------------------
// Sky
// ---------------------------------------------------------------------------------------------

const CLOUDS = [
  ['....aaaa......', '..aaaaaaaa.aa.', '.aaaaaaaaaaaaa', 'aaaaaaaaaaaaaa', '.bbbbbbbbbbbb.'],
  ['...aaa....', '.aaaaaaa..', 'aaaaaaaaaa', '.bbbbbbbb.'],
  [
    '......aaa.......',
    '..aaaaaaaaa.aa..',
    '.aaaaaaaaaaaaaaa',
    'aaaaaaaaaaaaaaaa',
    '.bbbbbbbbbbbbbb.',
  ],
];

function fireworkFrames(x: number, y: number, colour: string, accent: string): PixelRect[][] {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const;
  const rocket: PixelRect[] = [
    { x, y: y + 9, w: 1, h: 1, c: '#FFFDF5' },
    { x, y: y + 10, w: 1, h: 3, c: accent, a: 0.7 },
  ];
  const small: PixelRect[] = [{ x, y, w: 1, h: 1, c: '#FFFDF5' }];
  for (const [dx, dy] of dirs.slice(0, 4)) {
    small.push({ x: x + dx, y: y + dy, w: 1, h: 1, c: accent });
    small.push({ x: x + dx * 2, y: y + dy * 2, w: 1, h: 1, c: colour });
  }
  const big: PixelRect[] = [{ x, y, w: 1, h: 1, c: '#FFFDF5' }];
  for (const [dx, dy] of dirs) {
    const reach = dx !== 0 && dy !== 0 ? 4 : 5;
    for (let d = 2; d <= reach; d += 1) {
      big.push({ x: x + dx * d, y: y + dy * d, w: 1, h: 1, c: d === reach ? accent : colour });
    }
  }
  const sparks: PixelRect[] = [];
  for (const [dx, dy] of dirs) {
    const reach = dx !== 0 && dy !== 0 ? 5 : 6;
    sparks.push({ x: x + dx * reach, y: y + dy * reach + 1, w: 1, h: 1, c: accent, a: 0.8 });
    sparks.push({
      x: x + dx * (reach - 2),
      y: y + dy * (reach - 2) + 2,
      w: 1,
      h: 1,
      c: colour,
      a: 0.5,
    });
  }
  return [rocket, small, big, sparks];
}

export function buildSky(
  layout: HouseLayout,
  sky: SkyState,
  decorations: readonly HouseDecoration[],
): SkyScene {
  const W = layout.width;
  const G = layout.groundY + 2;
  const bands = sky.bands;
  const bandH = Math.ceil(G / bands.length);
  const rects = gridRects(W, G, (x, y) => {
    const b = Math.min(bands.length - 1, Math.floor(y / bandH));
    // Stepped bands with a notched edge, like dithering but in 3-pixel blocks.
    if (y % bandH === bandH - 1 && b < bands.length - 1 && x % 6 < 3) return bands[b + 1]!;
    return bands[b]!;
  });

  // Stars, scattered with a fixed seed so they stay put.
  const layers: SceneLayer[] = [];
  if (sky.stars > 0.02) {
    const random = mulberry32(7);
    const count = Math.round((W * (G - 10)) / 80);
    const still: PixelRect[] = [];
    const twinkle: [PixelRect[], PixelRect[]] = [[], []];
    for (let i = 0; i < count; i += 1) {
      const x = Math.floor(random() * W);
      const y = 1 + Math.floor(random() * (G - 12));
      const kind = random();
      if (kind < 0.12) {
        const target = twinkle[i % 2]!;
        target.push({ x, y, w: 1, h: 1, c: '#FFFDF5' });
        target.push({ x: x - 1, y, w: 3, h: 1, c: '#C8D2FF', a: 0.5 });
        target.push({ x, y: y - 1, w: 1, h: 3, c: '#C8D2FF', a: 0.5 });
      } else if (kind < 0.4) {
        twinkle[i % 2]!.push({ x, y, w: 1, h: 1, c: '#FFF3A8' });
      } else {
        still.push({ x, y, w: 1, h: 1, c: '#C8D2FF', a: 0.35 + random() * 0.4 });
      }
    }
    rects.push(...still.map((s) => ({ ...s, a: (s.a ?? 1) * sky.stars })));
    twinkle.forEach((t, i) =>
      layers.push({
        key: `stars-${i}`,
        rects: t,
        motion: { kind: 'twinkle', phase: i * Math.PI },
        strength: sky.stars,
      }),
    );
  }

  // Sun (right) or moon (left) in a top corner, clear of the roof, rising and setting with the
  // clock behind the hills.
  if (sky.body && sky.body.altitude > 0) {
    const horizon = G - 8;
    const sun = sky.body.kind === 'sun';
    const inset = Math.max(9, Math.min(16, Math.round((layout.body.x - 4) / 2)));
    const cx = sun ? W - 1 - inset : inset;
    const cy = Math.round(horizon - sky.body.altitude * (horizon - 9));
    if (sun) {
      const low = sky.phase === 'dawn' || sky.phase === 'dusk';
      rects.push(...disc(cx, cy, 7, '#FFF3A8', 0.18));
      rects.push(...disc(cx, cy, 5, low ? '#FF9E3D' : '#FFD84A'));
      rects.push(...disc(cx - 1, cy - 1, 3, low ? '#FFC15E' : '#FFF3A8'));
    } else {
      rects.push(...disc(cx, cy, 6, '#E8ECFF', 0.12));
      rects.push(...disc(cx, cy, 4, '#F4F1E4'));
      rects.push({ x: cx - 2, y: cy - 1, w: 2, h: 2, c: '#D4D6E6' });
      rects.push({ x: cx + 1, y: cy + 2, w: 1, h: 1, c: '#D4D6E6' });
      rects.push({ x: cx + 2, y: cy - 2, w: 1, h: 1, c: '#D4D6E6' });
    }
  }

  // Hills on the horizon, far range then near.
  const hill = (x: number, base: number, a: number, b: number, phase: number) =>
    Math.round(base + a * Math.sin(x / 13 + phase) + b * Math.sin(x / 5.3 + phase * 2));
  for (let x = 0; x < W; x += 2) {
    const far = hill(x, 9, 3, 1.5, 0.4);
    const near = hill(x, 4, 2, 1, 2.1);
    rects.push({ x, y: G - far, w: 2, h: far - near, c: sky.hills[0] });
    rects.push({ x, y: G - near, w: 2, h: near, c: sky.hills[1] });
  }

  // Clouds drifting right, wrapping round.
  CLOUDS.forEach((shape, i) => {
    const w = shape[0]!.length;
    const y = 3 + ((i * 9) % Math.max(6, layout.roof.y + 6));
    const cloud = grid(shape, { a: sky.cloud, b: mixHex(sky.cloud, bands[3]!, 0.45) }, 0, y);
    const span = W + w;
    layers.push({
      key: `cloud-${i}`,
      rects: cloud,
      motion: {
        kind: 'drift',
        start: (w + W * (0.15 + i * 0.33)) % span,
        speed: 1.1 + i * 0.45,
        span,
        width: w,
      },
      strength: 0.75 + sky.daylight * 0.25,
    });
  });

  if (decorations.includes('fireworks') && sky.stars > 0.5) {
    const { body, roof } = layout;
    const centre = body.x + Math.floor(body.w / 2);
    const bursts = [
      { x: Math.max(7, centre - 12 - Math.floor(body.w / 4)), y: 8, c: '#FF94BF', a: '#FFD84A' },
      {
        x: Math.min(W - 8, centre + 14 + Math.floor(body.w / 4)),
        y: 11,
        c: '#5CCBF5',
        a: '#7FF0D0',
      },
    ];
    bursts.forEach((b, burst) =>
      fireworkFrames(b.x, Math.min(b.y, roof.y - 7), b.c, b.a).forEach((frame, i) =>
        layers.push({
          key: `firework-${burst}-${i}`,
          rects: frame,
          motion: { kind: 'firework', burst, frame: i },
          strength: 1,
        }),
      ),
    );
  }

  return { rects: clipRects(rects, 0, 0, W, G), layers };
}

// ---------------------------------------------------------------------------------------------
// House
// ---------------------------------------------------------------------------------------------

/** What an empty slot shows: a staircase going up. */
function stairsRects(): PixelRect[] {
  const wall = '#E6D6FF';
  const out = gridRects(ROOM_W, ROOM_H, (x, y) => {
    if (y < FLOOR_Y) {
      if (y === 0) return shade(wall, -0.22);
      if (y === FLOOR_Y - 1) return shade(wall, -0.28);
      return x % 8 < 3 ? shade(wall, 0.08) : wall;
    }
    if (y === FLOOR_Y) return '#7A4A2E';
    return (y - FLOOR_Y) % 2 === 0 ? '#8F5A38' : '#A8744A';
  });
  for (let i = 0; i < 7; i += 1) {
    const x = 18 + i * 4;
    const y = FLOOR_Y + 2 - (i + 1) * 4;
    out.push({ x, y, w: ROOM_W - x, h: 4, c: '#B07A50' });
    out.push({ x, y, w: ROOM_W - x, h: 1, c: '#D9A577' });
    out.push({ x, y, w: 1, h: 4, c: INK });
  }
  // Banister
  for (let i = 0; i < 7; i += 1) {
    out.push({ x: 20 + i * 4, y: FLOOR_Y - 8 - i * 4, w: 1, h: 6, c: '#74442A' });
    out.push({ x: 19 + i * 4, y: FLOOR_Y - 9 - i * 4, w: 4, h: 1, c: '#74442A' });
  }
  out.push(...sprite(flowersSprite, 3, FLOOR_Y - 4));
  return clipRects(out, 0, 0, ROOM_W, ROOM_H);
}

function glowRects(x: number, y: number, r: number): PixelRect[] {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  return [
    ...disc(cx, cy, Math.round(r), '#FFE7A0', 0.1),
    ...disc(cx, cy, Math.round(r * 0.66), '#FFE7A0', 0.14),
    ...disc(cx, cy, Math.max(1, Math.round(r * 0.33)), '#FFF3C8', 0.2),
  ];
}

export function buildHouse(
  layout: HouseLayout,
  rooms: readonly PixelArt[],
  light: SceneLight,
  decorations: readonly HouseDecoration[],
): HouseScene {
  const { body, roof, groundY: G, width: W, height: H } = layout;
  const has = (d: HouseDecoration) => decorations.includes(d);
  const night = light.dark >= 0.5;
  const tintAmount = light.dark * 0.5;
  const tint = (c: string) => (tintAmount > 0 ? mixHex(c, NIGHT_TINT, tintAmount) : c);
  const tinted = (rects: PixelRect[]) => (tintAmount > 0 ? recolour(rects, tint) : rects);

  const back: PixelRect[] = []; // drawn before the roof (chimney)
  const rects: PixelRect[] = [];
  const flips: [PixelRect[], PixelRect[], PixelRect[], PixelRect[], PixelRect[], PixelRect[]] = [
    [],
    [],
    [],
    [],
    [],
    [],
  ];
  const glows: PixelRect[] = [];
  const layers: SceneLayer[] = [];

  // --- Ground: a diorama base, grass on top and soil in front.
  const random = mulberry32(11);
  const stones = new Set<number>();
  for (let i = 0; i < W / 3; i += 1) {
    stones.add(Math.floor(random() * W) + (G + 6 + Math.floor(random() * (H - G - 8))) * W);
  }
  rects.push(
    ...tinted(
      gridRects(
        W,
        H - G,
        (x, yy) => {
          const y = yy + G;
          if (yy === 0) return x % 5 === 2 ? '#62D26F' : '#8BE694';
          if (yy < 4) return (x * 3 + yy * 5) % 11 === 0 ? '#4DBA5C' : '#62D26F';
          if (yy === 4) return '#2E9150';
          if (y === H - 1) return '#4A2A1C';
          if (stones.has(x + y * W)) return (x + y) % 3 === 0 ? '#A3A9C2' : '#5E3524';
          return yy === 5 ? '#6B3F27' : '#8A5236';
        },
        1,
        1,
        0,
        G,
      ),
    ),
  );
  // Soft shadow of the house on the grass.
  rects.push({ x: body.x - 1, y: G, w: body.w + 2, h: 2, c: '#000000', a: 0.22 });

  // --- Chimney (behind the roof) with smoke.
  const rowLeft = (r: number) => roof.x0 + (roof.h - 1 - r) * roof.step;
  const rowRight = (r: number) => roof.x1 - (roof.h - 1 - r) * roof.step; // exclusive
  const centre = Math.floor(body.x + body.w / 2);
  const chimneyX = Math.max(
    rowLeft(Math.min(roof.h - 1, 4)) + 2,
    centre - 10 - Math.floor(body.w / 10),
  );
  // The chimney shows above the slope from the first roof row that covers its right edge.
  let chimneyBase = 0;
  while (chimneyBase < roof.h - 1 && rowLeft(chimneyBase) > chimneyX + 6) chimneyBase += 1;
  const chimneyTop = roof.y + chimneyBase - 6;
  back.push(
    ...tinted(
      gridRects(
        9,
        roof.y + roof.h - chimneyTop,
        (x, y) => {
          if (y < 2) return x === 0 || x === 8 || y === 0 ? INK : y === 1 ? '#A3A9C2' : null;
          if (x === 0 || x === 8) return null;
          if (x === 1 || x === 7) return INK;
          const row = Math.floor((y - 2) / 3);
          return (y - 2) % 3 === 2 || (x + row * 3) % 6 === 0 ? '#8A4636' : '#B5604A';
        },
        1,
        1,
        chimneyX - 1,
        chimneyTop,
      ),
    ),
  );
  for (let i = 0; i < 3; i += 1) {
    layers.push({
      key: `smoke-${i}`,
      rects: [
        { x: chimneyX + 2, y: chimneyTop - 3, w: 3, h: 1, c: '#EEF0F8' },
        { x: chimneyX + 1, y: chimneyTop - 2, w: 5, h: 2, c: '#EEF0F8' },
        { x: chimneyX + 2, y: chimneyTop, w: 3, h: 1, c: '#D4D8EA' },
      ],
      motion: { kind: 'smoke', index: i },
      strength: night ? 0.55 : 0.85,
    });
  }

  // --- Roof: stepped tiles with an ink outline along the steps.
  const roofRects: PixelRect[] = [];
  for (let r = 0; r < roof.h; r += 1) {
    const y = roof.y + r;
    const left = rowLeft(r);
    const right = rowRight(r);
    // Pixels of this row not covered by the row above are its top edge: outlined in ink.
    const prevLeft = r === 0 ? right : rowLeft(r - 1);
    const prevRight = r === 0 ? left : rowRight(r - 1);
    for (let x = left; x < right; x += 1) {
      let c = (r >> 1) % 2 === 0 ? '#F0524F' : '#DE4549';
      if (r % 2 === 1 && (x + (r >> 1) * 2) % 4 === 0) c = '#B0343C';
      if (r === roof.h - 1) c = '#8E2A33';
      const edge =
        x === left || x === right - 1 || (r > 0 && (x <= prevLeft || x >= prevRight - 1));
      roofRects.push({ x, y, w: 1, h: 1, c: edge ? INK : c });
    }
    if (r === 0) roofRects.push({ x: left, y: y - 1, w: right - left, h: 1, c: INK });
  }
  rects.push(...back);
  rects.push(...tinted(mergeRows(roofRects)));
  // Ridge cap highlight
  rects.push({
    x: rowLeft(0) + 1,
    y: roof.y,
    w: rowRight(0) - rowLeft(0) - 2,
    h: 1,
    c: tint('#FF7A78'),
  });

  // Attic window: round, lit at night.
  const atticR = 3;
  const atticY = roof.y + Math.max(atticR + 2, Math.round(roof.h * 0.55));
  if (roof.h >= 9) {
    rects.push(...disc(centre, atticY, atticR + 1, INK));
    rects.push(...disc(centre, atticY, atticR, tint('#FFFDF5')));
    rects.push(
      ...disc(centre, atticY, atticR - 1, light.lights > 0.5 ? '#FFD84A' : tint('#8ED3FF')),
    );
    rects.push({ x: centre - atticR + 1, y: atticY, w: atticR * 2 - 1, h: 1, c: tint('#FFFDF5') });
    rects.push({ x: centre, y: atticY - atticR + 1, w: 1, h: atticR * 2 - 1, c: tint('#FFFDF5') });
    if (light.lights > 0) glows.push(...glowRects(centre + 0.5, atticY + 0.5, 6));
  }

  // --- Solar panels on the left of the roof, clear of the attic window.
  if (has('solar-panels') && roof.h >= 10) {
    const top = roof.h - 7;
    const x0 = rowLeft(top) + 3;
    const x1 = Math.min(x0 + 16, centre - 6);
    for (let x = x0; x < x1; x += 1) {
      for (let r = 0; r < 5; r += 1) {
        const i = x - x0;
        const edge = r === 0 || r === 4 || i === 0 || x === x1 - 1 || i === 8 || i === 7;
        const c = edge
          ? INK
          : r === 2 || i % 4 === 3
            ? '#5CCBF5'
            : i + r < 4
              ? '#3182E0'
              : '#253E99';
        rects.push({ x, y: roof.y + top + r, w: 1, h: 1, c: tint(c) });
      }
    }
  }

  // --- Body: outer walls, floors and the rooms.
  rects.push(
    ...tinted(
      gridRects(
        WALL,
        body.h,
        (x, y) => {
          if (x === 0) return INK;
          return y % 4 === 3 || (x + (y >> 2)) % 2 === 0 ? '#C9653F' : '#E2794E';
        },
        1,
        1,
        body.x,
        body.y,
      ),
    ),
    ...tinted(
      gridRects(
        WALL,
        body.h,
        (x, y) => {
          if (x === WALL - 1) return INK;
          return y % 4 === 3 || (x + (y >> 2)) % 2 === 1 ? '#C9653F' : '#E2794E';
        },
        1,
        1,
        body.x + body.w - WALL,
        body.y,
      ),
    ),
  );
  for (let floor = 0; floor <= layout.floors; floor += 1) {
    const y = body.y + floor * (ROOM_H + SLAB);
    const foundation = floor === layout.floors;
    const colours = foundation
      ? ['#9AA1C2', '#7D84A3', '#5F6684']
      : ['#D19866', '#A4693F', '#6E4229'];
    for (let i = 0; i < SLAB; i += 1) {
      rects.push({ x: body.x, y: y + i, w: body.w, h: 1, c: tint(colours[i]!) });
    }
    if (foundation) {
      for (let x = body.x + 3; x < body.x + body.w - 2; x += 6) {
        rects.push({ x, y: y + (x % 12 === 0 ? 0 : 1), w: 1, h: 2, c: tint('#5F6684') });
      }
    }
    rects.push({ x: body.x, y: y + SLAB - 1, w: 1, h: 1, c: INK });
    rects.push({ x: body.x + body.w - 1, y: y + SLAB - 1, w: 1, h: 1, c: INK });
  }
  // Shadow under the eaves.
  rects.push({ x: body.x, y: body.y, w: body.w, h: 1, c: '#000000', a: 0.25 });

  layout.slots.forEach((slot) => {
    if (slot.column < layout.columns - 1) {
      rects.push({ x: slot.x + ROOM_W, y: slot.y, w: 1, h: ROOM_H, c: tint('#C9A27A') });
      rects.push({
        x: slot.x + ROOM_W + 1,
        y: slot.y,
        w: DIVIDER - 1,
        h: ROOM_H,
        c: tint('#8A6446'),
      });
    }
    const art = slot.room === null ? null : rooms[slot.room];
    if (!art) {
      rects.push(...tinted(offsetRects(stairsRects(), slot.x, slot.y)));
    } else {
      const drawn = drawArt(art, { night, split: true });
      rects.push(...offsetRects(drawn.base, slot.x, slot.y));
      const group = (slot.room ?? 0) % 2;
      flips[group * 2]!.push(...offsetRects(drawn.frameA, slot.x, slot.y));
      flips[group * 2 + 1]!.push(...offsetRects(drawn.frameB, slot.x, slot.y));
      if (light.lights > 0) {
        for (const g of drawn.glows) {
          glows.push(
            ...clipRects(
              glowRects(slot.x + g.x, slot.y + g.y, g.r),
              slot.x,
              slot.y,
              slot.x + ROOM_W,
              slot.y + ROOM_H,
            ),
          );
        }
      }
    }
    // Depth: shade under the ceiling and down the sides of each room.
    rects.push({ x: slot.x, y: slot.y, w: ROOM_W, h: 1, c: '#000000', a: 0.22 });
    rects.push({ x: slot.x, y: slot.y + 1, w: 1, h: ROOM_H - 1, c: '#000000', a: 0.14 });
    rects.push({
      x: slot.x + ROOM_W - 1,
      y: slot.y + 1,
      w: 1,
      h: ROOM_H - 1,
      c: '#000000',
      a: 0.1,
    });
    if (light.lights > 0) {
      rects.push({
        x: slot.x,
        y: slot.y,
        w: ROOM_W,
        h: ROOM_H,
        c: '#FFB85C',
        a: 0.08 * light.lights,
      });
    } else if (light.dark > 0) {
      rects.push({
        x: slot.x,
        y: slot.y,
        w: ROOM_W,
        h: ROOM_H,
        c: NIGHT_TINT,
        a: 0.35 * light.dark,
      });
    }
  });

  // --- String lights under the eaves.
  if (has('string-lights')) {
    const x0 = body.x - 2;
    const x1 = body.x + body.w + 2;
    const bulbColours = ['#FFD84A', '#FF94BF', '#5CCBF5', '#7FF0D0', '#FF9E3D'];
    const twinkle: [PixelRect[], PixelRect[]] = [[], []];
    for (let x = x0; x < x1; x += 1) {
      const sag = Math.round(2 * Math.sin((Math.PI * ((x - x0) % 12)) / 12));
      const y = body.y + sag;
      rects.push({ x, y, w: 1, h: 1, c: tint('#3A2E4F') });
      if ((x - x0) % 4 === 2) {
        const i = Math.floor((x - x0) / 4);
        const c = bulbColours[i % bulbColours.length]!;
        rects.push({ x, y: y + 1, w: 1, h: 2, c: mixHex(c, INK, 0.45) });
        const target = twinkle[i % 2]!;
        target.push({ x, y: y + 1, w: 1, h: 2, c });
        if (light.lights > 0) target.push({ x: x - 1, y, w: 3, h: 4, c, a: 0.3 });
      }
    }
    twinkle.forEach((t, i) =>
      layers.push({
        key: `bulbs-${i}`,
        rects: t,
        motion: { kind: 'twinkle', phase: i * Math.PI + 0.5 },
        strength: 0.65 + 0.35 * light.lights,
      }),
    );
  }

  // --- Roof-top decorations.
  const ridgeLeft = rowLeft(0);
  const ridgeRight = rowRight(0);
  if (has('flag')) {
    const x = Math.floor((ridgeLeft + ridgeRight) / 2) - 1;
    const y = roof.y - spriteSize(flagSprite).h;
    rects.push(...tinted(sprite(flagSprite, x, y).filter((r) => r.x < x + 2)));
    flips[4].push(...tinted(sprite(flagSprite, x, y).filter((r) => r.x >= x + 2)));
    flips[5].push(...tinted(sprite(flagSprite, x, y, 'alt').filter((r) => r.x >= x + 2)));
  }
  if (has('telescope')) {
    const r = Math.min(3, roof.h - 1);
    rects.push(...tinted(sprite(telescopeSprite, rowRight(r) - 10, roof.y + r - 9)));
  }
  if (has('cat') && roof.h >= 8) {
    const r = Math.round(roof.h * 0.65);
    const x = rowRight(r) - 11;
    const y = roof.y + r - spriteSize(catSprite).h;
    flips[4].push(...tinted(sprite(catSprite, x, y)));
    flips[5].push(...tinted(sprite(catSprite, x, y, 'alt')));
  }

  // --- Garden.
  const ground = G + 2;
  const treeX = body.x - 4 - 13;
  if (has('tree')) {
    const { h } = spriteSize(treeSprite);
    rects.push(
      ...tinted(sprite(treeSprite, treeX, ground - h).filter((r) => r.y >= ground - h + 14)),
    );
    flips[4].push(
      ...tinted(sprite(treeSprite, treeX, ground - h).filter((r) => r.y < ground - h + 14)),
    );
    flips[5].push(
      ...tinted(sprite(treeSprite, treeX, ground - h, 'alt').filter((r) => r.y < ground - h + 14)),
    );
    if (has('bird-house')) {
      const bx = treeX + 4;
      const by = ground - h + 13;
      flips[4].push(...tinted(sprite(birdHouseSprite, bx, by)));
      flips[5].push(...tinted(sprite(birdHouseSprite, bx, by, 'alt')));
    }
  }
  if (has('flowers')) {
    for (const x of [treeX + 1, body.x + body.w + 10]) {
      flips[4].push(...tinted(sprite(flowersSprite, x, ground - 6)));
      flips[5].push(...tinted(sprite(flowersSprite, x, ground - 6, 'alt')));
    }
  }
  const mailboxX = body.x + body.w + 2;
  const mailboxH = spriteSize(mailboxSprite).h;
  if (has('mailbox')) rects.push(...tinted(sprite(mailboxSprite, mailboxX, ground - mailboxH)));
  if (has('pond')) {
    const x = Math.max(body.x + 2, body.x + body.w - 26);
    rects.push(...tinted(sprite(pondSprite, x, G)));
    flips[4].push(...tinted(sprite(pondSprite, x, G)).filter((r) => r.c !== tint(INK)));
    flips[5].push(...tinted(sprite(pondSprite, x, G, 'alt')).filter((r) => r.c !== tint(INK)));
  }
  if (has('balloons')) {
    const { h } = spriteSize(balloonsSprite);
    const top = has('mailbox') ? ground - mailboxH : ground - 4;
    layers.push({
      key: 'balloons',
      rects: tinted(sprite(balloonsSprite, mailboxX - 2, top - h + 1)),
      motion: { kind: 'bob', phase: 0 },
      strength: 1,
    });
  }

  // --- Animated layers.
  const flipSpecs = [
    { period: 0.6, offset: 0 },
    { period: 0.6, offset: 0.3 },
    { period: 0.9, offset: 0.45 },
  ];
  flipSpecs.forEach((spec, group) => {
    const a = flips[group * 2]!;
    const b = flips[group * 2 + 1]!;
    if (a.length === 0 && b.length === 0) return;
    layers.push({
      key: `flip-${group}-a`,
      rects: a,
      motion: { kind: 'flip', frame: 0, ...spec },
      strength: 1,
    });
    layers.push({
      key: `flip-${group}-b`,
      rects: b,
      motion: { kind: 'flip', frame: 1, ...spec },
      strength: 1,
    });
  });
  if (glows.length > 0) {
    layers.push({
      key: 'glows',
      rects: glows,
      motion: { kind: 'flicker' },
      strength: light.lights,
    });
  }

  return { rects: clipRects(rects, 0, 0, W, H), layers };
}

/** Merge single pixels on a row into runs of one colour (fewer rects to draw). */
function mergeRows(pixels: PixelRect[]): PixelRect[] {
  const sorted = [...pixels].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: PixelRect[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (
      last &&
      last.y === p.y &&
      last.h === p.h &&
      last.c === p.c &&
      last.a === p.a &&
      last.x + last.w === p.x
    ) {
      last.w += p.w;
    } else out.push({ ...p });
  }
  return out;
}
