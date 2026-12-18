/**
 * Food: the fast way to say "I used this". One tap to the scanner, one tap to start a meal, one tap
 * to use a recent product again. Today's nutrition sits underneath.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  ListRow,
  PixelIcon,
  Screen,
  SectionHeader,
  Sheet,
} from '@/components';
import { fx } from '@/components/fx';
import { TabHeader } from '@/components/TabHeader';
import { useDbQuery } from '@/db/useDbQuery';
import type { Product } from '@/db/schema';
import {
  formatNutrient,
  nutrientUnit,
  nutrientValue,
  sumNutrition,
  type NutrientKey,
  type NutritionTotal,
} from '@/features/food/nutrition';
import { periodFor } from '@/features/food/periods';
import {
  finishMeal,
  hydrateActiveMeal,
  mealLabel,
  mealTypeFor,
  MEAL_TYPES,
  pickStockItem,
  queryLogs,
  queryMeals,
  recentProducts,
  startMeal,
  useActiveMeal,
  type ConsumeResult,
  xpForNewEntry,
} from '@/features/food/repo';
import { CalorieSplitBar } from '@/features/food/ui/charts';
import { ProductThumb } from '@/features/food/ui/ProductThumb';
import { UsePanel } from '@/features/food/ui/UsePanel';
import { headlineNutrient, NUTRIENT_SHORT, nutrientSummary } from '@/features/modules/features';
import { useFeatures } from '@/features/modules/useFeatures';
import { useLayout } from '@/lib/useLayout';
import { colors, radius, space, touchTarget } from '@/theme';

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export default function Food() {
  const { isTabletLayout } = useLayout();
  const meal = useActiveMeal((s) => s.meal);
  const [using, setUsing] = useState<Product | null>(null);
  const [toast, setToast] = useState<{ text: string; result: ConsumeResult } | null>(null);
  const [wide, setWide] = useState(false);
  const features = useFeatures();
  const mealsOn = features.on['food.meals'];
  const numbersOn = features.on['food.nutrition'];
  const headline = numbersOn ? headlineNutrient(features.nutrients) : null;
  const others = features.nutrients.filter((k) => k !== headline);

  useEffect(() => hydrateActiveMeal(), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const data = useDbQuery(
    () => {
      const today = periodFor('day', new Date());
      const logs = queryLogs(today.from, today.to);
      return {
        logs,
        meals: queryMeals(today.from, today.to),
        recent: recentProducts(8),
      };
    },
    ['food_logs', 'meals', 'products'],
    [],
  );
  const total = sumNutrition(data.logs.map((l) => l.nutrition));
  const suggested = mealTypeFor();

  const scan = (
    <Pressable
      onPress={() => router.push({ pathname: '/checkout', params: { mode: 'use' } })}
      style={({ pressed }) => [styles.scan, pressed ? styles.scanPressed : null]}
      accessibilityRole="button"
      accessibilityLabel="Use and scan. Scan a barcode or pick what you used"
      testID="food-scan">
      <View style={styles.scanIcon}>
        <PixelIcon name="scan" size={36} color={colors.text.onAccent} />
      </View>
      <View style={styles.flex}>
        <AppText variant="title" tone="onAccent">
          Use & scan
        </AppText>
        <AppText variant="body" tone="onAccent">
          Scan a barcode, tap how much. Done.
        </AppText>
      </View>
    </Pressable>
  );

  const mealCard = !mealsOn ? null : meal ? (
    <Card testID="food-active-meal">
      <View style={styles.row}>
        <PixelIcon name="food" size={20} color={colors.accent.mint} />
        <AppText variant="heading" style={styles.flex}>
          {`${meal.title} is open`}
        </AppText>
      </View>
      <AppText tone="secondary">Everything you use now goes into it.</AppText>
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button
            label="Add food"
            icon="scan"
            onPress={() => router.push({ pathname: '/checkout', params: { mode: 'use' } })}
          />
        </View>
        <View style={styles.flex}>
          <Button
            label="Finish"
            variant="secondary"
            icon="check"
            onPress={() => {
              const done = finishMeal();
              if (!done) return;
              fx.confetti();
              fx.xp(xpForNewEntry('meal'));
              router.push({ pathname: '/meal/[id]', params: { id: done.id } });
            }}
            testID="food-finish-meal"
          />
        </View>
      </View>
    </Card>
  ) : (
    <View style={styles.mealChips} onLayout={(e) => setWide(e.nativeEvent.layout.width >= 520)}>
      {MEAL_TYPES.filter((m) => m.type !== 'other').map((m) => {
        const on = m.type === suggested;
        return (
          <Pressable
            key={m.type}
            onPress={() => {
              startMeal(m.type);
              router.push({ pathname: '/checkout', params: { mode: 'use' } });
            }}
            style={({ pressed }) => [
              styles.mealChip,
              wide ? styles.mealChipWide : null,
              on ? styles.mealChipOn : null,
              pressed ? styles.pressed : null,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Start ${m.label}${on ? ', suggested now' : ''}`}
            testID={`food-start-${m.type}`}>
            <PixelIcon
              name="food"
              size={16}
              color={on ? colors.text.onAccent : colors.accent.mint}
            />
            <AppText
              variant="bodyStrong"
              style={{ color: on ? colors.text.onAccent : colors.text.primary }}>
              {m.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );

  const recent =
    features.on['food.recent'] && data.recent.length > 0 ? (
      <View style={styles.section}>
        <SectionHeader title="Use again" icon="refresh" />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.recentRow}>
          {data.recent.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setUsing(p)}
              style={({ pressed }) => [styles.recent, pressed ? styles.pressed : null]}
              accessibilityRole="button"
              accessibilityLabel={`Use ${p.name} again`}
              testID={`food-recent-${p.name}`}>
              <ProductThumb product={p} size={48} />
              <AppText variant="caption" numberOfLines={2} center>
                {p.name}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    ) : null;

  const loose = data.logs.filter((l) => !l.meal_id || !mealsOn).length;
  const today = (
    <Card testID="food-today">
      <SectionHeader
        title="Today"
        icon="flame"
        action={
          numbersOn ? { label: 'Overview', onPress: () => router.push('/nutrition') } : undefined
        }
      />
      {headline ? (
        <Headline total={total} nutrient={headline} limit={features.kcalLimit} />
      ) : data.logs.length === 0 ? null : (
        <View style={styles.kcalRow}>
          <AppText style={styles.kcal}>{String(data.logs.length)}</AppText>
          <AppText variant="heading" tone="secondary">
            {data.logs.length === 1 ? 'thing eaten' : 'things eaten'}
          </AppText>
        </View>
      )}
      {total.entries === 0 ? (
        <AppText tone="secondary">Nothing logged yet today.</AppText>
      ) : (
        <>
          {headline && others.length > 0 ? <NutrientStats total={total} keys={others} /> : null}
          {numbersOn && features.on['food.macro_bar'] ? (
            <CalorieSplitBar total={total} keys={features.nutrients} />
          ) : null}
        </>
      )}
      {mealsOn
        ? data.meals.map((m) => {
            const list = data.logs.filter((l) => l.meal_id === m.id);
            const t = sumNutrition(list.map((l) => l.nutrition));
            const figure = headline ? nutrientSummary(t, [headline], 1) : null;
            return (
              <ListRow
                key={m.id}
                title={m.title}
                subtitle={`${timeOf(m.eaten_at)} · ${list.length} ${list.length === 1 ? 'item' : 'items'}`}
                trailing={figure ? <AppText variant="numeric">{figure}</AppText> : undefined}
                onPress={() => router.push({ pathname: '/meal/[id]', params: { id: m.id } })}
                chevron
              />
            );
          })
        : null}
      {mealsOn && loose > 0 ? (
        <AppText variant="caption" tone="secondary">
          {`${loose} more outside a meal`}
        </AppText>
      ) : null}
    </Card>
  );

  const toastView = toast ? (
    <View style={styles.toast} accessibilityLiveRegion="polite">
      <PixelIcon name="check" size={16} color={colors.accent.mint} />
      <AppText variant="bodyStrong" style={styles.flex} numberOfLines={2}>
        {toast.text}
      </AppText>
      <Button
        label="Undo"
        variant="ghost"
        fullWidth={false}
        onPress={() => {
          toast.result.undo();
          setToast(null);
        }}
      />
    </View>
  ) : null;

  return (
    <Screen testID="food-screen">
      <TabHeader
        title="Food"
        subtitle={meal && mealsOn ? `${mealLabel(meal.type)} open` : undefined}
      />
      {toastView}
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {scan}
            {mealCard}
            {recent}
            <Button
              label="Add a new product"
              variant="ghost"
              icon="plus"
              onPress={() => router.push('/item/new')}
            />
          </View>
          <View style={styles.col}>{today}</View>
        </View>
      ) : (
        <>
          {scan}
          {mealCard}
          {recent}
          {today}
          <Button
            label="Add a new product"
            variant="ghost"
            icon="plus"
            onPress={() => router.push('/item/new')}
          />
        </>
      )}
      <Sheet visible={!!using} title="How much?" onClose={() => setUsing(null)}>
        {using ? (
          <UsePanel
            product={using}
            item={pickStockItem(using.id)}
            mealTitle={meal?.title}
            onUsed={(result, summary) => {
              setUsing(null);
              setToast({ text: summary, result });
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

/** The big number of the day: the first chosen nutrient, against the limit when it is on. */
function Headline({
  total,
  nutrient,
  limit,
}: {
  total: NutritionTotal;
  nutrient: NutrientKey;
  limit: number | null;
}) {
  const value = nutrientValue(total, nutrient) ?? 0;
  const unit = nutrientUnit(nutrient);
  const isKcal = nutrient === 'energy_kcal';
  const big = unit === 'g' ? formatNutrient(value, '').trim() : Math.round(value).toLocaleString();
  const after =
    isKcal && limit
      ? `/ ${limit.toLocaleString()} kcal`
      : unit === 'g'
        ? `g ${NUTRIENT_SHORT[nutrient].toLowerCase()}`
        : unit;
  const over = isKcal && limit !== null && value > limit;
  return (
    <View style={styles.kcalRow}>
      <AppText style={[styles.kcal, over ? styles.over : null]}>{big}</AppText>
      <AppText variant="heading" tone="secondary">
        {after}
      </AppText>
    </View>
  );
}

/** The other chosen nutrients as small figures under the headline. */
function NutrientStats({ total, keys }: { total: NutritionTotal; keys: readonly NutrientKey[] }) {
  return (
    <View style={styles.stats}>
      {keys.map((k) => (
        <View key={k} style={styles.stat}>
          <AppText variant="bodyStrong">
            {nutrientUnit(k) === 'g'
              ? formatNutrient(nutrientValue(total, k), 'g')
              : `${Math.round(nutrientValue(total, k) ?? 0).toLocaleString()} ${nutrientUnit(k)}`}
          </AppText>
          <AppText variant="caption" tone="secondary">
            {NUTRIENT_SHORT[k]}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  over: { color: colors.accent.peach },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    flexGrow: 1,
    flexBasis: '22%',
    minWidth: 72,
    paddingVertical: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.chip,
    backgroundColor: colors.bg.sunken,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttons: { flexDirection: 'row', gap: space.sm },
  section: { gap: space.sm },
  scan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.sheet,
    backgroundColor: colors.accent.mint,
    borderBottomWidth: 6,
    borderBottomColor: '#3FAF92',
    minHeight: 96,
  },
  scanPressed: { borderBottomWidth: 2, marginTop: 4 },
  scanIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: 'rgba(14,20,48,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  mealChipWide: { flexBasis: '22%' },
  mealChip: {
    // Two across on phones ("Breakfast" does not fit a quarter of 375 pt), four on wide screens.
    flexGrow: 1,
    flexBasis: '40%',
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.raised,
  },
  mealChipOn: { backgroundColor: colors.accent.peach, borderColor: colors.accent.peach },
  pressed: { opacity: 0.7 },
  recentRow: { gap: space.sm, paddingRight: space.lg },
  recent: {
    // Wide enough for one long German word per line ("Naturjoghurt", "Vollkornbrot").
    width: 104,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.xs,
    borderRadius: radius.card,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  kcal: { fontSize: 40, lineHeight: 46, fontWeight: '800', color: colors.text.primary },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.accent.mint,
    backgroundColor: colors.bg.raised,
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
});
