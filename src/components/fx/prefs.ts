/**
 * Settings the FX layer publishes (reduce motion, XP on/off) and haptics. Kept apart from fx.ts so
 * basic components (Button) can read them without importing the sound and database modules.
 */
import * as Haptics from 'expo-haptics';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

type Prefs = {
  reduceMotion: boolean | null;
  xpEnabled: boolean;
  /** Customize › Vibration. */
  haptics: boolean;
  /** Customize › Celebrations: confetti and pixel bursts. */
  celebrations: boolean;
};
const DEFAULTS: Prefs = { reduceMotion: null, xpEnabled: true, haptics: true, celebrations: true };
let prefs: Prefs = DEFAULTS;

export const DEFAULT_FX_PREFS: Readonly<Prefs> = DEFAULTS;
const listeners = new Set<() => void>();

export function setFxPrefs(next: Partial<Prefs>) {
  const merged = { ...prefs, ...next };
  if ((Object.keys(merged) as (keyof Prefs)[]).every((k) => merged[k] === prefs[k])) return;
  prefs = merged;
  listeners.forEach((l) => l());
}

export function fxPrefs(): Readonly<Prefs> {
  return prefs;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getReduce = () => prefs.reduceMotion;

/**
 * Reduce motion for components that also render while signed out (Button): the app setting once
 * the FX layer has read it, otherwise the system setting.
 */
export function useFxReduceMotion(): boolean {
  const system = useReducedMotion();
  const fromSettings = useSyncExternalStore(subscribe, getReduce, getReduce);
  return fromSettings ?? system;
}

/** One haptic per meaningful moment. Silent on web and where unsupported. */
export function haptic(kind: 'light' | 'medium' | 'success' | 'selection') {
  if (Platform.OS === 'web' || !prefs.haptics) return;
  const run =
    kind === 'success'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : kind === 'selection'
        ? Haptics.selectionAsync()
        : Haptics.impactAsync(
            kind === 'medium'
              ? Haptics.ImpactFeedbackStyle.Medium
              : Haptics.ImpactFeedbackStyle.Light,
          );
  void run.catch(() => undefined);
}
