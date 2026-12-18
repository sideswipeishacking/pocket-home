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
import { readSettings } from '@/features/household/context';
import { formatNutrient, sumNutrition } from '@/features/food/nutrition';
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
import { MacroBar } from '@/features/food/ui/charts';
import { ProductThumb } from '@/features/food/ui/ProductThumb';
import { UsePanel } from '@/features/food/ui/UsePanel';
import { currentUserId } from '@/lib/user';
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
        target: readSettings(currentUserId()).nutrition_targets?.energy_kcal ?? null,
      };
    },
    ['food_logs', 'meals', 'products', 'household_settings'],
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

  const mealCard = meal ? (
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
    data.recent.length > 0 ? (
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

  const today = (
    <Card testID="food-today">
      <SectionHeader
        title="Today"
        icon="flame"
        action={{ label: 'Overview', onPress: () => router.push('/nutrition') }}
      />
      <View style={styles.kcalRow}>
        <AppText style={styles.kcal}>{Math.round(total.energy_kcal).toLocaleString()}</AppText>
        <AppText variant="heading" tone="secondary">
          {data.target ? `/ ${Math.round(data.target).toLocaleString()} kcal` : 'kcal'}
        </AppText>
      </View>
      {total.entries > 0 ? (
        <MacroBar total={total} />
      ) : (
        <AppText tone="secondary">Nothing logged yet today.</AppText>
      )}
      {data.meals.map((m) => {
        const list = data.logs.filter((l) => l.meal_id === m.id);
        const t = sumNutrition(list.map((l) => l.nutrition));
        return (
          <ListRow
            key={m.id}
            title={m.title}
            subtitle={`${timeOf(m.eaten_at)} · ${list.length} ${list.length === 1 ? 'item' : 'items'}`}
            trailing={<AppText variant="numeric">{`${Math.round(t.energy_kcal)} kcal`}</AppText>}
            onPress={() => router.push({ pathname: '/meal/[id]', params: { id: m.id } })}
            chevron
          />
        );
      })}
      {data.logs.filter((l) => !l.meal_id).length > 0 ? (
        <AppText variant="caption" tone="secondary">
          {`${data.logs.filter((l) => !l.meal_id).length} more outside a meal · protein ${formatNutrient(total.protein, 'g')} today`}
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
      <TabHeader title="Food" subtitle={meal ? `${mealLabel(meal.type)} open` : undefined} />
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
