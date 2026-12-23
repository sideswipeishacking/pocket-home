/**
 * The inventory items a task uses: search the household's products, set how much each time, and
 * see what is at home. Missing items go to the shopping list with one tap.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, IconButton, Stepper, TextField } from '@/components';
import type { ChoreSupply, SupplyUnit } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import {
  MAX_SUPPLIES,
  addMissingToShopping,
  amountText,
  missingSupplies,
  supplyStatus,
  unitsFor,
  type SupplyStatus,
} from '@/features/chores/supplies';
import { queryProducts } from '@/features/inventory/repo';
import { formatAmount } from '@/features/inventory/stock-state';
import { normalise } from '@/features/receipts/match';
import { colors, space, touchTarget } from '@/theme';

import { ChoiceChips } from './ChoiceChips';

const TABLES = ['products', 'stock_items'] as const;
const STEP: Record<SupplyUnit, number> = { pack: 0.25, pcs: 1, g: 10, ml: 10 };
const MAX: Record<SupplyUnit, number> = { pack: 20, pcs: 100, g: 5000, ml: 5000 };
const UNIT_LABEL: Record<SupplyUnit, string> = {
  pack: 'Packs',
  pcs: 'Pieces',
  g: 'Grams',
  ml: 'Millilitres',
};

/** "At home: 2 packs", "Missing: 0 of 1 pack at home", "Stock not counted yet". */
export function supplyLine(s: SupplyStatus): {
  text: string;
  tone: 'success' | 'danger' | 'secondary';
} {
  if (!s.product) return { text: 'This item was removed from the inventory', tone: 'secondary' };
  if (s.state === 'unknown') return { text: 'Stock not counted yet', tone: 'secondary' };
  const have = `${formatAmount(s.havePacks)} ${s.havePacks === 1 ? 'pack' : 'packs'}`;
  if (s.state === 'enough') return { text: `At home: ${have}`, tone: 'success' };
  return { text: `Missing: ${have} at home`, tone: 'danger' };
}

export function SuppliesEditor({
  supplies,
  onChange,
}: {
  supplies: ChoreSupply[];
  onChange: (next: ChoreSupply[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const data = useDbQuery(
    () => ({ products: queryProducts(), status: supplyStatus(supplies) }),
    TABLES,
    [supplies],
  );
  const missing = missingSupplies(data.status);
  const q = normalise(query);
  const used = new Set(supplies.map((s) => s.product_id));
  const matches =
    q.length >= 2
      ? data.products
          .filter((p) => !used.has(p.id) && normalise(`${p.name} ${p.brand ?? ''}`).includes(q))
          .slice(0, 6)
      : [];

  const update = (index: number, patch: Partial<ChoreSupply>) =>
    onChange(supplies.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  return (
    <View style={styles.block}>
      <AppText variant="bodyStrong">Needs from the inventory</AppText>
      <AppText variant="caption" tone="secondary">
        Ticking the task off takes these out of the inventory; unticking puts them back.
      </AppText>
      {data.status.map((s, index) => {
        const line = supplyLine(s);
        const units = s.product ? unitsFor(s.product) : (['pack'] as SupplyUnit[]);
        return (
          <View
            key={s.supply.product_id}
            style={styles.item}
            testID={`supply-${s.product?.name ?? index}`}>
            <View style={styles.itemHead}>
              <View style={styles.itemText}>
                <AppText variant="bodyStrong">{s.product?.name ?? 'Removed item'}</AppText>
                <AppText variant="caption" tone={line.tone}>
                  {`${amountText(s.supply.amount, s.supply.unit)} each time · ${line.text}`}
                </AppText>
              </View>
              <IconButton
                icon="trash"
                accessibilityLabel={`Remove ${s.product?.name ?? 'item'}`}
                onPress={() => onChange(supplies.filter((_, i) => i !== index))}
              />
            </View>
            {units.length > 1 ? (
              <ChoiceChips
                single
                label={`Unit for ${s.product?.name ?? 'item'}`}
                choices={units.map((u) => ({ value: u, label: UNIT_LABEL[u] }))}
                selected={[s.supply.unit]}
                onToggle={(unit) =>
                  update(index, {
                    unit,
                    amount: unit === 'pack' ? 1 : STEP[unit] * (unit === 'pcs' ? 1 : 10),
                  })
                }
              />
            ) : null}
            <Stepper
              label="Amount each time"
              value={s.supply.amount}
              min={STEP[s.supply.unit]}
              max={MAX[s.supply.unit]}
              step={STEP[s.supply.unit]}
              onChange={(amount) => update(index, { amount })}
              format={(n) => amountText(n, s.supply.unit)}
            />
          </View>
        );
      })}
      {supplies.length < MAX_SUPPLIES ? (
        <>
          <TextField
            label="Add an item"
            placeholder="Search your inventory, e.g. glass cleaner"
            value={query}
            onChangeText={setQuery}
            testID="supply-search"
          />
          {matches.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => {
                onChange([...supplies, { product_id: p.id, amount: 1, unit: 'pack' }]);
                setQuery('');
              }}
              style={({ pressed }) => [styles.match, pressed ? styles.pressed : null]}
              accessibilityRole="button"
              accessibilityLabel={`Add ${p.name}`}
              testID={`supply-add-${p.name}`}>
              <AppText>{p.brand ? `${p.name} · ${p.brand}` : p.name}</AppText>
            </Pressable>
          ))}
          {q.length >= 2 && matches.length === 0 ? (
            <AppText variant="caption" tone="secondary">
              Nothing in the inventory matches. Add the item on Home first.
            </AppText>
          ) : null}
        </>
      ) : null}
      {missing.length > 0 ? (
        <Button
          label={`Put ${missing.length === 1 ? 'the missing item' : `${missing.length} missing items`} on the shopping list`}
          icon="cart"
          variant="secondary"
          onPress={() => {
            const added = addMissingToShopping(supplies);
            setNote(
              added > 0 ? `Added ${added} to the shopping list.` : 'Already on the shopping list.',
            );
          }}
          testID="supply-to-list"
        />
      ) : null}
      {note ? (
        <AppText variant="caption" tone="success">
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  item: {
    gap: space.sm,
    paddingVertical: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  itemText: { flex: 1, gap: 2 },
  match: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  pressed: { opacity: 0.75 },
});
