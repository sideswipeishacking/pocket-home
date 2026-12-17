/**
 * When to show the daily greeting on Today: once per "open", meaning a cold start or coming back
 * to the foreground after at least 15 minutes away. Today takes the pending greeting when it is
 * on screen; if it never is, the greeting is simply not shown.
 */
import { AppState } from 'react-native';

import { addDays, localDate } from '@/features/chores/rules';

export const AWAY_MS = 15 * 60_000;

export function isNewOpen(awayMs: number | null): boolean {
  return awayMs !== null && awayMs >= AWAY_MS;
}

let pending = true; // a cold start counts as an open
let version = 0;
let backgroundAt: number | null = null;
let watching = false;
const listeners = new Set<() => void>();

/** Starts following the app state (once, for the app's lifetime). */
export function watchOpens(): void {
  if (watching) return;
  watching = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'background') {
      backgroundAt = Date.now();
    } else if (state === 'active') {
      if (isNewOpen(backgroundAt === null ? null : Date.now() - backgroundAt)) {
        pending = true;
        version += 1;
        listeners.forEach((l) => l());
      }
      backgroundAt = null;
    }
  });
}

export function subscribeOpens(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes on every new open (for useSyncExternalStore). */
export function openVersion(): number {
  return version;
}

/** What the greeting on screen shows (null: none). An external store, so Today can show it from an effect. */
export type ShownGreeting = { yesterday: number };
let shown: ShownGreeting | null = null;
const shownListeners = new Set<() => void>();

export function setShownGreeting(next: ShownGreeting | null): void {
  shown = next;
  shownListeners.forEach((l) => l());
}

export function shownGreeting(): ShownGreeting | null {
  return shown;
}

export function subscribeShownGreeting(listener: () => void): () => void {
  shownListeners.add(listener);
  return () => shownListeners.delete(listener);
}

/** True once per open: the caller shows the greeting. */
export function takeGreeting(): boolean {
  if (!pending) return false;
  pending = false;
  return true;
}

export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  if (hour >= 18 && hour < 23) return 'Good evening';
  return 'Hello';
}

/** How many completion times fall on the local day before `now`. */
export function finishedYesterday(completedAt: readonly string[], now: Date, timeZone: string) {
  const yesterday = addDays(localDate(now, timeZone), -1);
  // Only look at the last two days, so a long history stays cheap.
  const since = new Date(now.getTime() - 2 * 86_400_000).toISOString();
  return completedAt.filter((at) => at >= since && localDate(new Date(at), timeZone) === yesterday)
    .length;
}
