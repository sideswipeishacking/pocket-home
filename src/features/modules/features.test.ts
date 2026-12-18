import type { Preferences } from '@/db/schema';

import {
  effectiveTargets,
  FEATURES,
  featureState,
  headlineNutrient,
  KCAL_LIMIT_DEFAULT,
  nutrientSummary,
  OVERVIEW_NUTRIENTS,
  taskKindShown,
  withFeature,
  withKcalLimit,
  withNutrients,
  type FeatureId,
} from './features';

const state = (
  preferences: Preferences | null,
  extra: { xp?: boolean; meta?: Record<string, string>; targets?: Record<string, number> } = {},
) =>
  featureState({
    settings: {
      xp_enabled: extra.xp ?? true,
      preferences,
      nutrition_targets: extra.targets ?? null,
    },
    meta: (key) => extra.meta?.[key] ?? null,
  });

describe('feature switches', () => {
  it('turns everything on by default except the opt-in ones', () => {
    const s = state(null);
    for (const f of FEATURES) {
      const optIn = 'optIn' in f && f.optIn;
      expect([f.id, s.on[f.id]]).toEqual([f.id, !optIn]);
    }
    expect(s.on['food.kcal_limit']).toBe(false);
    expect(s.on['scan.open_first']).toBe(false);
    expect(s.kcalLimit).toBeNull();
    expect(s.nutrients).toEqual([...OVERVIEW_NUTRIENTS]);
  });

  it('turns children off with their parent but keeps their own choice', () => {
    const s = state({ features: { food: false } });
    expect(s.on.food).toBe(false);
    expect(s.on['food.meals']).toBe(false);
    expect(s.on['food.macro_bar']).toBe(false);
    expect(s.own['food.meals']).toBe(true);
  });

  it('nests two levels deep (macro bar under nutrition under food)', () => {
    const s = state({ features: { 'food.nutrition': false } });
    expect(s.on.food).toBe(true);
    expect(s.on['food.macro_bar']).toBe(false);
  });

  it('reads XP from its column and per-phone switches from the phone', () => {
    const s = state(null, { xp: false, meta: { sfx_enabled: '0', open_scanner: '1' } });
    expect(s.on.xp).toBe(false);
    expect(s.on.sounds).toBe(false);
    expect(s.on['scan.open_first']).toBe(true);
  });

  it('ignores stored values that are not booleans', () => {
    const s = state({ features: { shop: 'no' as unknown as boolean } });
    expect(s.on.shop).toBe(true);
  });

  it('writes one switch without touching the others', () => {
    const prefs = withFeature(
      { features: { money: false }, nutrients: ['protein'] },
      'shop',
      false,
    );
    expect(prefs).toEqual({ features: { money: false, shop: false }, nutrients: ['protein'] });
  });
});

describe('calorie limit', () => {
  it('is off until switched on, then uses the set value', () => {
    expect(state({ kcal_limit: 1800 }).kcalLimit).toBeNull();
    const s = state({ kcal_limit: 1800, features: { 'food.kcal_limit': true } });
    expect(s.kcalLimit).toBe(1800);
  });

  it('starts from an old energy target, else the default', () => {
    expect(state(null, { targets: { energy_kcal: 2400 } }).kcalLimitValue).toBe(2400);
    expect(state(null).kcalLimitValue).toBe(KCAL_LIMIT_DEFAULT);
  });

  it('keeps the limit in range and on its steps', () => {
    expect(withKcalLimit(null, 99999).kcal_limit).toBe(4500);
    expect(withKcalLimit(null, 1234).kcal_limit).toBe(1250);
  });

  it('only counts as an energy target while switched on', () => {
    const targets = { energy_kcal: 2000, protein: 60 };
    expect(effectiveTargets(targets, { kcalLimit: null })).toEqual({ protein: 60 });
    expect(effectiveTargets(targets, { kcalLimit: 1700 })).toEqual({
      protein: 60,
      energy_kcal: 1700,
    });
    expect(effectiveTargets({ energy_kcal: 2000 }, { kcalLimit: null })).toBeNull();
  });
});

describe('chosen nutrients', () => {
  it('keeps label order and drops unknown keys', () => {
    const prefs = withNutrients(null, ['protein', 'energy_kcal', 'salt']);
    expect(prefs.nutrients).toEqual(['energy_kcal', 'protein', 'salt']);
    expect(state({ nutrients: ['salt', 'nonsense', 'fat'] }).nutrients).toEqual(['fat', 'salt']);
  });

  it('puts calories first when chosen, otherwise the first nutrient', () => {
    expect(headlineNutrient(['fat', 'energy_kcal'])).toBe('energy_kcal');
    expect(headlineNutrient(['protein', 'salt'])).toBe('protein');
    expect(headlineNutrient([])).toBeNull();
  });

  it('summarises only nutrients with a value', () => {
    const n = { energy_kcal: 320.4, protein: 12.25, salt: undefined };
    expect(nutrientSummary(n, ['energy_kcal', 'salt', 'protein'])).toBe('320 kcal · 12 g protein');
    expect(nutrientSummary({}, ['fat'])).toBeNull();
    expect(nutrientSummary({ energy_kj: 418.4 }, ['energy_kcal'])).toBe('100 kcal');
  });
});

describe('task types', () => {
  const on = (off: FeatureId[]) => {
    const s = state({ features: Object.fromEntries(off.map((id) => [id, false])) });
    return s.on;
  };

  it('hides airing, bins and weekend prep when switched off', () => {
    const all = on(['airing', 'bins', 'weekend']);
    expect(taskKindShown('airing_morning', all)).toBe(false);
    expect(taskKindShown('airing_school', all)).toBe(false);
    expect(taskKindShown('bins', all)).toBe(false);
    expect(taskKindShown('collection', all)).toBe(false);
    expect(taskKindShown('weekend_prep_preview', all)).toBe(false);
    expect(taskKindShown('cleaning_block', all)).toBe(true);
    expect(taskKindShown('custom', all)).toBe(true);
  });

  it('shows everything by default', () => {
    const all = on([]);
    for (const kind of ['airing_morning', 'bins', 'collection', 'weekend_prep_followup']) {
      expect(taskKindShown(kind, all)).toBe(true);
    }
  });
});
