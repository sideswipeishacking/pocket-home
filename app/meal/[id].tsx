/** One meal: what went into it, its nutrition, and quick edits. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  ListRow,
  Screen,
  SectionHeader,
  Segmented,
  Sheet,
  SliderField,
  TextField,
  TimeInput,
} from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import type { FoodLog, MealType } from '@/db/schema';
import {
  formatNutrient,
  NUTRIENTS,
  nutrientUnit,
  nutrientValue,
  sumNutrition,
} from '@/features/food/nutrition';
import { headlineNutrient, NUTRIENT_SHORT, nutrientSummary } from '@/features/modules/features';
import { useFeatures } from '@/features/modules/useFeatures';
import {
  deleteLog,
  deleteMeal,
  MEAL_TYPES,
  queryMeal,
  queryMealLogs,
  resumeMeal,
  updateLogAmount,
  updateMeal,
  useActiveMeal,
} from '@/features/food/repo';
import { CalorieSplitBar } from '@/features/food/ui/charts';
import { dayKey } from '@/features/food/periods';
import { formatQuantity } from '@/features/food/units';
import { stackHeader } from '@/lib/stackHeader';
import { useLayout } from '@/lib/useLayout';
import { colors, space } from '@/theme';

const amountText = (l: FoodLog) => formatQuantity(l.amount, l.unit as 'g' | 'ml' | 'pcs' | 'pack');

/** Slider range for changing a logged amount: up to a few times what was logged. */
function amountRange(l: FoodLog): { min: number; max: number; step: number } {
  if (l.unit === 'pack')
    return { min: 0.05, max: Math.max(2, Math.ceil(l.amount * 3)), step: 0.05 };
  if (l.unit === 'pcs') return { min: 1, max: Math.max(6, Math.ceil(l.amount * 3)), step: 1 };
  const max = Math.max(250, Math.ceil((l.amount * 3) / 50) * 50);
  return { min: 5, max, step: max > 1000 ? 10 : 5 };
}

export default function MealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isTabletLayout } = useLayout();
  const active = useActiveMeal((s) => s.meal);
  const features = useFeatures();
  const numbersOn = features.on['food.nutrition'];
  const headline = numbersOn ? headlineNutrient(features.nutrients) : null;
  const data = useDbQuery(
    () => {
      const meal = queryMeal(id);
      return meal ? { meal, logs: queryMealLogs(id) } : null;
    },
    ['meals', 'food_logs'],
    [id],
  );
  const [editing, setEditing] = useState<FoodLog | null>(null);
  const [amount, setAmount] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');

  if (!data) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ ...stackHeader, title: 'Meal' }} />
        <EmptyState
          illustration="no-results"
          title="Meal not found"
          body="It may have been deleted on another device."
          action={{ label: 'Back', onPress: () => router.back() }}
        />
      </Screen>
    );
  }
  const { meal, logs } = data;
  const total = sumNutrition(logs.map((l) => l.nutrition));
  const eaten = new Date(meal.eaten_at);
  const time = `${String(eaten.getHours()).padStart(2, '0')}:${String(eaten.getMinutes()).padStart(2, '0')}`;
  const isActive = active?.id === meal.id;

  const summary = (
    <Card testID="meal-summary">
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <AppText variant="title">{meal.title}</AppText>
          <AppText tone="secondary">
            {`${eaten.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · ${time}`}
          </AppText>
        </View>
        <Button
          label="Rename"
          variant="ghost"
          fullWidth={false}
          onPress={() => {
            setTitle(meal.title);
            setRenaming(true);
          }}
        />
      </View>
      {headline ? (
        <View style={styles.kcalRow}>
          <AppText style={styles.kcal}>
            {nutrientUnit(headline) === 'g'
              ? formatNutrient(nutrientValue(total, headline), '').trim()
              : Math.round(nutrientValue(total, headline) ?? 0).toLocaleString()}
          </AppText>
          <AppText variant="heading" tone="secondary">
            {nutrientUnit(headline) === 'g'
              ? `g ${NUTRIENT_SHORT[headline].toLowerCase()}`
              : nutrientUnit(headline)}
          </AppText>
        </View>
      ) : null}
      {numbersOn && total.unknown > 0 ? (
        <AppText variant="caption" tone="secondary">
          {`${total.unknown} of ${total.entries} items have no nutrition values and aren’t counted.`}
        </AppText>
      ) : null}
      {numbersOn && features.on['food.macro_bar'] ? (
        <CalorieSplitBar total={total} keys={features.nutrients} />
      ) : null}
      <Segmented<MealType>
        label="Meal"
        scrollable
        options={MEAL_TYPES.map((m) => ({ value: m.type, label: m.label }))}
        value={meal.meal_type}
        onChange={(t) => updateMeal(meal.id, { meal_type: t })}
      />
      <TimeInput
        label="Eaten at"
        value={time}
        onCommit={(hhmm: string) => {
          const [h, m] = hhmm.split(':').map(Number);
          const d = new Date(eaten);
          d.setHours(h ?? 0, m ?? 0, 0, 0);
          updateMeal(meal.id, { eaten_at: d.toISOString() });
        }}
      />
    </Card>
  );

  const items = (
    <Card>
      <SectionHeader
        title={`In this meal (${logs.length})`}
        action={{
          label: isActive ? 'Scan more' : 'Add more',
          onPress: () => {
            resumeMeal(meal);
            router.push({ pathname: '/checkout', params: { mode: 'use' } });
          },
        }}
      />
      {logs.length === 0 ? (
        <AppText tone="secondary">Nothing yet. Scan or pick what you ate.</AppText>
      ) : null}
      {logs.map((l) => {
        const figure = headline ? nutrientSummary(l.nutrition, [headline], 1) : null;
        return (
          <ListRow
            key={l.id}
            title={l.title}
            subtitle={amountText(l)}
            trailing={
              headline ? (
                <AppText variant="numeric" tone={figure ? 'primary' : 'secondary'}>
                  {figure ?? 'no data'}
                </AppText>
              ) : undefined
            }
            onPress={() => {
              setEditing(l);
              setAmount(String(l.amount));
            }}
            accessibilityHint="Change the amount or remove it"
            testID={`meal-log-${l.title}`}
          />
        );
      })}
    </Card>
  );

  const table = numbersOn ? (
    <Card>
      <SectionHeader title="Nutrition" />
      {NUTRIENTS.filter((n) => features.nutrients.includes(n.key)).map((n) => (
        <View key={n.key} style={[styles.tr, n.sub ? styles.sub : null]}>
          <AppText variant={n.sub ? 'caption' : 'body'} style={styles.flex}>
            {n.label}
          </AppText>
          <AppText variant="numeric">
            {formatNutrient(
              n.key === 'energy_kcal'
                ? total.energy_kcal
                : (total[n.key as keyof typeof total] as number | undefined),
              n.unit,
            )}
          </AppText>
        </View>
      ))}
    </Card>
  ) : null;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="meal-screen">
      <Stack.Screen options={{ ...stackHeader, title: 'Meal' }} />
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {summary}
            {items}
          </View>
          <View style={styles.col}>{table}</View>
        </View>
      ) : (
        <>
          {summary}
          {items}
          {table}
        </>
      )}
      <Button
        label="Show the whole day"
        variant="secondary"
        icon="calendar"
        onPress={() => router.push({ pathname: '/nutrition', params: { day: dayKey(eaten) } })}
      />
      <Button
        label="Delete meal"
        variant="danger"
        icon="trash"
        onPress={() => {
          deleteMeal(meal.id);
          router.back();
        }}
        accessibilityHint="Removes the meal and its entries from your nutrition. Stock is not changed."
      />

      <Sheet visible={!!editing} title={editing?.title ?? ''} onClose={() => setEditing(null)}>
        {editing ? (
          <SliderField
            label="Amount"
            value={Number(amount.replace(',', '.')) || 0}
            onChange={(v) => setAmount(String(v))}
            {...amountRange(editing)}
            format={(v) => formatQuantity(v, editing.unit as 'g' | 'ml' | 'pcs' | 'pack')}
            testID="meal-log-amount"
          />
        ) : null}
        <Button
          label="Save amount"
          icon="check"
          onPress={() => {
            const v = Number(amount.replace(',', '.'));
            if (editing && v > 0) updateLogAmount(editing, v);
            setEditing(null);
          }}
        />
        <Button
          label="Remove, and put it back in stock"
          variant="secondary"
          onPress={() => {
            if (editing) deleteLog(editing, true);
            setEditing(null);
          }}
        />
        <Button
          label="Remove from the meal only"
          variant="ghost"
          onPress={() => {
            if (editing) deleteLog(editing, false);
            setEditing(null);
          }}
        />
      </Sheet>
      <Sheet visible={renaming} title="Rename meal" onClose={() => setRenaming(false)}>
        <TextField label="Name" value={title} onChangeText={setTitle} placeholder="Pasta night" />
        <Button
          label="Save"
          icon="check"
          disabled={!title.trim()}
          onPress={() => {
            updateMeal(meal.id, { title: title.trim() });
            setRenaming(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  kcal: { fontSize: 40, lineHeight: 46, fontWeight: '800', color: colors.text.primary },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 32,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  sub: { paddingLeft: space.lg },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
});
