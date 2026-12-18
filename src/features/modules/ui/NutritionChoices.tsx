/**
 * The two nutrition choices, used both in Settings › Customize and on the Nutrition page: which
 * nutrients the overview shows, and the optional daily calorie limit.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon, SliderField, ToggleRow } from '@/components';
import { haptic } from '@/components/fx';
import type { NutrientKey } from '@/features/food/nutrition';
import { colors, space } from '@/theme';

import {
  KCAL_LIMIT_RANGE,
  NUTRIENT_SHORT,
  OVERVIEW_NUTRIENTS,
  featureDef,
  type FeatureState,
} from '../features';
import { setFeature, setKcalLimit, setOverviewNutrients } from '../useFeatures';

/** Chips for the nutrients in the overview. At least one stays chosen. */
export function NutrientPicker({ chosen }: { chosen: readonly NutrientKey[] }) {
  return (
    <View style={styles.block}>
      <AppText variant="bodyStrong">Numbers to show</AppText>
      <AppText variant="caption" tone="secondary">
        On the Food page, in the overview and in the scanner. Pick as few or as many as you like.
      </AppText>
      <View style={styles.chips} accessibilityRole="list">
        {OVERVIEW_NUTRIENTS.map((key) => {
          const on = chosen.includes(key);
          const last = on && chosen.length === 1;
          return (
            <Pressable
              key={key}
              onPress={() => {
                if (last) return;
                haptic('selection');
                setOverviewNutrients(on ? chosen.filter((k) => k !== key) : [...chosen, key]);
              }}
              style={({ pressed }) => [
                styles.chip,
                on ? styles.chipOn : null,
                pressed && !last ? styles.pressed : null,
              ]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: last }}
              accessibilityLabel={NUTRIENT_SHORT[key]}
              accessibilityHint={last ? 'At least one number stays on.' : undefined}
              testID={`nutrient-chip-${key}`}>
              {on ? <PixelIcon name="check" size={10} color={colors.text.onAccent} /> : null}
              <AppText
                variant="caption"
                style={{ color: on ? colors.text.onAccent : colors.text.primary }}>
                {NUTRIENT_SHORT[key]}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Saves after the finger rests, not on every step of a drag. */
const SAVE_AFTER_MS = 450;

/** The calorie limit switch and, while on, its slider. */
export function KcalLimitControl({ state }: { state: FeatureState }) {
  const def = featureDef('food.kcal_limit');
  const [draft, setDraft] = useState(state.kcalLimitValue);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A change from elsewhere (another device) shows up unless a drag is still being saved.
  useEffect(() => {
    if (pending.current === null) setDraft(state.kcalLimitValue);
  }, [state.kcalLimitValue]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current !== null) setKcalLimit(pending.current);
    },
    [],
  );

  const change = (value: number) => {
    setDraft(value);
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (pending.current !== null) setKcalLimit(pending.current);
      pending.current = null;
    }, SAVE_AFTER_MS);
  };

  const on = state.own['food.kcal_limit'];
  return (
    <View style={styles.block}>
      <ToggleRow
        label={def.label}
        description={def.description}
        value={on}
        onChange={(value) => setFeature('food.kcal_limit', value)}
        testID="feature-food.kcal_limit"
      />
      {on ? (
        <SliderField
          label="Limit per day"
          value={draft}
          onChange={change}
          min={KCAL_LIMIT_RANGE.min}
          max={KCAL_LIMIT_RANGE.max}
          step={KCAL_LIMIT_RANGE.step}
          strictMax
          format={(n) => `${n.toLocaleString()} kcal`}
          colour={colors.accent.peach}
          testID="kcal-limit-slider"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  chipOn: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
  pressed: { opacity: 0.75 },
});
