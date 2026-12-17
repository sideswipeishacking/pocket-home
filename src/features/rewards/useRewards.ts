import { useEffect } from 'react';

import { fx, lastXpEarnedAt } from '@/components/fx/fx';
import { readMeta, writeMeta } from '@/db/sync';
import { useDbQuery } from '@/db/useDbQuery';
import { xpFromHistory } from '@/features/chores/repo';
import { readSettings } from '@/features/household/context';
import { currentUserId } from '@/lib/user';

import { XP_TABLES } from './history';
import { shouldCelebrateLevel, type XpSummary } from './xp';

/** Highest level already celebrated on this device (meta table). */
export const LAST_LEVEL_KEY = 'rewards_last_level';

/** Let the tick's pop and "+XP" land before the level-up card takes the screen. */
const LEVEL_UP_DELAY_MS = 550;

function readLastLevel(): number | null {
  const raw = readMeta(LAST_LEVEL_KEY);
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * XP and level from history (null when XP is turned off in Appearance), live as anything that
 * earns XP changes. When the level rises past the highest one seen, plays the level-up
 * celebration once; levels that arrive with synced history are recorded quietly.
 */
export function useRewards(): XpSummary | null {
  const xp = useDbQuery(
    () => (readSettings(currentUserId()).xp_enabled ? xpFromHistory() : null),
    XP_TABLES,
    [],
  );
  const level = xp?.level ?? null;
  const latestAt = xp?.latestAt ?? null;

  useEffect(() => {
    if (level === null) return;
    let lastSeen: number | null;
    try {
      lastSeen = readLastLevel();
    } catch {
      return;
    }
    if (lastSeen !== null && level <= lastSeen) return;
    const celebrate = shouldCelebrateLevel({
      level,
      lastSeen,
      latestAt,
      lastLocalXpAt: lastXpEarnedAt(),
      now: Date.now(),
    });
    try {
      writeMeta(LAST_LEVEL_KEY, String(level));
    } catch {
      return;
    }
    // Not cancelled on re-render or unmount: the level is already stored, so this is its only show.
    if (celebrate) setTimeout(() => fx.levelUp(level), LEVEL_UP_DELAY_MS);
  }, [level, latestAt]);

  return xp;
}
