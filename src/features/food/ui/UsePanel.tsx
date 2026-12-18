/**
 * "How much did you use?" One tap on a quick amount logs it (stock + food log); any other amount
 * is dragged on a slider (or typed after tapping its value) and takes one more tap. Shown under
 * the scanner, in a sheet from the Food tab and on an item.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, PixelIcon, Segmented, SliderField } from '@/components';
import { fx } from '@/components/fx';
import type { Product, StockItem } from '@/db/schema';
import { quantityText } from '@/features/inventory/stock-state';
import { colors, radius, space, touchTarget } from '@/theme';

import { nutrientSummary } from '@/features/modules/features';
import { useFeatures } from '@/features/modules/useFeatures';

import { scaleNutrition } from '../nutrition';
import { isEdible, consumeProduct, xpForNewEntry, type ConsumeResult } from '../repo';
import { netQuantity, resolveAmount, type UseUnit } from '../use-math';
import { formatQuantity, tidy } from '../units';
import { ProductThumb } from './ProductThumb';

type Quick = { key: string; label: string; detail: string | null; amount: number; unit: UseUnit };

type Range = { min: number; max: number; step: number; start: number };

/** The slider's range for a unit: up to what is left (at least one pack), in steps that fit. */
export function sliderRange(
  product: Product,
  item: Pick<StockItem, 'open_fraction' | 'unopened'> | null,
  unit: UseUnit,
): Range {
  const net = netQuantity(product);
  const left = item ? item.unopened + item.open_fraction : 0;
  const packs = Math.max(1, left);
  if (unit === 'pack') {
    const step = packs > 4 ? 0.25 : 0.05;
    return { min: step, max: Math.ceil(packs / step) * step, step, start: Math.min(1, packs) / 4 };
  }
  if (unit === 'pcs') {
    const max = Math.max(1, Math.round((net?.unit === 'pcs' ? net.quantity : 1) * packs));
    return { min: 1, max, step: 1, start: 1 };
  }
  const size = net && net.unit === unit ? net.quantity * packs : 1000;
  const step = size <= 300 ? 5 : size <= 2000 ? 10 : 50;
  const max = Math.max(step, Math.ceil(size / step) * step);
  const serving = product.serving_size && net?.unit === unit ? product.serving_size : max / 4;
  const start = Math.min(max, Math.max(step, Math.round(serving / step) * step));
  return { min: step, max, step, start };
}

/**
 * The quick amounts for a product. Amounts bigger than what is left (unopened packs plus the
 * open one) are left out, except when the stock reads zero: it may simply not be recorded.
 */
export function quickAmounts(
  product: Product,
  item: Pick<StockItem, 'open_fraction' | 'unopened'> | null,
): Quick[] {
  const all = allQuickAmounts(product, item);
  const left = item ? item.unopened + item.open_fraction : 0;
  if (left <= 0) return all;
  const net = netQuantity(product);
  const packs = (q: Quick) =>
    q.unit === 'pack' ? q.amount : net && q.unit === net.unit ? q.amount / net.quantity : 0;
  const fits = all.filter((q) => q.key === 'rest' || packs(q) <= left + 1e-6);
  return fits.length > 0 ? fits : all;
}

function allQuickAmounts(product: Product, item: Pick<StockItem, 'open_fraction'> | null): Quick[] {
  const net = netQuantity(product);
  const open = item?.open_fraction ?? 0;
  const out: Quick[] = [];
  if (net?.unit === 'pcs') {
    for (const n of [1, 2, 3]) {
      if (n < net.quantity)
        out.push({
          key: `pcs${n}`,
          label: `${n}`,
          detail: n === 1 ? 'piece' : 'pieces',
          amount: n,
          unit: 'pcs',
        });
    }
    out.push({
      key: 'all',
      label: 'All',
      detail: formatQuantity(net.quantity, 'pcs'),
      amount: net.quantity,
      unit: 'pcs',
    });
    return out;
  }
  if (net) {
    if (open > 0 && open < 1) {
      const rest = tidy(open * net.quantity);
      out.push({
        key: 'rest',
        label: 'Rest of open',
        detail: formatQuantity(rest, net.unit),
        amount: rest,
        unit: net.unit,
      });
    }
    if (product.serving_size && product.serving_size < net.quantity) {
      out.push({
        key: 'serving',
        label: '1 serving',
        detail: formatQuantity(product.serving_size, net.unit),
        amount: product.serving_size,
        unit: net.unit,
      });
    }
    out.push(
      {
        key: 'quarter',
        label: '¼ pack',
        detail: formatQuantity(net.quantity / 4, net.unit),
        amount: tidy(net.quantity / 4),
        unit: net.unit,
      },
      {
        key: 'half',
        label: '½ pack',
        detail: formatQuantity(net.quantity / 2, net.unit),
        amount: tidy(net.quantity / 2),
        unit: net.unit,
      },
      {
        key: 'whole',
        label: 'Whole pack',
        detail: formatQuantity(net.quantity, net.unit),
        amount: net.quantity,
        unit: net.unit,
      },
    );
    return out;
  }
  if (open > 0 && open < 1)
    out.push({
      key: 'rest',
      label: 'Rest of open',
      detail: null,
      amount: tidy(open),
      unit: 'pack',
    });
  out.push(
    { key: 'quarter', label: '¼ pack', detail: null, amount: 0.25, unit: 'pack' },
    { key: 'half', label: '½ pack', detail: null, amount: 0.5, unit: 'pack' },
    { key: 'whole', label: 'Whole pack', detail: null, amount: 1, unit: 'pack' },
  );
  return out;
}

type Props = {
  product: Product;
  item: StockItem | null;
  /** "Lunch": shown so it's clear where the food goes. */
  mealTitle?: string | null;
  onUsed: (result: ConsumeResult, summary: string) => void;
  testID?: string;
};

export function UsePanel({ product, item, mealTitle, onUsed, testID }: Props) {
  const net = netQuantity(product);
  const quick = useMemo(() => quickAmounts(product, item), [product, item]);
  const unitOptions: { value: UseUnit; label: string }[] = net
    ? [
        { value: net.unit, label: net.unit },
        { value: 'pack', label: 'packs' },
      ]
    : [
        { value: 'pack', label: 'packs' },
        { value: 'g', label: 'g' },
        { value: 'ml', label: 'ml' },
      ];
  const [unit, setUnit] = useState<UseUnit>(unitOptions[0]!.value);
  const range = useMemo(() => sliderRange(product, item, unit), [product, item, unit]);
  // null: the slider shows the range's starting point until it is moved.
  const [picked, setPicked] = useState<{ unit: UseUnit; value: number } | null>(null);
  const amount = picked && picked.unit === unit ? picked.value : range.start;
  const features = useFeatures();
  // Nutrition only where food is logged and its numbers are wanted.
  const logsFood = isEdible(product) && features.on.food;
  const showNumbers = logsFood && features.on['food.nutrition'];
  const edible = logsFood;

  const preview = (value: number, u: UseUnit) => {
    if (!showNumbers || !(value > 0)) return null;
    const { grams } = resolveAmount(product, value, u);
    return nutrientSummary(scaleNutrition(product.nutrition, grams), features.nutrients, 2);
  };

  const logUse = (value: number, u: UseUnit, label: string, at?: { x: number; y: number }) => {
    const result = consumeProduct({
      productId: product.id,
      itemId: item?.id,
      amount: value,
      unit: u,
    });
    if (!result) return;
    // Haptic + tick sound, and a pixel burst where the finger was (hidden under a sheet).
    fx.success(at?.x, at?.y, colors.accent.mint);
    if (result.logId) fx.xp(xpForNewEntry('food'), at?.x, at?.y);
    onUsed(result, `${product.name}: ${label}`);
    setPicked(null);
  };

  const stock = item
    ? item.state === 'unknown'
      ? 'Not counted'
      : quantityText(item.unopened, item.open_fraction)
    : 'Not in stock';

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.head}>
        <ProductThumb product={product} size={56} />
        <View style={styles.flex}>
          <AppText variant="heading" numberOfLines={2}>
            {product.name}
          </AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={2}>
            {[
              product.full_name && product.full_name !== product.name
                ? product.full_name
                : product.brand,
              stock,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          {mealTitle && edible && features.on['food.meals'] ? (
            <AppText variant="caption" style={{ color: colors.accent.mint }}>
              {`Goes into: ${mealTitle}`}
            </AppText>
          ) : null}
        </View>
      </View>

      <View style={styles.grid} accessibilityRole="list">
        {quick.map((q) => {
          const p = preview(q.amount, q.unit);
          return (
            <Pressable
              key={q.key}
              onPress={(e) =>
                logUse(q.amount, q.unit, q.detail ? `${q.label} (${q.detail})` : q.label, {
                  x: e.nativeEvent.pageX,
                  y: e.nativeEvent.pageY,
                })
              }
              accessibilityRole="button"
              accessibilityLabel={`Use ${q.label}${q.detail ? `, ${q.detail}` : ''}${p ? `, ${p}` : ''}`}
              style={({ pressed }) => [styles.quick, pressed ? styles.quickPressed : null]}
              testID={`use-${q.key}`}>
              <AppText variant="bodyStrong" tone="onAccent" center>
                {q.label}
              </AppText>
              {q.detail ? (
                <AppText variant="caption" tone="onAccent" center>
                  {q.detail}
                </AppText>
              ) : null}
              {p ? (
                <AppText variant="caption" tone="onAccent" center style={styles.kcal}>
                  {p}
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <Segmented label="Other amount in" options={unitOptions} value={unit} onChange={setUnit} />
      <SliderField
        label="Other amount"
        value={amount}
        onChange={(value) => setPicked({ unit, value })}
        min={range.min}
        max={range.max}
        step={range.step}
        format={(v) => formatQuantity(v, unit)}
        hint={showNumbers ? (preview(amount, unit) ?? 'No nutrition values yet') : undefined}
        testID="use-amount"
      />
      <Button
        label={`Use ${formatQuantity(amount, unit)}`}
        icon="check"
        onPress={() => logUse(amount, unit, formatQuantity(amount, unit))}
        testID="use-custom"
      />
      {!isEdible(product) && features.on.food ? (
        <View style={styles.note}>
          <PixelIcon name="info" size={12} color={colors.text.secondary} />
          <AppText variant="caption" tone="secondary" style={styles.flex}>
            Not food: only the stock changes, nothing goes into your nutrition.
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  head: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  quick: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: touchTarget + 16,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.accent.mint,
    borderBottomWidth: 4,
    borderBottomColor: '#3FAF92',
    justifyContent: 'center',
  },
  quickPressed: { borderBottomWidth: 1, marginTop: 3, backgroundColor: '#8BF0D4' },
  kcal: { opacity: 0.8 },
  note: { flexDirection: 'row', gap: space.xs, alignItems: 'center' },
});
