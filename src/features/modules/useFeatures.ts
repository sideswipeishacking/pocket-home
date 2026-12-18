/**
 * Reading and changing what the app shows (the rules are in ./features.ts). Screens use
 * useFeatures(); code outside React (effects, the scanner's writes, schedules) uses featureOn().
 */
import { readMeta, writeMeta } from '@/db/sync';
import { useDbQuery } from '@/db/useDbQuery';
import type { HouseholdSettings } from '@/db/schema';
import { defaultSettings, readSettings } from '@/features/household/context';
import { updateSettings } from '@/features/household/repo';
import type { NutrientKey } from '@/features/food/nutrition';
import { setSfxEnabled } from '@/features/rewards/sfx';
import { currentUserId } from '@/lib/user';

import {
  featureDef,
  featureState,
  withFeature,
  withKcalLimit,
  withNutrients,
  type FeatureId,
  type FeatureState,
} from './features';

function settingsNow(): HouseholdSettings {
  try {
    return readSettings(currentUserId());
  } catch {
    // Signed out (or the database is not open yet): everything at its default.
    return defaultSettings('');
  }
}

function metaNow(key: string): string | null {
  try {
    return readMeta(key);
  } catch {
    return null;
  }
}

export function readFeatures(): FeatureState {
  return featureState({ settings: settingsNow(), meta: metaNow });
}

/** One feature, now. Falls back to its default when nothing can be read. */
export function featureOn(id: FeatureId): boolean {
  try {
    return readFeatures().on[id];
  } catch {
    return !featureDef(id).optIn;
  }
}

/** What to show, kept current as the choices change (also from another device). */
export function useFeatures(): FeatureState {
  return useDbQuery(readFeatures, ['household_settings', 'meta'], []);
}

export function setFeature(id: FeatureId, value: boolean): void {
  const def = featureDef(id);
  if (def.xpColumn) {
    updateSettings({ xp_enabled: value });
    return;
  }
  if (def.meta === 'sfx_enabled') {
    setSfxEnabled(value);
    return;
  }
  if (def.meta) {
    writeMeta(def.meta, value ? '1' : '0');
    return;
  }
  updateSettings({ preferences: withFeature(settingsNow().preferences, id, value) });
}

export function setOverviewNutrients(keys: readonly NutrientKey[]): void {
  updateSettings({ preferences: withNutrients(settingsNow().preferences, keys) });
}

/**
 * Ticks or unticks one nutrient, starting from what is stored now rather than what a screen last
 * drew, so two quick taps never undo each other. The last one stays on.
 */
export function toggleOverviewNutrient(key: NutrientKey): void {
  const chosen = readFeatures().nutrients;
  const on = chosen.includes(key);
  if (on && chosen.length === 1) return;
  setOverviewNutrients(on ? chosen.filter((k) => k !== key) : [...chosen, key]);
}

export function setKcalLimit(limit: number): void {
  updateSettings({ preferences: withKcalLimit(settingsNow().preferences, limit) });
}
