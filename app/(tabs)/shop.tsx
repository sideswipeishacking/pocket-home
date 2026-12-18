import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  ListRow,
  Screen,
  SectionHeader,
  Sheet,
  SyncPill,
  Tag,
  SliderField,
  TextField,
} from '@/components';
import { TabHeader } from '@/components/TabHeader';
import { useDbQuery } from '@/db/useDbQuery';
import { createReceipt, queryReceipts } from '@/features/receipts/repo';
import {
  createList,
  estimate,
  queryListItems,
  queryLists,
  RETAILERS,
} from '@/features/shopping/repo';
import { ListDetail } from '@/features/shopping/ui/ListDetail';
import { useFeatures } from '@/features/modules/useFeatures';
import { centsInput, formatCents, parseMoney } from '@/lib/money';
import { useLayout } from '@/lib/useLayout';
import { colors, radius, space, touchTarget } from '@/theme';

export default function Shop() {
  const { isTabletLayout } = useLayout();
  const data = useDbQuery(
    () => ({
      lists: queryLists().map((l) => {
        const rows = queryListItems(l.id);
        return {
          list: l,
          count: rows.filter((r) => r.item.state !== 'skipped').length,
          est: estimate(rows),
        };
      }),
      pending: queryReceipts().filter((r) => r.parse_state !== 'confirmed'),
    }),
    ['shopping_lists', 'shopping_list_items', 'receipts'],
    [],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [retailer, setRetailer] = useState<string | null>(null);
  const [budget, setBudget] = useState('');
  const pricesOn = useFeatures().on['shop.prices'];

  const active = data.lists.filter((l) => l.list.state !== 'done');
  const done = data.lists.filter((l) => l.list.state === 'done').slice(0, 10);
  const current = selected ?? active[0]?.list.id ?? null;
  const open = (id: string) =>
    isTabletLayout ? setSelected(id) : router.push({ pathname: '/list/[id]', params: { id: id } });

  const groups = new Map<string, typeof active>();
  for (const l of active)
    groups.set(l.list.retailer ?? 'Any shop', [
      ...(groups.get(l.list.retailer ?? 'Any shop') ?? []),
      l,
    ]);

  const lists = (
    <View style={styles.gap}>
      {data.pending.length > 0 ? (
        <Card>
          <SectionHeader
            title="Receipts to review"
            icon="receipt"
            iconColour={colors.accent.lilac}
            detail={String(data.pending.length)}
          />
          {data.pending.map((r) => (
            <ListRow
              key={r.id}
              title={`${r.retailer ?? 'Receipt'} · ${new Date(r.purchased_at ?? r.created_at).toLocaleDateString()}`}
              subtitle={
                r.parse_state === 'pending' ? 'Add a photo or the lines' : 'Check and confirm'
              }
              onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: r.id } })}
            />
          ))}
        </Card>
      ) : null}
      {active.length === 0 ? (
        <EmptyState
          illustration="empty-list"
          title={data.lists.length > active.length ? 'No open lists' : 'No shopping lists'}
          body="Make a list, add what you need, then tick items off in the shop."
          action={{ label: 'New list', onPress: () => setCreating(true) }}
        />
      ) : (
        [...groups.entries()].map(([shop, items]) => (
          <Card key={shop}>
            <SectionHeader title={shop} icon="shop" iconColour={colors.accent.cyan} />
            {items.map(({ list, count, est }) => (
              <ListRow
                key={list.id}
                title={list.title}
                subtitle={`${count} ${count === 1 ? 'item' : 'items'}${pricesOn ? ` · est. ${formatCents(est.cents)}${list.budget_cents !== null ? ` of ${formatCents(list.budget_cents)}` : ''}` : ''}`}
                trailing={
                  list.state === 'shopping' ? <Tag label="Shopping" tone="success" /> : null
                }
                onPress={() => open(list.id)}
                testID={`shop-list-${list.title}`}
              />
            ))}
          </Card>
        ))
      )}
      <Button
        label="Scan a receipt"
        icon="receipt"
        variant="secondary"
        onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: createReceipt() } })}
        testID="shop-new-receipt"
      />
      {done.length > 0 ? (
        <Card>
          <SectionHeader title="Finished" icon="check" />
          {done.map(({ list }) => (
            <ListRow
              key={list.id}
              title={list.title}
              subtitle={list.finished_at ? new Date(list.finished_at).toLocaleDateString() : null}
              onPress={() => open(list.id)}
              dim
            />
          ))}
        </Card>
      ) : null}
    </View>
  );

  return (
    <Screen testID="shop-screen">
      <View style={styles.head}>
        <View style={styles.flex}>
          <TabHeader title="Shop" subtitle="Lists, trips and receipts" />
        </View>
        <IconButton
          icon="plus"
          accessibilityLabel="New shopping list"
          onPress={() => setCreating(true)}
          testID="shop-new-list"
        />
      </View>
      <SyncPill />
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.master}>{lists}</View>
          <View style={styles.flex}>
            {current ? (
              <ListDetail listId={current} embedded />
            ) : (
              <AppText tone="secondary">Choose or make a list.</AppText>
            )}
          </View>
        </View>
      ) : (
        lists
      )}
      <Sheet visible={creating} title="New shopping list" onClose={() => setCreating(false)}>
        <TextField
          label="Name"
          value={title}
          onChangeText={setTitle}
          placeholder="Weekend shop"
          testID="new-list-title"
        />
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
        {pricesOn ? (
          <SliderField
            label="Budget (optional)"
            value={(parseMoney(budget) ?? 0) / 100}
            onChange={(euros) => setBudget(euros > 0 ? centsInput(Math.round(euros * 100)) : '')}
            min={0}
            max={300}
            step={5}
            format={(euros) => (euros > 0 ? formatCents(Math.round(euros * 100)) : 'No budget')}
            ends={['None', formatCents(30000)]}
            colour={colors.accent.peach}
            testID="new-list-budget"
          />
        ) : null}
        <Button
          label="Create list"
          icon="plus"
          onPress={() => {
            const id = createList(title || 'Shopping', retailer, parseMoney(budget));
            setCreating(false);
            setTitle('');
            setBudget('');
            open(id);
          }}
          testID="new-list-create"
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  flex: { flex: 1 },
  gap: { gap: space.lg },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  master: { width: 340 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border.control,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.accent.cyan, borderColor: colors.accent.cyan },
});
