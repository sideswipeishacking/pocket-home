/**
 * Pooled pixel particles. Every particle is a few numbers in one flat array (a shared value that
 * lives on the UI runtime); its position at any time is a closed-form function of how it was
 * launched, so nothing is integrated per frame and nothing allocates. A ring buffer reuses the
 * oldest slots, so the pool never grows.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { colors } from '@/theme';

/** Fields per particle. */
export const STRIDE = 11;
const F = {
  x: 0,
  y: 1,
  vx: 2,
  vy: 3,
  born: 4,
  life: 5,
  size: 6,
  colour: 7,
  gravity: 8,
  /** Flutter phase for confetti; -1 = none. */
  phase: 9,
  drag: 10,
} as const;

/** Pool size: Skia draws all of them in one picture; web draws a view per particle. */
export const CAPACITY = Platform.OS === 'web' ? 72 : 180;

/** Default colours: the theme accents plus cream and a warm gold for sparkle. */
export const BASE_COLOURS = [
  colors.accent.mint,
  colors.accent.cyan,
  colors.accent.lilac,
  colors.accent.peach,
  colors.text.primary,
  '#FFD27A',
];
const MAX_COLOURS = 16;

/**
 * Writes [x, y, size, alpha] of the particle at `base` into `out` and returns true while it is
 * alive. Positions snap to a 2 pt grid so motion steps like pixel art.
 */
export function particleState(arr: number[], base: number, now: number, out: number[]): boolean {
  'worklet';
  const life = arr[base + F.life] ?? 0;
  if (life <= 0) return false;
  const age = now - (arr[base + F.born] ?? 0);
  if (age < 0 || age > life) return false;
  const t = age / 1000;
  const k = arr[base + F.drag] ?? 0;
  const travel = k > 0 ? (1 - Math.exp(-k * t)) / k : t;
  let x = (arr[base + F.x] ?? 0) + (arr[base + F.vx] ?? 0) * travel;
  const y =
    (arr[base + F.y] ?? 0) +
    (arr[base + F.vy] ?? 0) * travel +
    0.5 * (arr[base + F.gravity] ?? 0) * t * t;
  const phase = arr[base + F.phase] ?? -1;
  if (phase >= 0) x += Math.sin(t * 7 + phase) * 10;
  const p = age / life;
  const alpha = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
  const size = (arr[base + F.size] ?? 4) * (p < 0.75 ? 1 : 1 - (p - 0.75) * 2);
  out[0] = Math.round(x / 2) * 2;
  out[1] = Math.round(y / 2) * 2;
  out[2] = Math.max(2, Math.round(size / 2) * 2);
  out[3] = alpha;
  return true;
}

export function colourIndexOf(arr: number[], base: number): number {
  'worklet';
  return arr[base + F.colour] ?? 0;
}

/**
 * A #rgb, #rgba, #rrggbb or #rrggbbaa colour as Skia's [r, g, b, a] (0 to 1); white when it can't
 * be read. Runs on the UI thread: Skia.Color can't be called from a worklet there (it crashed the
 * app on launch), so the particle canvas converts its palette with this instead.
 */
export function rgbaOf(hex: string): Float32Array {
  'worklet';
  let h = typeof hex === 'string' && hex.charAt(0) === '#' ? hex.slice(1) : '';
  if (h.length === 3 || h.length === 4) {
    let long = '';
    for (let i = 0; i < h.length; i += 1) long += h.charAt(i) + h.charAt(i);
    h = long;
  }
  if (h.length !== 6 && h.length !== 8) return new Float32Array([1, 1, 1, 1]);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)) {
    return new Float32Array([1, 1, 1, 1]);
  }
  return new Float32Array([r / 255, g / 255, b / 255, a / 255]);
}

type Rand = () => number;

function particle(
  out: number[],
  p: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    size: number;
    colour: number;
    gravity: number;
    phase: number;
    drag: number;
  },
) {
  const row = new Array<number>(STRIDE).fill(0);
  row[F.x] = p.x;
  row[F.y] = p.y;
  row[F.vx] = p.vx;
  row[F.vy] = p.vy;
  row[F.born] = 0;
  row[F.life] = p.life;
  row[F.size] = p.size;
  row[F.colour] = p.colour;
  row[F.gravity] = p.gravity;
  row[F.phase] = p.phase;
  row[F.drag] = p.drag;
  out.push(...row);
}

/** A quick radial pop: mostly the given colour, some accents and cream sparkles. */
export function makeBurst(
  x: number,
  y: number,
  colour: number,
  count = 16,
  rand: Rand = Math.random,
): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const speed = 240 + rand() * 300;
    const pick = rand();
    particle(out, {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      life: 420 + rand() * 260,
      size: pick < 0.2 ? 4 : rand() < 0.5 ? 6 : 8,
      colour: pick < 0.6 ? colour : pick < 0.85 ? Math.floor(rand() * 4) : 4,
      gravity: 700,
      phase: -1,
      drag: 6,
    });
  }
  return out;
}

/** Confetti falling over the whole screen from just above the top edge. */
export function makeConfetti(width: number, count: number, rand: Rand = Math.random): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    particle(out, {
      x: rand() * width,
      y: -20 - rand() * 160,
      vx: (rand() - 0.5) * 160,
      vy: 160 + rand() * 260,
      life: 1500 + rand() * 700,
      size: rand() < 0.3 ? 6 : rand() < 0.7 ? 8 : 10,
      colour: Math.floor(rand() * BASE_COLOURS.length),
      gravity: 260,
      phase: rand() * Math.PI * 2,
      drag: 0.6,
    });
  }
  return out;
}

export type ParticlePool = {
  /** True while particles are alive: the canvas is only mounted then (no idle full-screen layer). */
  active: boolean;
  pool: SharedValue<number[]>;
  clock: SharedValue<number>;
  palette: SharedValue<string[]>;
  burst: (x: number, y: number, colour?: string, count?: number) => void;
  confetti: (width: number, count?: number) => void;
};

/** The pool, its clock (runs only while something is alive) and spawn functions for the JS side. */
export function useParticlePool(capacity = CAPACITY): ParticlePool {
  const [initial] = useState(() => new Array<number>(capacity * STRIDE).fill(0));
  const pool = useSharedValue(initial);
  const cursor = useSharedValue(0);
  const clock = useSharedValue(0);
  const palette = useSharedValue<string[]>(BASE_COLOURS);
  const colourList = useRef<string[]>([...BASE_COLOURS]);
  const nextCustom = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aliveUntil = useRef(0);
  const [active, setActive] = useState(false);

  const frame = useFrameCallback(() => {
    'worklet';
    clock.set(Date.now());
  }, false);

  useEffect(
    () => () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
    },
    [],
  );

  const spawn = (params: number[], longest: number) => {
    const write = (rows: number[]) => {
      'worklet';
      const now = Date.now();
      pool.modify((arr) => {
        'worklet';
        let c = cursor.get();
        for (let j = 0; j + STRIDE <= rows.length; j += STRIDE) {
          const base = c * STRIDE;
          for (let k = 0; k < STRIDE; k += 1) arr[base + k] = rows[j + k] ?? 0;
          arr[base + F.born] = now;
          c = (c + 1) % capacity;
        }
        cursor.set(c);
        return arr;
      });
      clock.set(now);
    };
    scheduleOnUI(write, params);
    frame.setActive(true);
    setActive(true);
    aliveUntil.current = Math.max(aliveUntil.current, Date.now() + longest + 120);
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => {
      frame.setActive(false);
      clock.set(Date.now()); // one last frame with everything gone
      setActive(false);
    }, aliveUntil.current - Date.now());
  };

  const colourIndex = (hex?: string): number => {
    if (!hex) return 0;
    const list = colourList.current;
    let index = list.indexOf(hex);
    if (index < 0) {
      if (list.length < MAX_COLOURS) {
        list.push(hex);
        index = list.length - 1;
      } else {
        // Full: reuse the custom slots in turn (the base colours always stay).
        index = BASE_COLOURS.length + (nextCustom.current % (MAX_COLOURS - BASE_COLOURS.length));
        nextCustom.current += 1;
        list[index] = hex;
      }
      palette.set([...list]);
    }
    return index;
  };

  return {
    active,
    pool,
    clock,
    palette,
    burst: (x, y, colour, count) => spawn(makeBurst(x, y, colourIndex(colour), count), 700),
    confetti: (width, count = Platform.OS === 'web' ? 56 : 110) =>
      spawn(makeConfetti(width, Math.min(count, capacity - 16)), 2200),
  };
}
