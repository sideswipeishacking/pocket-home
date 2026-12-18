/**
 * FX: small celebrations anyone can trigger, drawn by <FxLayer/> (mounted once in app/_layout.tsx).
 *
 *   import { fx } from '@/components/fx';
 *
 *   fx.success(x?, y?, colour?)   success haptic + tick sound (a "combo" sound when quick in a row)
 *                                 + a small pixel burst at (x, y); without coordinates no burst
 *   fx.burst(x, y, colour?)       pixel particles from a point, nothing else
 *   fx.xp(amount, x?, y?)         floating "+N XP" (default: upper middle of the screen) and a
 *                                 screen-reader announcement; no-op when XP is turned off
 *   fx.confetti()                 pixel confetti over the screen + "all done" jingle + haptic
 *   fx.levelUp(level)             full-screen level-up card with the decoration it unlocks,
 *                                 fanfare and announcement (Today calls this when the level rises)
 *   fx.undo()                     light haptic + soft sound, for un-ticking something
 *   await fx.centreOf(viewRef)    centre of a view in window coordinates, { x, y } or null
 *
 * Coordinates are window coordinates (a press event's pageX/pageY, or fx.centreOf). Colours are
 * #RRGGBB strings (default: the theme accents). With reduce motion on there are no particles and
 * no movement: labels and cards fade. Haptics and sounds never throw and stay silent where
 * unsupported (web, builds without expo-audio, sounds turned off in Appearance). Nothing blocks
 * touches. React Native <Modal>s (Sheet) draw above the layer: call FX after a sheet closes.
 */
import type { RefObject } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

import { unlockAt } from '@/features/rewards/levels';
import { playSfx } from '@/features/rewards/sfx';

import { fxPrefs, haptic } from './prefs';

export { fxPrefs, haptic, setFxPrefs, useFxReduceMotion } from './prefs';

export type FxEvent =
  | { type: 'burst'; x: number; y: number; colour?: string; count?: number }
  | { type: 'confetti' }
  | { type: 'xp'; amount: number; x?: number; y?: number }
  | { type: 'levelUp'; level: number };

type Listener = (event: FxEvent) => void;
const listeners = new Set<Listener>();

export function subscribeFx(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event: FxEvent) {
  listeners.forEach((l) => l(event));
}

let lastSuccessAt = 0;
let lastEarnedAt: number | null = null;

/** When something was last earned on this device (Date.now()), to tell level-ups from sync. */
export function lastXpEarnedAt(): number | null {
  return lastEarnedAt;
}

function announce(message: string) {
  try {
    AccessibilityInfo.announceForAccessibility(message);
  } catch {
    // Not available (tests): nothing to announce to.
  }
}

export const fx = {
  burst(x: number, y: number, colour?: string) {
    emit({ type: 'burst', x, y, colour });
  },

  success(x?: number, y?: number, colour?: string) {
    const now = Date.now();
    const combo = now - lastSuccessAt < 2500;
    lastSuccessAt = now;
    lastEarnedAt = now;
    haptic('success');
    playSfx(combo ? 'combo' : 'tick');
    if (x !== undefined && y !== undefined) emit({ type: 'burst', x, y, colour });
  },

  xp(amount: number, x?: number, y?: number) {
    if (!fxPrefs().xpEnabled || !(amount > 0)) return;
    const n = Math.round(amount);
    lastEarnedAt = Date.now();
    emit({ type: 'xp', amount: n, x, y });
    announce(`+${n} XP`);
  },

  confetti() {
    haptic('success');
    playSfx('allDone');
    emit({ type: 'confetti' });
  },

  levelUp(level: number) {
    if (!fxPrefs().xpEnabled) return;
    haptic('medium');
    playSfx('levelUp');
    emit({ type: 'levelUp', level });
    const unlock = unlockAt(level);
    announce(`Level ${level}!${unlock ? ` New for your house: ${unlock.label}.` : ''}`);
  },

  undo() {
    haptic('light');
    playSfx('undo');
  },

  centreOf(ref: RefObject<HostInstance | null>): Promise<{ x: number; y: number } | null> {
    return new Promise((resolve) => {
      const node = ref.current;
      if (!node || typeof node.measureInWindow !== 'function') {
        resolve(null);
        return;
      }
      node.measureInWindow((x, y, width, height) => {
        const ok = [x, y, width, height].every(Number.isFinite) && (width > 0 || height > 0);
        resolve(ok ? { x: x + width / 2, y: y + height / 2 } : null);
      });
    });
  },
};

export type Fx = typeof fx;
