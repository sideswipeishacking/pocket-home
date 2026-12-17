/**
 * The dollhouse's ambient motion. One clock (seconds, advanced on the UI thread every frame, see
 * clock.ts) drives every moving layer through `layerMotion`, a worklet, so nothing re-renders per
 * frame. Offsets are whole art pixels: things step like pixel art and every edge stays crisp.
 * No Reanimated import here, so the scene can be built and tested anywhere.
 */
export type Motion =
  | { kind: 'still' }
  /** Two-frame animation: the layer shows on its frame, swapping every `period` seconds. */
  | { kind: 'flip'; frame: 0 | 1; period: number; offset: number }
  | { kind: 'twinkle'; phase: number }
  /** Moves right forever, wrapping after `span` pixels; the layer is drawn from x = 0. */
  | { kind: 'drift'; start: number; speed: number; span: number; width: number }
  | { kind: 'flicker' }
  | { kind: 'smoke'; index: number }
  | { kind: 'bob'; phase: number }
  | { kind: 'firework'; burst: number; frame: number };

export type MotionValue = { x: number; y: number; o: number };

/** Offset in art pixels and opacity of a layer at time `t` (seconds). */
export function layerMotion(m: Motion, t: number, strength: number): MotionValue {
  'worklet';
  switch (m.kind) {
    case 'flip': {
      const on = Math.floor((t + m.offset) / m.period) % 2 === m.frame ? 1 : 0;
      return { x: 0, y: 0, o: on * strength };
    }
    case 'twinkle':
      return { x: 0, y: 0, o: strength * (0.55 + 0.45 * Math.sin(t * 2.2 + m.phase)) };
    case 'drift': {
      const travelled = (m.start + t * m.speed) % m.span;
      return { x: Math.round(travelled - m.width), y: 0, o: strength };
    }
    case 'flicker':
      return {
        x: 0,
        y: 0,
        o: strength * (0.86 + 0.14 * Math.sin(t * 7.1) * Math.sin(t * 2.9 + 1)),
      };
    case 'smoke': {
      const p = (t / 3.6 + m.index / 3) % 1;
      return {
        x: Math.round(Math.sin(p * 4 + m.index * 2) + p * 5),
        y: -Math.round(p * 14),
        o: strength * Math.min(1, p * 6) * (1 - p),
      };
    }
    case 'bob':
      return { x: 0, y: Math.round(Math.sin(t * 1.6 + m.phase) * 1.5), o: strength };
    case 'firework': {
      const p = (t / 2.6 + m.burst * 0.37) % 1;
      const frame = Math.floor(p * 6);
      return { x: 0, y: 0, o: frame === m.frame ? strength : 0 };
    }
    default:
      return { x: 0, y: 0, o: strength };
  }
}

/** Badge hop: a quick jump every couple of seconds, staggered per room. In points. */
export function badgeHop(t: number, phase: number): number {
  'worklet';
  const period = 2.4;
  const local = (t + phase) % period;
  if (local > 0.42) return 0;
  return -Math.sin((local / 0.42) * Math.PI) * 5;
}
