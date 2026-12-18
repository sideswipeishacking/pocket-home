/** One shopping list: planning (add, exact brand, budget vs estimate) and the trip itself. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  InlineMessage,
  ListRow,
  PixelIcon,
  Segmented,
  Sheet,
  Stepper,
  Tag,
  SliderField,
  TextField,
  ToggleRow,
} from '@/components';
import { AnimatedCheck } from '@/components/fx';
import type { ListItemState } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { queryProducts } from '@/features/inventory/repo';
import { useFeatures } from '@/features/modules/useFeatures';
import { normalise } from '@/features/receipts/match';
import {
  addListItems,
  deleteList,
  deleteListItem,
  estimate,
  finishTrip,
  itemName,
  queryList,
  queryListItems,
  RETAILERS,
  setItemState,
  suggestionsFor,
  updateList,
  updateListItem,
  type ListRow as Row,
} from '@/features/shopping/repo';
import { confirmAction } from '@/lib/confirm';
import { centsInput, formatCents, parseMoney } from '@/lib/money';
import { SpriteView } from '@/sprites';
import { colors, radius, space, touchTarget } from '@/theme';

type TripTab = 'planned' | 'cart' | 'subs';

export function ListDetail({ listId, embedded = false }: { listId: string; embedded?: boolean }) {
  const pricesOn = useFeatures().on['shop.prices'];
  const data = useDbQuery(
    () => {
      const list = queryList(listId);
      return list
        ? {
            list,
            rows: queryListItems(listId),
            suggestions: suggestionsFor(listId),
            products: queryProducts(),
          }
        : null;
    },
    [
      'shopping_lists',
      'shopping_list_items',
      'products',
      'stock_alerts',
      'receipts',
      'receipt_lines',
    ],
    [listId],
  );
  const [text, setText] = useState('');
  const [exact, setExact] = useState(false);
  const [tab, setTab] = useState<TripTab>('planned');
  const [editing, setEditing] = useState<Row | null>(null);
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState('');
  const [actual, setActual] = useState('');
  const [substitute, setSubstitute] = useState('');
  const [settings, setSettings] = useState(false);
  const [budgetText, setBudgetText] = useState('');
  const [retailer, setRetailer] = useState<string | null>(null);
  const [title, setTitle] = useState('');

  if (!data) {
    return (
      <EmptyState
        illustration="empty-list"
        title="List not found"
        body="It may have been removed on another device."
      />
    );
  }
  const { list, rows, suggestions, products } = data;
  const shopping = list.state === 'shopping';
  const planned = rows.filter((r) => r.item.state === 'planned');
  const cart = rows.filter((r) => r.item.state === 'picked' || r.item.state === 'purchased');
  const subs = rows.filter((r) => r.item.state === 'substituted');
  const skipped = rows.filter((r) => r.item.state === 'skipped');
  const plannedEstimate = estimate(
    rows
      .filter((r) => r.item.state !== 'skipped')
      .map((r) => ({ ...r, item: { ...r.item, actual_price_cents: null } })),
  );
  const cartEstimate = estimate([...cart, ...subs]);

  const q = normalise(text);
  const matches =
    q.length >= 2
      ? products.filter((p) => normalise(`${p.name} ${p.brand ?? ''}`).includes(q)).slice(0, 5)
      : [];

  const add = (productId: string | null) => {
    if (!productId && !text.trim()) return;
    addListItems(list.id, [{ productId, freeText: productId ? null : text, exactBrand: exact }]);
    setText('');
  };

  const openEdit = (row: Row) => {
    setEditing(row);
    setQty(row.item.quantity);
    setPrice(centsInput(row.item.est_price_cents));
    setActual(centsInput(row.item.actual_price_cents));
    setSubstitute(row.item.substitute_text ?? '');
  };

  const priceLine = (row: Row) => {
    const parts: string[] = [];
    parts.push(row.item.exact_brand ? 'Exact brand' : 'Any brand');
    if (row.item.quantity !== 1) parts.push(`× ${row.item.quantity}`);
    if (pricesOn && row.item.est_price_cents !== null)
      parts.push(`planned ${formatCents(row.item.est_price_cents)}`);
    if (pricesOn && row.item.actual_price_cents !== null)
      parts.push(`paid ${formatCents(row.item.actual_price_cents)}`);
    if (row.item.state === 'substituted' && row.item.substitute_text)
      parts.push(`→ ${row.item.substitute_text}`);
    return parts.join(' · ');
  };

  // Ticked means in the cart; the box shows the new state on the tap itself (AnimatedCheck).
  const toggle = (row: Row, inCart: boolean) => {
    const next: ListItemState = inCart ? 'picked' : 'planned';
    setItemState(row.item.id, next);
  };

  const itemRow = (row: Row) => {
    const checked = row.item.state !== 'planned';
    return (
      <View key={row.item.id} style={styles.itemRow}>
        <AnimatedCheck
          checked={checked}
          onChange={(next) => toggle(row, next)}
          accessibilityLabel={`${itemName(row)}${checked ? ', in cart' : ''}`}
          colour={colors.accent.cyan}
          glyph="cart"
          testID={`list-check-${itemName(row)}`}
        />
        {row.product ? (
          <SpriteView product={row.product} size={36} />
        ) : (
          <PixelIcon name="cart" size={24} color={colors.text.secondary} />
        )}
        <Pressable
          style={styles.flex}
          onPress={() => openEdit(row)}
          accessibilityRole="button"
          accessibilityHint="Edit amount, price or substitute">
          <AppText variant="bodyStrong" numberOfLines={2}>
            {itemName(row)}
          </AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={2}>
            {priceLine(row)}
          </AppText>
        </Pressable>
        {row.item.state === 'substituted' ? <Tag label="Substitute" tone="warning" /> : null}
        <IconButton
          icon="edit"
          accessibilityLabel={`Edit ${itemName(row)}`}
          onPress={() => openEdit(row)}
        />
      </View>
    );
  };

  const header = (
    <Card>
      <View style={styles.headRow}>
        <View style={styles.flex}>
          <AppText variant="heading">{list.title}</AppText>
          <AppText tone="secondary">
            {[
              list.retailer ?? 'Any shop',
              shopping ? 'Shopping now' : list.state === 'done' ? 'Finished' : 'Planning',
            ].join(' · ')}
          </AppText>
        </View>
        <IconButton
          icon="settings"
          accessibilityLabel="List settings"
          onPress={() => {
            setTitle(list.title);
            setRetailer(list.retailer);
            setBudgetText(centsInput(list.budget_cents));
            setSettings(true);
          }}
        />
      </View>
      {pricesOn ? (
        <>
          <View style={styles.money}>
            <View style={styles.moneyBox}>
              <AppText variant="caption" tone="secondary">
                Budget
              </AppText>
              <AppText variant="title">
                {list.budget_cents !== null ? formatCents(list.budget_cents) : '—'}
              </AppText>
            </View>
            <View style={styles.moneyBox}>
              <View style={styles.headRow}>
                <AppText variant="caption" tone="secondary">
                  {shopping ? 'In cart' : 'Planned'}
                </AppText>
                <Tag label="Estimate" tone="info" />
              </View>
              <AppText
                variant="title"
                tone={
                  list.budget_cents !== null &&
                  (shopping ? cartEstimate : plannedEstimate).cents > list.budget_cents
                    ? 'danger'
                    : 'primary'
                }>
                {formatCents((shopping ? cartEstimate : plannedEstimate).cents)}
              </AppText>
              {(shopping ? cartEstimate : plannedEstimate).unpriced > 0 ? (
                <AppText
                  variant="caption"
                  tone="secondary">{`${(shopping ? cartEstimate : plannedEstimate).unpriced} without a price`}</AppText>
              ) : null}
            </View>
          </View>
          <AppText variant="caption" tone="secondary">
            Prices are the ones you typed or last paid on your own receipts. Nothing is fetched from
            shops.
          </AppText>
        </>
      ) : null}
    </Card>
  );

  const adder =
    list.state !== 'done' ? (
      <Card>
        <View style={styles.search}>
          <PixelIcon name="plus" size={18} color={colors.text.secondary} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Add an item (e.g. milk)"
            placeholderTextColor={colors.text.secondary}
            onSubmitEditing={() => add(null)}
            returnKeyType="done"
            accessibilityLabel="Add an item"
            style={styles.input}
            testID="list-add-input"
          />
        </View>
        {matches.map((p) => (
          <ListRow
            key={p.id}
            title={p.name}
            subtitle={p.brand ?? 'Your product'}
            leading={<SpriteView product={p} size={32} />}
            onPress={() => {
              addListItems(list.id, [{ productId: p.id, exactBrand: exact }]);
              setText('');
            }}
            chevron={false}
          />
        ))}
        {text.trim() ? (
          <Button
            label={`Add “${text.trim()}”`}
            variant="secondary"
            icon="plus"
            onPress={() => add(null)}
            testID="list-add-free"
          />
        ) : null}
        <ToggleRow
          label="Exact brand"
          description="Only this brand. Off means any brand will do."
          value={exact}
          onChange={setExact}
        />
        {suggestions.length > 0 ? (
          <View style={styles.gapSm}>
            <AppText variant="bodyStrong">Low or out at home</AppText>
            <View style={styles.chips}>
              {suggestions.slice(0, 8).map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => addListItems(list.id, [{ productId: p.id }])}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${p.name}`}
                  style={styles.chip}>
                  <SpriteView product={p} size={24} />
                  <AppText>{p.name}</AppText>
                  <PixelIcon name="plus" size={14} color={colors.accent.mint} />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </Card>
    ) : null;

  const tripTabs = shopping ? (
    <Segmented
      label="Trip"
      options={[
        { value: 'planned', label: `Planned (${planned.length})` },
        { value: 'cart', label: `In cart (${cart.length})` },
        { value: 'subs', label: `Substitutions (${subs.length})` },
      ]}
      value={tab}
      onChange={setTab}
      scrollable
    />
  ) : null;

  const visible = shopping
    ? tab === 'planned'
      ? planned
      : tab === 'cart'
        ? cart
        : subs
    : rows.filter((r) => r.item.state !== 'skipped');

  return (
    <View style={styles.wrap} testID="list-detail">
      {header}
      {adder}
      {tripTabs}
      <Card>
        {visible.length === 0 ? (
          <AppText tone="secondary">
            {shopping ? 'Nothing here.' : 'Nothing on this list yet.'}
          </AppText>
        ) : (
          visible.map(itemRow)
        )}
        {skipped.length > 0 ? (
          <AppText
            variant="caption"
            tone="secondary">{`${skipped.length} skipped: ${skipped.map(itemName).join(', ')}`}</AppText>
        ) : null}
      </Card>
      {list.state === 'open' ? (
        <Button
          label="Start shopping trip"
          icon="cart"
          onPress={() => updateList(list.id, { state: 'shopping' })}
          disabled={rows.length === 0}
          testID="list-start-trip"
        />
      ) : null}
      {shopping ? (
        <>
          <InlineMessage
            tone="info"
            message="Ticking items doesn’t change stock. Stock is added once, when you confirm the receipt."
          />
          <Button
            label="Finish & scan receipt"
            icon="receipt"
            onPress={() => {
              const receiptId = finishTrip(list.id);
              router.push({ pathname: '/receipt/[id]', params: { id: receiptId } });
            }}
            testID="list-finish"
          />
          <Button
            label="Back to planning"
            variant="ghost"
            onPress={() => updateList(list.id, { state: 'open' })}
          />
        </>
      ) : null}
      {list.state === 'done' ? (
        <Button
          label="Reopen list"
          variant="secondary"
          onPress={() => updateList(list.id, { state: 'open' })}
        />
      ) : null}

      <Sheet
        visible={!!editing}
        title={editing ? itemName(editing) : ''}
        onClose={() => setEditing(null)}>
        {editing ? (
          <>
            <Stepper label="Amount" value={qty} min={0.25} step={1} onChange={setQty} />
            {pricesOn ? (
              <TextField
                label="Planned price each"
                optional
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                placeholder="0,00"
                error={price && parseMoney(price) === null ? 'Use a price like 1,89' : null}
              />
            ) : null}
            {pricesOn && (shopping || editing.item.state !== 'planned') ? (
              <TextField
                label="Actual price each"
                optional
                value={actual}
                onChangeText={setActual}
                keyboardType="decimal-pad"
                placeholder="0,00"
                error={actual && parseMoney(actual) === null ? 'Use a price like 1,79' : null}
              />
            ) : null}
            {shopping ? (
              <TextField
                label="Substitute bought instead"
                optional
                value={substitute}
                onChangeText={setSubstitute}
                placeholder="Other brand"
              />
            ) : null}
            <ToggleRow
              label="Exact brand"
              value={editing.item.exact_brand}
              onChange={(v) => updateListItem(editing.item.id, { exact_brand: v })}
            />
            <Button
              label="Save"
              icon="check"
              onPress={() => {
                updateListItem(editing.item.id, {
                  quantity: qty,
                  est_price_cents: parseMoney(price),
                  actual_price_cents: parseMoney(actual),
                  substitute_text: substitute.trim() || null,
                });
                if (shopping && substitute.trim()) setItemState(editing.item.id, 'substituted');
                setEditing(null);
              }}
            />
            {shopping ? (
              <Button
                label="Not available, skip"
                variant="secondary"
                onPress={() => {
                  setItemState(editing.item.id, 'skipped');
                  setEditing(null);
                }}
              />
            ) : null}
            <Button
              label="Remove from list"
              variant="ghost"
              icon="trash"
              onPress={() => {
                deleteListItem(editing.item.id);
                setEditing(null);
              }}
            />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={settings} title="List settings" onClose={() => setSettings(false)}>
        <TextField label="Name" value={title} onChangeText={setTitle} />
        <AppText variant="bodyStrong">Shop</AppText>
        <View style={styles.chips}>
          {[null, ...RETAILERS].map((r) => (
            <Pressable
              key={r ?? 'any'}
              onPress={() => setRetailer(r)}
              accessibilityRole="radio"
              accessibilityState={{ checked: retailer === r }}
              style={[styles.chip, retailer === r ? styles.chipOn : null]}>
              <AppText tone={retailer === r ? 'onAccent' : 'primary'}>{r ?? 'Any shop'}</AppText>
            </Pressable>
          ))}
        </View>
        <AppText variant="caption" tone="secondary">
          The shop name is only a label for grouping. Pocket Home does not connect to shops.
        </AppText>
        {pricesOn ? (
          <SliderField
            label="Budget for this trip (optional)"
            value={(parseMoney(budgetText) ?? 0) / 100}
            onChange={(euros) =>
              setBudgetText(euros > 0 ? centsInput(Math.round(euros * 100)) : '')
            }
            min={0}
            max={300}
            step={5}
            format={(euros) => (euros > 0 ? formatCents(Math.round(euros * 100)) : 'No budget')}
            ends={['None', formatCents(30000)]}
            colour={colors.accent.peach}
            testID="list-budget"
          />
        ) : null}
        <Button
          label="Save"
          icon="check"
          onPress={() => {
            updateList(list.id, {
              title: title.trim() || list.title,
              retailer,
              budget_cents: parseMoney(budgetText),
            });
            setSettings(false);
          }}
        />
        <Button
          label="Delete list"
          variant="ghost"
          icon="trash"
          onPress={async () => {
            const ok = await confirmAction({
              title: `Delete “${list.title}”?`,
              message: 'The list and its items are removed. Receipts stay.',
              confirmLabel: 'Delete',
              destructive: true,
            });
            if (ok) {
              setSettings(false);
              deleteList(list.id);
              if (!embedded) router.back();
            }
          }}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
  flex: { flex: 1 },
  gapSm: { gap: space.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  money: { flexDirection: 'row', gap: space.md },
  moneyBox: {
    flex: 1,
    padding: space.md,
    borderRadius: radius.chip,
    backgroundColor: colors.bg.sunken,
    gap: 2,
  },
  search: {
    minHeight: touchTarget + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.sunken,
  },
  input: { flex: 1, color: colors.text.primary, fontSize: 16, minHeight: touchTarget },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touchTarget + 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  chipOn: { backgroundColor: colors.accent.cyan, borderColor: colors.accent.cyan },
});
