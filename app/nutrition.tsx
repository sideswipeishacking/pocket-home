/**
 * Nutrition overview for a day, week, month or any range of days. Numbers come from what was
 * logged (each entry's nutrition fixed when it was logged). Entries without values are counted
 * and said, never treated as zero.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  InlineMessage,
  ListRow,
  PixelIcon,
  Screen,
  SectionHeader,
  Segmented,
  Sheet,
  SliderField,
} from '@/components';
import { DatePickerSheet } from '@/components/DatePickerSheet';
import { useDbQuery } from '@/db/useDbQuery';
import type { FoodLog, Meal, Nutrition } from '@/db/schema';
import { readSettings } from '@/features/household/context';
import { updateSettings } from '@/features/household/repo';
import {
  EU_REFERENCE_INTAKES,
  formatNutrient,
  NUTRIENTS,
  nutrientUnit,
  nutrientValue,
  sumNutrition,
  type NutrientKey,
} from '@/features/food/nutrition';
import {
  effectiveTargets,
  headlineNutrient,
  NUTRIENT_SHORT,
  nutrientSummary,
  type FeatureState,
} from '@/features/modules/features';
import { KcalLimitControl, NutrientPicker } from '@/features/modules/ui/NutritionChoices';
import { useFeatures } from '@/features/modules/useFeatures';
import {
  averagePerLoggedDay,
  containsToday,
  customPeriod,
  dailyTotals,
  fromDayKey,
  periodFor,
  periodLabel,
  shiftPeriod,
  type Period,
  type PeriodKind,
} from '@/features/food/periods';
import { mealLabel, queryLogs, queryMeals } from '@/features/food/repo';
import { CalorieSplitBar, DailyBars, DailyTable, MeterList } from '@/features/food/ui/charts';
import { stackHeader } from '@/lib/stackHeader';
import { currentUserId } from '@/lib/user';
import { useLayout } from '@/lib/useLayout';
import { colors, radius, space } from '@/theme';

const KINDS: { value: PeriodKind; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'custom', label: 'Range' },
];

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export default function NutritionScreen() {
  const params = useLocalSearchParams<{ day?: string }>();
  const { isTabletLayout } = useLayout();
  const [period, setPeriod] = useState<Period>(() =>
    periodFor('day', params.day ? fromDayKey(params.day) : new Date()),
  );
  const [picker, setPicker] = useState<null | 'date' | 'range'>(null);
  const [asTable, setAsTable] = useState(false);
  const [editingTargets, setEditingTargets] = useState(false);
  const features = useFeatures();
  const headline = headlineNutrient(features.nutrients);
  const showsEnergy = features.nutrients.includes('energy_kcal');

  const data = useDbQuery(
    () => {
      const logs = queryLogs(period.from, period.to);
      const meals = queryMeals(period.from, period.to);
      const settings = readSettings(currentUserId());
      return { logs, meals, targets: settings.nutrition_targets ?? null };
    },
    ['food_logs', 'meals', 'household_settings'],
    [period.from.getTime(), period.to.getTime()],
  );
  const days = useMemo(() => dailyTotals(period, data.logs), [period, data.logs]);
  const total = useMemo(() => sumNutrition(data.logs.map((l) => l.nutrition)), [data.logs]);
  const single = period.kind === 'day';
  const avg = useMemo(() => (single ? null : averagePerLoggedDay(days)), [single, days]);
  const loggedDays = days.filter((d) => d.total.entries > 0).length;
  const shown = single ? total : avg;
  // The calorie limit counts only while it is switched on (Customize › Daily calorie limit).
  const kcalTarget = features.kcalLimit;
  const targets = effectiveTargets(data.targets, features);
  const atEnd = containsToday(period) || period.to > new Date();

  const changeKind = (kind: PeriodKind) => {
    if (kind === 'custom') {
      setPicker('range');
      return;
    }
    const anchor = containsToday(period) ? new Date() : period.from;
    setPeriod(periodFor(kind, anchor));
  };

  const openDay = (key: string) => setPeriod(periodFor('day', fromDayKey(key)));

  const nav = (
    <View style={styles.navRow}>
      <IconButton
        icon="back"
        accessibilityLabel="Earlier"
        onPress={() => setPeriod(shiftPeriod(period, -1))}
      />
      <Pressable
        style={styles.navLabel}
        onPress={() => setPicker(period.kind === 'custom' ? 'range' : 'date')}
        accessibilityRole="button"
        accessibilityLabel={`${periodLabel(period)}. Pick a date`}
        testID="nutrition-pick-date">
        <PixelIcon name="calendar" size={16} color={colors.accent.cyan} />
        <AppText variant="heading" numberOfLines={1}>
          {periodLabel(period)}
        </AppText>
      </Pressable>
      {atEnd ? (
        <View style={styles.navSpacer} />
      ) : (
        <IconButton
          icon="chevron"
          accessibilityLabel="Later"
          onPress={() => setPeriod(shiftPeriod(period, 1))}
        />
      )}
    </View>
  );

  const heroValue = headline ? nutrientValue(shown, headline) : undefined;
  const heroUnit = headline ? nutrientUnit(headline) : 'kcal';
  const heroTotal = headline ? nutrientSummary(total, [headline], 1) : null;
  const hero = (
    <Card testID="nutrition-hero">
      <AppText variant="caption" tone="secondary">
        {single
          ? headline
            ? NUTRIENT_SHORT[headline]
            : ''
          : `Average per logged day · ${loggedDays} of ${days.length} days logged`}
      </AppText>
      {headline ? (
        <View style={styles.heroRow}>
          <AppText
            style={styles.hero}
            accessibilityLabel={`${heroValue === undefined ? 'no value' : formatNutrient(heroValue, heroUnit === 'kcal' ? 'kilocalories' : 'grams')} ${NUTRIENT_SHORT[headline]}`}>
            {heroValue === undefined
              ? '–'
              : heroUnit === 'g'
                ? formatNutrient(heroValue, '').trim()
                : Math.round(heroValue).toLocaleString()}
          </AppText>
          <AppText variant="heading" tone="secondary">
            {heroUnit === 'g' ? `g ${NUTRIENT_SHORT[headline].toLowerCase()}` : heroUnit}
          </AppText>
          {headline === 'energy_kcal' && kcalTarget ? (
            <AppText variant="body" tone="secondary" style={styles.heroTarget}>
              {`of ${Math.round(kcalTarget).toLocaleString()}`}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {!single && total.entries > 0 && heroTotal ? (
        <AppText variant="caption" tone="secondary">
          {`Total ${heroTotal} in ${total.entries} entries`}
        </AppText>
      ) : null}
      {total.unknown > 0 ? (
        <InlineMessage
          tone="info"
          message={`${total.unknown} of ${total.entries} entries have no nutrition values (product without data), so the numbers are lower than what was eaten.`}
        />
      ) : null}
      {shown && features.on['food.macro_bar'] ? (
        <CalorieSplitBar total={shown} keys={features.nutrients} />
      ) : null}
    </Card>
  );

  const chart =
    !single && days.length > 1 && showsEnergy ? (
      <Card>
        <SectionHeader
          title="Energy per day"
          action={{
            label: asTable ? 'Show chart' : 'Show table',
            onPress: () => setAsTable((v) => !v),
          }}
        />
        {asTable ? (
          <DailyTable days={days} onOpenDay={openDay} />
        ) : (
          <DailyBars days={days} target={kcalTarget} onOpenDay={openDay} />
        )}
      </Card>
    ) : null;

  const meters = shown ? (
    <Card>
      <SectionHeader
        title={single ? 'Nutrients' : 'Nutrients per logged day'}
        action={{ label: 'Choose', onPress: () => setEditingTargets(true) }}
      />
      <MeterList total={shown} targets={targets} keys={features.nutrients} />
      {!targets ? (
        <AppText variant="caption" tone="secondary">
          No targets set. Tap Choose to pick the numbers you see and set your own targets.
        </AppText>
      ) : null}
    </Card>
  ) : null;

  const entries = single ? (
    <DayEntries logs={data.logs} meals={data.meals} headline={headline} />
  ) : null;

  const empty = total.entries === 0 && (
    <EmptyState
      illustration="empty-list"
      title={single ? 'Nothing logged this day' : 'Nothing logged in this period'}
      body="Scan or pick what you eat in the scanner; it shows up here with its nutrition."
      action={{
        label: 'Scan food',
        onPress: () => router.push({ pathname: '/checkout', params: { mode: 'use' } }),
      }}
    />
  );

  if (!features.on['food.nutrition']) {
    return (
      <Screen edges={['left', 'right', 'bottom']} testID="nutrition-screen">
        <Stack.Screen options={{ ...stackHeader, title: 'Nutrition' }} />
        <EmptyState
          illustration="empty-list"
          title="Nutrition numbers are off"
          body="Turn them on in Settings › Customize to see calories and nutrients here."
          action={{ label: 'Open Customize', onPress: () => router.push('/settings/features') }}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="nutrition-screen">
      <Stack.Screen options={{ ...stackHeader, title: 'Nutrition' }} />
      <Segmented label="Period" options={KINDS} value={period.kind} onChange={changeKind} />
      {nav}
      {empty ||
        (isTabletLayout ? (
          <View style={styles.columns}>
            <View style={styles.col}>
              {hero}
              {chart}
              {entries}
            </View>
            <View style={styles.col}>{meters}</View>
          </View>
        ) : (
          <>
            {hero}
            {chart}
            {meters}
            {entries}
          </>
        ))}
      <DatePickerSheet
        visible={picker === 'date'}
        title="Pick a date"
        onClose={() => setPicker(null)}
        max={new Date()}
        value={period.from}
        onPick={(d) => setPeriod(periodFor(period.kind === 'custom' ? 'day' : period.kind, d))}
      />
      <DatePickerSheet
        visible={picker === 'range'}
        title="Pick a range"
        onClose={() => setPicker(null)}
        max={new Date()}
        range={
          period.kind === 'custom'
            ? { from: period.from, to: new Date(period.to.getTime() - 1) }
            : null
        }
        onPickRange={(a, b) => setPeriod(customPeriod(a, b))}
      />
      <TargetsSheet
        visible={editingTargets}
        targets={data.targets}
        features={features}
        onClose={() => setEditingTargets(false)}
      />
    </Screen>
  );
}

function DayEntries({
  logs,
  meals,
  headline,
}: {
  logs: FoodLog[];
  meals: Meal[];
  headline: NutrientKey | null;
}) {
  const byMeal = new Map<string, FoodLog[]>();
  const loose: FoodLog[] = [];
  for (const l of logs) {
    if (l.meal_id) byMeal.set(l.meal_id, [...(byMeal.get(l.meal_id) ?? []), l]);
    else loose.push(l);
  }
  return (
    <Card>
      <SectionHeader title="What you had" />
      {meals.map((m) => {
        const list = byMeal.get(m.id) ?? [];
        const t = sumNutrition(list.map((l) => l.nutrition));
        return (
          <ListRow
            key={m.id}
            title={m.title}
            subtitle={`${timeOf(m.eaten_at)} · ${mealLabel(m.meal_type)} · ${list.length} ${list.length === 1 ? 'item' : 'items'}`}
            trailing={
              headline ? (
                <AppText variant="numeric">{nutrientSummary(t, [headline], 1) ?? '–'}</AppText>
              ) : undefined
            }
            leading={<PixelIcon name="food" size={20} color={colors.accent.mint} />}
            onPress={() => router.push({ pathname: '/meal/[id]', params: { id: m.id } })}
            chevron
            testID={`meal-row-${m.title}`}
          />
        );
      })}
      {loose.map((l) => (
        <ListRow
          key={l.id}
          title={l.title}
          subtitle={`${timeOf(l.eaten_at)} · ${formatNutrient(l.amount, l.unit === 'pack' ? ' packs' : l.unit === 'pcs' ? ' pcs' : ` ${l.unit}`)}`}
          trailing={
            headline ? (
              <AppText variant="numeric" tone={l.nutrition ? 'primary' : 'secondary'}>
                {nutrientSummary(l.nutrition, [headline], 1) ?? 'no data'}
              </AppText>
            ) : undefined
          }
          onPress={
            l.stock_item_id
              ? () => router.push({ pathname: '/item/[id]', params: { id: l.stock_item_id! } })
              : undefined
          }
        />
      ))}
    </Card>
  );
}

/** Energy has its own switch (the daily calorie limit); these are the nutrient targets. */
const TARGET_KEYS = NUTRIENTS.filter((n) => n.key !== 'energy_kj' && n.key !== 'energy_kcal');

/** Slider ranges for daily targets: wide enough for big appetites, steps a thumb can hit. */
const TARGET_RANGES: Partial<Record<string, { max: number; step: number }>> = {
  energy_kcal: { max: 4000, step: 50 },
  fat: { max: 200, step: 5 },
  saturated_fat: { max: 60, step: 1 },
  carbs: { max: 500, step: 5 },
  sugars: { max: 200, step: 5 },
  fiber: { max: 80, step: 1 },
  protein: { max: 300, step: 5 },
  salt: { max: 15, step: 0.5 },
};

function TargetsSheet({
  visible,
  targets,
  features,
  onClose,
}: {
  visible: boolean;
  targets: Nutrition | null;
  features: FeatureState;
  onClose: () => void;
}) {
  const keys = TARGET_KEYS.filter((n) => features.nutrients.includes(n.key));
  const toText = (t: Nutrition | null) =>
    Object.fromEntries(
      TARGET_KEYS.map((n) => [n.key, t?.[n.key] !== undefined ? String(t[n.key]) : '']),
    ) as Record<NutrientKey, string>;
  const [text, setText] = useState(() => toText(targets));
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) setText(toText(targets));
  }

  const save = () => {
    // Targets for nutrients not shown now are kept for when they are shown again.
    const out: Nutrition = { ...(targets ?? {}) };
    for (const n of keys) {
      delete out[n.key];
      const v = Number((text[n.key] ?? '').replace(',', '.'));
      if (text[n.key]?.trim() && Number.isFinite(v) && v > 0) out[n.key] = v;
    }
    updateSettings({ nutrition_targets: Object.keys(out).length > 0 ? out : null });
    onClose();
  };

  return (
    <Sheet visible={visible} title="Numbers and targets" onClose={onClose} testID="targets-sheet">
      <NutrientPicker chosen={features.nutrients} />
      <KcalLimitControl state={features} />
      {keys.length > 0 ? (
        <View style={styles.riBox}>
          <AppText variant="heading">Daily targets</AppText>
          <AppText variant="caption" tone="secondary">
            EU reference intakes for an average adult (Regulation (EU) 1169/2011): a general guide
            printed on food labels, not personal advice. Change any number to your own.
          </AppText>
          <Button
            label="Fill in EU reference intakes"
            variant="secondary"
            onPress={() =>
              setText((t) => ({
                ...t,
                ...Object.fromEntries(
                  keys.map((n) => [
                    n.key,
                    EU_REFERENCE_INTAKES[n.key] !== undefined
                      ? String(EU_REFERENCE_INTAKES[n.key])
                      : (t[n.key] ?? ''),
                  ]),
                ),
              }))
            }
            testID="targets-eu"
          />
        </View>
      ) : null}
      {keys.map((n) => {
        const range = TARGET_RANGES[n.key] ?? { max: 300, step: 5 };
        const current = Number((text[n.key] ?? '').replace(',', '.'));
        return (
          <SliderField
            key={n.key}
            label={n.label}
            value={Number.isFinite(current) ? current : 0}
            onChange={(v) => setText((t) => ({ ...t, [n.key]: v > 0 ? String(v) : '' }))}
            min={0}
            max={range.max}
            step={range.step}
            format={(v) => (v > 0 ? `${String(v).replace('.', ',')} ${n.unit}` : 'No target')}
            ends={['None', `${range.max} ${n.unit}`]}
            colour={colors.accent.cyan}
            testID={`target-${n.key}`}
          />
        );
      })}
      {keys.length > 0 ? (
        <Button label="Save targets" icon="check" onPress={save} testID="targets-save" />
      ) : null}
      {targets ? (
        <Button
          label="Remove all targets"
          variant="ghost"
          onPress={() => {
            updateSettings({ nutrition_targets: null });
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  navRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  navLabel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 44,
    borderRadius: radius.chip,
  },
  navSpacer: { width: 44 },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  hero: {
    fontSize: 48,
    lineHeight: 54,
    fontWeight: '800',
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  heroTarget: { marginLeft: space.xs },
  riBox: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.bg.sunken,
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
});
