/**
 * A household car as pixel art in the app's scene style: the user picks a body shape, wheels and
 * a few extras, the paint colour comes from their photos (colour.ts). Everything here is pure:
 * `drawCar` builds the 48 × 32 picture layer (palette + indices, 255 = clear) that the existing
 * pixel editor and ArtView understand, `carScene` puts it in front of a garage wall.
 *
 * The bodies are described as side profiles (facing right, rear at local x = 0): a silhouette
 * top line, a flat belt line (bottom of the windows), the sill row and the wheel positions. The
 * outline, glass, shading and wheel arches are derived from that, so every body gets the same
 * treatment and extras can find the roof, the boot and the rear bumper.
 */
import {
  blankArt,
  FLOOR_Y,
  type FloorStyle,
  type PixelArt,
  SCENE_H,
  SCENE_W,
  type WallStyle,
  withPicture,
} from '@/features/pixelart/art';
import { hexToRgb, mixHex } from '@/sprites/rects';
import { shade } from '@/theme/color';

export const CAR_BODIES = [
  'hatchback',
  'sedan',
  'estate',
  'suv',
  'van',
  'coupe',
  'convertible',
  'pickup',
  'micro',
] as const;
export type CarBody = (typeof CAR_BODIES)[number];

export const WHEEL_STYLES = ['steel', 'alloy', 'sport', 'offroad'] as const;
export type WheelStyle = (typeof WHEEL_STYLES)[number];

export const CAR_EXTRAS = [
  'roofbox',
  'roofrails',
  'spoiler',
  'stripe',
  'towbar',
  'tinted',
] as const;
export type CarExtra = (typeof CAR_EXTRAS)[number];

export type CarLook = {
  v: 1;
  body: CarBody;
  /** '#RRGGBB' paint */
  colour: string;
  /** Contrasting roof colour; null = same as the paint. */
  roof: string | null;
  wheels: WheelStyle;
  /** '#RRGGBB' */
  rim: string;
  extras: CarExtra[];
  facing: 'left' | 'right';
};

export const BODY_LABELS: Record<CarBody, string> = {
  hatchback: 'Hatchback',
  sedan: 'Saloon',
  estate: 'Estate',
  suv: 'SUV',
  van: 'Van',
  coupe: 'Coupé',
  convertible: 'Convertible',
  pickup: 'Pick-up',
  micro: 'Small car',
};

export const WHEEL_LABELS: Record<WheelStyle, string> = {
  steel: 'Steel',
  alloy: 'Alloy',
  sport: 'Sport',
  offroad: 'Off-road',
};

export const EXTRA_LABELS: Record<CarExtra, string> = {
  roofbox: 'Roof box',
  roofrails: 'Roof rails',
  spoiler: 'Spoiler',
  stripe: 'Racing stripe',
  towbar: 'Tow bar',
  tinted: 'Tinted windows',
};

export const LOOK_VERSION = 1;
export const DEFAULT_PAINT = '#2F6CC9';
export const DEFAULT_RIM = '#C9CDD4';

/** Garage backdrop for `carScene`. */
export const GARAGE_WALL = '#3A4468';
export const GARAGE_FLOOR = '#4A4F5C';
export const GARAGE_WALL_STYLE: WallStyle = 'brick';
export const GARAGE_FLOOR_STYLE: FloorStyle = 'tiles';

const HEX = /^#[0-9a-f]{6}$/i;
const isHex = (value: unknown): value is string => typeof value === 'string' && HEX.test(value);
const includes = <T extends string>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

export function defaultLook(colour?: string): CarLook {
  return {
    v: 1,
    body: 'hatchback',
    colour: isHex(colour) ? colour.toUpperCase() : DEFAULT_PAINT,
    roof: null,
    wheels: 'alloy',
    rim: DEFAULT_RIM,
    extras: [],
    facing: 'right',
  };
}

/**
 * Read a stored look (object or JSON text). Bad fields are repaired to their defaults; anything
 * that is not an object of this version gives null.
 */
export function parseLook(raw: unknown): CarLook | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  if (o.v !== LOOK_VERSION) return null;
  const base = defaultLook();
  const extras = Array.isArray(o.extras)
    ? CAR_EXTRAS.filter((extra) => (o.extras as unknown[]).includes(extra))
    : [];
  return {
    v: 1,
    body: includes(CAR_BODIES, o.body) ? o.body : base.body,
    colour: isHex(o.colour) ? o.colour.toUpperCase() : base.colour,
    roof: isHex(o.roof) ? o.roof.toUpperCase() : null,
    wheels: includes(WHEEL_STYLES, o.wheels) ? o.wheels : base.wheels,
    rim: isHex(o.rim) ? o.rim.toUpperCase() : base.rim,
    extras,
    facing: o.facing === 'left' ? 'left' : 'right',
  };
}

// ---------------------------------------------------------------------------------------------
// Body profiles
// ---------------------------------------------------------------------------------------------

type Pt = readonly [number, number];

type BodySpec = {
  /** Length in pixels, bumper to bumper. */
  len: number;
  /** Silhouette top, (local x, scene y) points from the rear (x = 0) to the nose (x = len - 1). */
  top: readonly Pt[];
  /** First row of the lower body: the cabin (windows, pillars, roof) is everything above it. */
  belt: number;
  /** Bottom outline row of the body. */
  sill: number;
  /** Tyre diameter (odd) and local x of the rear and front wheel centres. */
  wheel: 7 | 9 | 11;
  wheels: readonly [number, number];
  /** Local x of pillar columns between side windows. */
  pillars: readonly number[];
  /** Local x of vertical door seams. */
  seams: readonly number[];
  /** Local x of door handles (2 px wide, two rows below the belt). */
  handles: readonly number[];
  head: readonly Pt[];
  tail: readonly Pt[];
  /** Wing mirror: local x and scene y of its top-left pixel. */
  mirror: Pt;
  /** First row of the two-row racing stripe. */
  stripe: number;
  /** A lip on the roof's rear edge, or a wing standing on the boot lid at local x. */
  spoiler: { kind: 'roof' } | { kind: 'wing'; x: number };
  /** Painted rows under the roof outline before the glass starts (default 2). */
  roofRows?: number;
  /** Unpainted plastic along the sills and around the arches (SUV look). */
  cladding?: boolean;
  /** Vertical gaps through the body (pick-up cab and bed), local x. */
  gaps?: readonly number[];
  convertible?: {
    /** Base of the windscreen frame (local x, scene y); it leans back from there. */
    screen: Pt;
    /** Local x of each seat back's left column. */
    seats: readonly number[];
  };
  /** Sliding-door rail on a van: row and local x range. */
  rail?: { y: number; x0: number; x1: number };
};

const BODIES: Record<CarBody, BodySpec> = {
  hatchback: {
    len: 38,
    top: [
      [0, 19],
      [1, 16],
      [2, 14],
      [3, 13],
      [4, 12],
      [21, 12],
      [26, 17],
      [27, 18],
      [33, 18],
      [35, 19],
      [36, 20],
      [37, 22],
    ],
    belt: 18,
    sill: 26,
    wheel: 9,
    wheels: [7, 30],
    pillars: [13, 14],
    seams: [14, 26],
    handles: [16, 4],
    head: [
      [35, 20],
      [36, 21],
    ],
    tail: [
      [1, 18],
      [1, 19],
      [1, 20],
    ],
    mirror: [24, 16],
    stripe: 21,
    spoiler: { kind: 'roof' },
  },
  sedan: {
    len: 41,
    top: [
      [0, 19],
      [1, 18],
      [2, 17],
      [8, 17],
      [13, 12],
      [25, 12],
      [30, 17],
      [31, 18],
      [37, 18],
      [39, 19],
      [40, 21],
    ],
    belt: 18,
    sill: 26,
    wheel: 9,
    wheels: [8, 32],
    pillars: [19, 20],
    seams: [20, 30],
    handles: [22, 11],
    head: [
      [38, 20],
      [39, 21],
    ],
    tail: [
      [1, 19],
      [1, 20],
      [2, 19],
    ],
    mirror: [28, 16],
    stripe: 21,
    spoiler: { kind: 'wing', x: 1 },
  },
  estate: {
    len: 41,
    top: [
      [0, 19],
      [1, 15],
      [2, 13],
      [3, 12],
      [25, 12],
      [30, 17],
      [31, 18],
      [37, 18],
      [39, 19],
      [40, 21],
    ],
    belt: 18,
    sill: 26,
    wheel: 9,
    wheels: [8, 32],
    pillars: [9, 19, 20],
    seams: [20, 30],
    handles: [22, 11],
    head: [
      [38, 20],
      [39, 21],
    ],
    tail: [
      [1, 17],
      [1, 18],
      [1, 19],
      [1, 20],
    ],
    mirror: [28, 16],
    stripe: 21,
    spoiler: { kind: 'roof' },
  },
  suv: {
    len: 41,
    top: [
      [0, 16],
      [1, 12],
      [2, 10],
      [3, 9],
      [26, 9],
      [31, 14],
      [32, 15],
      [38, 15],
      [39, 16],
      [40, 18],
    ],
    belt: 16,
    sill: 24,
    wheel: 11,
    wheels: [8, 32],
    pillars: [10, 19, 20],
    seams: [20, 31],
    handles: [22, 11],
    head: [
      [38, 17],
      [39, 17],
    ],
    tail: [
      [1, 15],
      [1, 16],
      [1, 17],
      [1, 18],
    ],
    mirror: [29, 14],
    stripe: 19,
    spoiler: { kind: 'roof' },
    cladding: true,
  },
  van: {
    len: 42,
    top: [
      [0, 10],
      [1, 9],
      [2, 8],
      [30, 8],
      [31, 9],
      [35, 14],
      [36, 16],
      [39, 17],
      [40, 18],
      [41, 20],
    ],
    belt: 16,
    sill: 26,
    wheel: 9,
    wheels: [8, 33],
    pillars: [13, 24, 25],
    seams: [25, 32],
    handles: [27, 22],
    head: [
      [38, 18],
      [39, 19],
    ],
    tail: [
      [1, 17],
      [1, 18],
      [1, 19],
      [1, 20],
    ],
    mirror: [33, 14],
    stripe: 20,
    spoiler: { kind: 'roof' },
    rail: { y: 17, x0: 12, x1: 24 },
  },
  coupe: {
    len: 40,
    top: [
      [0, 21],
      [1, 20],
      [4, 19],
      [10, 15],
      [13, 14],
      [21, 14],
      [27, 20],
      [34, 20],
      [37, 21],
      [39, 23],
    ],
    belt: 20,
    sill: 26,
    roofRows: 1,
    wheel: 9,
    wheels: [8, 31],
    pillars: [15],
    seams: [15, 26],
    handles: [17],
    head: [
      [37, 22],
      [38, 23],
    ],
    tail: [
      [1, 21],
      [1, 22],
      [2, 21],
    ],
    mirror: [23, 18],
    stripe: 22,
    spoiler: { kind: 'wing', x: 1 },
  },
  convertible: {
    len: 40,
    top: [
      [0, 20],
      [1, 19],
      [33, 19],
      [36, 20],
      [38, 21],
      [39, 22],
    ],
    belt: 19,
    sill: 26,
    wheel: 9,
    wheels: [8, 31],
    pillars: [],
    seams: [25],
    handles: [14],
    head: [
      [37, 21],
      [38, 22],
    ],
    tail: [
      [1, 20],
      [1, 21],
      [2, 20],
    ],
    mirror: [24, 17],
    stripe: 22,
    spoiler: { kind: 'wing', x: 1 },
    convertible: { screen: [26, 18], seats: [8, 15] },
  },
  pickup: {
    len: 42,
    top: [
      [0, 18],
      [1, 17],
      [17, 17],
      [18, 11],
      [19, 10],
      [25, 10],
      [30, 15],
      [31, 16],
      [38, 16],
      [40, 17],
      [41, 19],
    ],
    belt: 17,
    sill: 24,
    wheel: 11,
    wheels: [8, 33],
    pillars: [],
    seams: [29],
    handles: [21],
    head: [
      [39, 18],
      [40, 18],
    ],
    tail: [
      [1, 18],
      [1, 19],
      [1, 20],
    ],
    mirror: [28, 14],
    stripe: 20,
    spoiler: { kind: 'wing', x: 1 },
    cladding: true,
    gaps: [17],
  },
  micro: {
    len: 29,
    top: [
      [0, 20],
      [1, 16],
      [2, 14],
      [3, 13],
      [4, 12],
      [15, 12],
      [20, 17],
      [21, 18],
      [25, 18],
      [27, 19],
      [28, 21],
    ],
    belt: 18,
    sill: 26,
    wheel: 7,
    wheels: [5, 23],
    pillars: [8],
    seams: [20],
    handles: [10],
    head: [
      [26, 20],
      [27, 21],
    ],
    tail: [
      [1, 18],
      [1, 19],
      [1, 20],
    ],
    mirror: [18, 16],
    stripe: 21,
    spoiler: { kind: 'roof' },
  },
};

const topCache = new Map<BodySpec, Int16Array>();

/** Silhouette top row for every local column (the polyline, interpolated and rounded). */
function topsOf(spec: BodySpec): Int16Array {
  const hit = topCache.get(spec);
  if (hit) return hit;
  const tops = new Int16Array(spec.len);
  const pts = spec.top;
  for (let x = 0; x < spec.len; x += 1) {
    let y = pts[pts.length - 1]![1];
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      if (x >= a[0] && x <= b[0]) {
        y = b[0] === a[0] ? b[1] : Math.round(a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
        break;
      }
    }
    tops[x] = y;
  }
  topCache.set(spec, tops);
  return tops;
}

// ---------------------------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------------------------

type Role =
  | 'k' // outline
  | 'p' // paint
  | 'h' // shoulder highlight
  | 'd' // lower body
  | 'D' // sill
  | 's' // door seam / handle
  | 'q' // roof and pillars
  | 'Q' // roof highlight
  | 'g' // glass
  | 'G' // glass shine
  | 'L' // headlight
  | 'T' // tail light
  | 'Tl' // tail light glint
  | 'B' // black trim / plastic
  | 'x' // wheel well
  | 'ty' // tyre
  | 'tk' // tyre edge
  | 'tl' // tyre sidewall light
  | 'r' // rim
  | 'rs' // rim shade
  | 'rh' // hub
  | 'st' // racing stripe
  | 'rail'
  | 'box'
  | 'boxh'
  | 'tow'
  | 'seat'
  | 'seatd'
  | 'shadow';

const INK = '#1B1530';
const luma = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

function colours(look: CarLook): Record<Role, string> {
  const paint = look.colour.toUpperCase();
  const roof = (look.roof ?? paint).toUpperCase();
  const light = luma(paint) > 150;
  const dark = luma(paint) < 60;
  const tinted = look.extras.includes('tinted');
  const rim = look.rim.toUpperCase();
  return {
    k: mixHex(shade(paint, -0.75), INK, 0.6),
    p: paint,
    h: shade(paint, dark ? 0.28 : 0.3),
    d: shade(paint, light ? -0.14 : -0.2),
    D: shade(paint, light ? -0.28 : -0.38),
    s: shade(paint, light ? -0.3 : -0.42),
    q: roof,
    Q: shade(roof, 0.25),
    g: tinted ? '#39404F' : '#A8C3D9',
    G: tinted ? '#5E6A7E' : '#E4EFF7',
    L: '#FFF3A8',
    T: '#E8453C',
    Tl: '#FFB09E',
    B: '#3A3D48',
    x: '#15131B',
    ty: '#2C2C35',
    tk: INK,
    tl: '#474753',
    r: rim,
    rs: shade(rim, -0.4),
    rh: shade(rim, -0.6),
    st: light ? '#25232D' : '#F6F4EE',
    rail: '#B9BFC9',
    box: '#3E4458',
    boxh: '#5F6884',
    tow: '#8A909C',
    seat: '#C9935F',
    seatd: '#93623D',
    shadow: '#262832',
  };
}

// ---------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------

const W = SCENE_W;
const H = SCENE_H;
/** Row of the tyres' bottom edge (the floor starts at FLOOR_Y). */
export const GROUND_Y = FLOOR_Y + 4;

/** Rim radius per wheel style and tyre diameter. */
const RIM_R: Record<WheelStyle, Record<7 | 9 | 11, number>> = {
  steel: { 7: 1.5, 9: 2.5, 11: 3.2 },
  alloy: { 7: 1.5, 9: 2.5, 11: 3.2 },
  sport: { 7: 2.3, 9: 3.2, 11: 4.2 },
  offroad: { 7: 1, 9: 1.5, 11: 2.5 },
};

class Layer {
  readonly roles: (Role | null)[] = new Array<Role | null>(W * H).fill(null);
  get(x: number, y: number): Role | null {
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    return this.roles[y * W + x] ?? null;
  }
  set(x: number, y: number, role: Role): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    this.roles[y * W + x] = role;
  }
  /** Stamp a small ASCII sprite: '.' skips, other characters map through `key`. */
  stamp(x: number, y: number, rows: readonly string[], key: Record<string, Role>): void {
    rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx += 1) {
        const role = key[row[dx]!];
        if (role) this.set(x + dx, y + dy, role);
      }
    });
  }
}

const LOWER: ReadonlySet<Role | null> = new Set<Role | null>(['p', 'h', 'd', 'D']);

function drawWheel(layer: Layer, cx: number, cy: number, d: 7 | 9 | 11, style: WheelStyle): void {
  const r = d / 2;
  const rimR = RIM_R[style][d];
  const span = Math.ceil(r) + 1;
  for (let dy = -span; dy <= span; dy += 1) {
    for (let dx = -span; dx <= span; dx += 1) {
      const dist = Math.hypot(dx, dy);
      const x = cx + dx;
      const y = cy + dy;
      if (dist > r) {
        // Tread blocks stand out of an off-road tyre (never below the ground line).
        if (style === 'offroad' && dist <= r + 1 && cy + dy < GROUND_Y) {
          const step = Math.round(Math.atan2(dy, dx) / (Math.PI / 6));
          if (step % 2 === 0) layer.set(x, y, 'tk');
        }
        continue;
      }
      if (dist > r - 1) {
        layer.set(x, y, style === 'offroad' && (dx + dy + 40) % 2 === 0 ? 'ty' : 'tk');
        continue;
      }
      if (dist > rimR) {
        // Sidewall: a lighter arc on the upper rear quarter gives the tyre some roundness.
        const lit = dx < 0 && dy < 0 && dist > rimR + 0.8 && style !== 'sport';
        layer.set(x, y, lit ? 'tl' : 'ty');
        continue;
      }
      layer.set(x, y, rimRole(style, dx, dy, dist, rimR));
    }
  }
}

function rimRole(style: WheelStyle, dx: number, dy: number, dist: number, rimR: number): Role {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  switch (style) {
    case 'steel':
      // A plain pressed disc: light, a darker ring of holes, a dark centre dot.
      if (dist === 0) return 'rh';
      return rimR >= 2 && dist > rimR - 0.8 ? 'rs' : 'r';
    case 'alloy':
      // Diagonal spokes from the hub to the lip, dark windows between them.
      if (dist > 0 && dist <= Math.max(1, rimR - 1) && ax !== ay) return 'rs';
      return 'r';
    case 'sport':
      // Big rim, thin tyre: a bright lip, eight thin spokes and dark gaps.
      if (dist === 0) return 'rh';
      if (dist > rimR - 0.9) return 'r';
      return ax === 0 || ay === 0 || ax === ay ? 'r' : 'rs';
    default:
      // Off-road: a small, chunky dished rim.
      if (dist === 0) return 'rh';
      return dist > rimR - 0.6 ? 'rs' : 'r';
  }
}

/** The car's role layer, facing right. */
function carLayer(look: CarLook): Layer {
  const spec = BODIES[look.body];
  const layer = new Layer();
  const ox = Math.floor((W - spec.len) / 2);
  const d = spec.wheel;
  const cy = GROUND_Y - (d - 1) / 2;
  const archR = d / 2 + 0.6;
  const wheelX = spec.wheels.map((w) => w + ox);
  const archR2 = archR * archR;
  const inArch = (x: number, y: number) => {
    for (const cx of wheelX) if ((x - cx) ** 2 + (y - cy) ** 2 <= archR2) return true;
    return false;
  };
  const tops = topsOf(spec);
  const topAt = (lx: number) => tops[Math.max(0, Math.min(spec.len - 1, lx))]!;

  // 1. Body mask with the arches cut out (they become the dark wheel wells), then its edge
  // (the outline) and inside.
  const body = new Uint8Array(W * H);
  const well = new Uint8Array(W * H);
  for (let lx = 0; lx < spec.len; lx += 1) {
    const x = lx + ox;
    const bottom = lx === 0 || lx === spec.len - 1 ? spec.sill - 1 : spec.sill;
    for (let y = topAt(lx); y <= bottom; y += 1) {
      if (inArch(x, y)) well[y * W + x] = 1;
      else body[y * W + x] = 1;
    }
  }
  const isBody = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < W && y < H && body[y * W + x] === 1;
  const inner = new Uint8Array(W * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (
        isBody(x, y) &&
        isBody(x - 1, y) &&
        isBody(x + 1, y) &&
        isBody(x, y - 1) &&
        isBody(x, y + 1)
      ) {
        inner[y * W + x] = 1;
      }
    }
  }
  const isInner = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < W && y < H && inner[y * W + x] === 1;

  // 2. Outline, cabin (roof, pillars, glass) and the shaded lower body.
  let roofY = H;
  for (let lx = 0; lx < spec.len; lx += 1) roofY = Math.min(roofY, topAt(lx));
  const glassFrom = roofY + (spec.roofRows ?? 2);
  const pillars = new Set(spec.pillars.map((p) => p + ox));
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (well[y * W + x]) layer.set(x, y, 'x');
      if (!body[y * W + x]) continue;
      if (!inner[y * W + x]) {
        layer.set(x, y, 'k');
        continue;
      }
      const lx = x - ox;
      const t = topAt(lx);
      if (y < spec.belt) {
        // Glass sits at least two pixels inside the outline: a one-pixel frame all round.
        let glass = y > glassFrom && !pillars.has(x);
        for (let ny = y - 1; glass && ny <= y + 1; ny += 1) {
          for (let nx = x - 1; nx <= x + 1; nx += 1) {
            if (!isInner(nx, ny)) glass = false;
          }
        }
        if (glass) {
          layer.set(x, y, (lx + y) % 9 === 0 || (lx + y) % 9 === 1 ? 'G' : 'g');
        } else {
          const gentle = Math.abs(topAt(lx + 1) - topAt(lx - 1)) <= 1;
          layer.set(x, y, y === t + 1 && gentle ? 'Q' : 'q');
        }
        continue;
      }
      // Under a window the belt row is a dark seal; the highlight runs one row below it, or
      // straight under the outline on the bonnet and boot.
      const sealed = t < spec.belt - 1;
      if (sealed && y === spec.belt) layer.set(x, y, 'k');
      else if (y === spec.sill - 1) layer.set(x, y, 'D');
      else if (y === spec.sill - 2) layer.set(x, y, 'd');
      else if (y === (sealed ? spec.belt + 1 : t + 1)) layer.set(x, y, 'h');
      else layer.set(x, y, 'p');
    }
  }

  // 3. Body details.
  const lower = (x: number, y: number) => LOWER.has(layer.get(x, y));
  if (spec.cladding) {
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (!lower(x, y)) continue;
        const nearArch =
          y >= spec.belt + 3 && wheelX.some((cx) => Math.hypot(x - cx, y - cy) <= archR + 1);
        if (y >= spec.sill - 1 || nearArch) layer.set(x, y, 'B');
      }
    }
  }
  if (look.extras.includes('stripe')) {
    for (const y of [spec.stripe, spec.stripe + 1]) {
      for (let x = 0; x < W; x += 1) if (lower(x, y)) layer.set(x, y, 'st');
    }
  }
  const panel = (x: number, y: number) => lower(x, y) || layer.get(x, y) === 'st';
  for (const s of spec.seams) {
    for (let y = spec.belt + 1; y <= spec.sill - 1; y += 1) {
      if (panel(s + ox, y)) layer.set(s + ox, y, 's');
    }
  }
  for (const g of spec.gaps ?? []) {
    for (let y = 0; y <= spec.sill; y += 1) if (isBody(g + ox, y)) layer.set(g + ox, y, 'k');
  }
  for (const hx of spec.handles) {
    for (const x of [hx + ox, hx + ox + 1]) {
      if (panel(x, spec.belt + 2)) layer.set(x, spec.belt + 2, 's');
    }
  }
  if (spec.rail) {
    for (let x = spec.rail.x0 + ox; x <= spec.rail.x1 + ox; x += 1) {
      if (panel(x, spec.rail.y)) layer.set(x, spec.rail.y, 's');
    }
  }
  for (const [lx, y] of spec.head) layer.set(lx + ox, y, 'L');
  spec.tail.forEach(([lx, y], i) => layer.set(lx + ox, y, i === 0 ? 'Tl' : 'T'));
  // Front lower lip.
  for (let lx = spec.len - 4; lx < spec.len - 1; lx += 1) {
    if (lower(lx + ox, spec.sill - 1)) layer.set(lx + ox, spec.sill - 1, 'B');
  }

  if (spec.convertible) {
    const [sx, sy] = spec.convertible.screen;
    const key: Record<string, Role> = { k: 'k', s: 'seat', S: 'seatd', G: 'G', B: 'B' };
    // The folded hood on the rear deck.
    layer.stamp(ox + 1, spec.belt - 2, ['.kkkkk', 'kBBBBBk'], key);
    for (const seat of spec.convertible.seats) {
      layer.stamp(seat + ox, spec.belt - 4, ['.kk.', 'kssk', 'kssk', 'kSSk'], key);
    }
    // Steering wheel in front of the driver's seat.
    layer.stamp(sx + ox - 5, sy - 2, ['k.', '.k'], key);
    // Windscreen leaning back from the scuttle, seen edge-on: dark frame, bright glass.
    layer.stamp(sx + ox - 3, sy - 4, ['kk..', 'Gk..', '.Gk.', '.Gk.', '..Gk'], key);
  }

  // Wing mirror at the front of the side window.
  layer.stamp(spec.mirror[0] + ox, spec.mirror[1], ['kkk', 'ppk'], { k: 'k', p: 'p' });

  // 4. Wheels.
  for (const cx of wheelX) drawWheel(layer, cx, cy, d, look.wheels);

  // 5. Extras.
  const roofXs: number[] = [];
  for (let lx = 0; lx < spec.len; lx += 1) if (topAt(lx) === roofY) roofXs.push(lx + ox);
  const roofA = roofXs[0] ?? ox;
  const roofB = roofXs[roofXs.length - 1] ?? ox;
  const rails = look.extras.includes('roofrails') && !spec.convertible;
  if (rails) {
    for (let x = roofA + 1; x <= roofB - 1; x += 1) layer.set(x, roofY - 2, 'rail');
    for (const x of [roofA + 2, Math.round((roofA + roofB) / 2), roofB - 2]) {
      layer.set(x, roofY - 1, 'B');
    }
  }
  if (look.extras.includes('roofbox') && !spec.convertible) {
    const len = Math.max(8, Math.min(18, Math.round((roofB - roofA) * 0.75)));
    const x0 = Math.round((roofA + roofB - len) / 2);
    const x1 = x0 + len - 1;
    const bottom = rails ? roofY - 3 : roofY - 2;
    // Rounded at the back, a sloped aero nose at the front.
    const rows = [
      `.${'k'.repeat(len - 3)}..`,
      `k${'h'.repeat(len - 3)}kk`,
      `k${'b'.repeat(len - 2)}k`,
      'k'.repeat(len),
    ];
    layer.stamp(x0, bottom - 3, rows, { k: 'k', h: 'boxh', b: 'box' });
    if (!rails) {
      layer.set(x0 + 2, roofY - 1, 'B');
      layer.set(x1 - 2, roofY - 1, 'B');
    }
  }
  if (look.extras.includes('spoiler')) {
    const key: Record<string, Role> = { k: 'k', p: 'p', h: 'h', q: 'q' };
    if (spec.spoiler.kind === 'roof') {
      // A lip continuing the roof line backwards.
      layer.stamp(roofA - 3, roofY - 1, ['kkkkkk', 'kqqqk.', '.kk...'], key);
    } else {
      const x = spec.spoiler.x + ox;
      const deck = topAt(spec.spoiler.x + 1);
      layer.stamp(x - 1, deck - 3, ['kkkkkkk', 'khhhhpk', '.k..k..'], key);
    }
  }
  if (look.extras.includes('towbar')) {
    const x = ox;
    layer.stamp(x - 2, spec.sill - 3, ['kk.', 'kk.', '.kk'], { k: 'tow' });
  }

  // 6. A soft shadow on the floor under the car.
  for (let x = ox + 1; x < ox + spec.len - 1; x += 1) {
    if (!layer.get(x, GROUND_Y + 1)) layer.set(x, GROUND_Y + 1, 'shadow');
  }
  return layer;
}

/** The car alone, as a picture layer for the 48×32 scene: indices 255 = clear, palette ≤ 32 colours. */
export function drawCar(look: CarLook): {
  w: 48;
  h: 32;
  palette: string[];
  indices: Uint8Array;
} {
  const layer = carLayer(look);
  const map = colours(look);
  const palette: string[] = [];
  const indexOf = new Map<string, number>();
  const indices = new Uint8Array(W * H).fill(255);
  const flip = look.facing === 'left';
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const role = layer.roles[y * W + (flip ? W - 1 - x : x)];
      if (!role) continue;
      const hex = map[role];
      let index = indexOf.get(hex);
      if (index === undefined) {
        index = palette.length;
        palette.push(hex);
        indexOf.set(hex, index);
      }
      indices[y * W + x] = index;
    }
  }
  return { w: 48, h: 32, ...limitPalette(palette, indices) };
}

/** Keep at most 32 colours: later colours fold into their nearest earlier one. */
function limitPalette(
  palette: string[],
  indices: Uint8Array,
): { palette: string[]; indices: Uint8Array } {
  const MAX = 32;
  if (palette.length <= MAX) return { palette, indices };
  const kept = palette.slice(0, MAX);
  const rgb = kept.map(hexToRgb);
  const remap = palette.map((hex, i) => {
    if (i < MAX) return i;
    const [r, g, b] = hexToRgb(hex);
    let best = 0;
    let bestD = Infinity;
    rgb.forEach(([r2, g2, b2], j) => {
      const dist = 2 * (r - r2) ** 2 + 4 * (g - g2) ** 2 + 3 * (b - b2) ** 2;
      if (dist < bestD) {
        bestD = dist;
        best = j;
      }
    });
    return best;
  });
  const out = indices.map((v) => (v === 255 ? 255 : (remap[v] ?? 0)));
  return { palette: kept, indices: out };
}

/**
 * The whole scene: a garage wall and floor with the car picture on top, as PixelArt for
 * drawArt / ArtView and the pixel editor.
 */
export function carScene(
  look: CarLook,
  background: {
    wall?: string;
    floor?: string;
    wallStyle?: WallStyle;
    floorStyle?: FloorStyle;
  } = {},
): PixelArt {
  const art = blankArt(
    isHex(background.wall) ? background.wall.toUpperCase() : GARAGE_WALL,
    isHex(background.floor) ? background.floor.toUpperCase() : GARAGE_FLOOR,
    background.wallStyle ?? GARAGE_WALL_STYLE,
    background.floorStyle ?? GARAGE_FLOOR_STYLE,
  );
  return withPicture(art, drawCar(look));
}
