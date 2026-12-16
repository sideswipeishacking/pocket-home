import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ListRow, Screen, Segmented, StateBadge } from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { queryItems, queryLocations, type ItemRow } from '@/features/inventory/repo';
import { quantityText } from '@/features/inventory/stock-state';
import { Shelf } from '@/features/inventory/ui/Shelf';
import { useLayout } from '@/lib/useLayout';
import { RoomTile, SpriteView } from '@/sprites';
import { space } from '@/theme';

type View_ = 'map' | 'list';

export default function RoomScreen() {
  const { id, highlight } = useLocalSearchParams<{ id: string; highlight?: string }>();
  const { width, isTabletLayout } = useLayout();
  const data = useDbQuery(
    () => {
      const all = queryLocations();
      const room = all.find((l) => l.id === id) ?? null;
      if (!room) return null;
      const inRoom = all.filter((l) => l.room === room.room);
      const items = queryItems().filter((r) => r.location?.room === room.room);
      return { room, inRoom, items };
    },
    ['stock_items', 'products', 'locations'],
    [id],
  );
  const highlighted = data?.items.find((r) => r.item.id === highlight);
  const [area, setArea] = useState<string>(highlighted?.location?.cabinet ?? 'all');
  const [mode, setMode] = useState<View_>('map');

  if (!data) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <EmptyState
          illustration="no-results"
          title="Room not found"
          body="It may have been removed on another device."
        />
      </Screen>
    );
  }
  const cabinets = [...new Set(data.inRoom.map((l) => l.cabinet).filter((c): c is string => !!c))];
  const visible = data.items.filter(
    (r) =>
      area === 'all' || (area === 'loose' ? !r.location?.cabinet : r.location?.cabinet === area),
  );

  // Group by shelf ("Pantry › Shelf 2"), then by cabinet, then the room itself.
  const groups = new Map<string, ItemRow[]>();
  for (const row of visible) {
    const key =
      [row.location?.cabinet, row.location?.shelf].filter(Boolean).join(' › ') ||
      `${data.room.room} (no cupboard)`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const shelfWidth =
    Math.min(isTabletLayout ? 720 : width, width - (isTabletLayout ? 96 : 0)) - space.xl * 2;
  const options = [
    { value: 'all', label: 'All' },
    ...cabinets.map((c) => ({ value: c, label: c })),
    ...(data.items.some((r) => !r.location?.cabinet) ? [{ value: 'loose', label: 'Loose' }] : []),
  ];
  const addTarget =
    area !== 'all' && area !== 'loose'
      ? (data.inRoom.find((l) => l.cabinet === area && !l.shelf)?.id ?? data.room.id)
      : data.room.id;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="room-screen">
      <Stack.Screen options={{ title: data.room.room }} />
      <View style={styles.head}>
        <RoomTile kind={data.room.kind} size={64} />
        <View style={styles.flex}>
          <Segmented
            label="Cupboards"
            options={options}
            value={area}
            onChange={setArea}
            scrollable
          />
        </View>
      </View>
      <Segmented
        label="Display"
        options={[
          { value: 'map', label: 'Shelves' },
          { value: 'list', label: 'List' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {visible.length === 0 ? (
        <EmptyState
          illustration="empty-inventory"
          title="Nothing here yet"
          body="Add what you keep here. Counts are only what you enter."
        />
      ) : mode === 'map' ? (
        <View style={styles.shelves}>
          {[...groups.entries()].map(([title, rows]) => (
            <Shelf
              key={title}
              title={title}
              items={rows}
              width={shelfWidth}
              onOpen={(itemId) => router.push({ pathname: '/item/[id]', params: { id: itemId } })}
              highlightId={highlight}
            />
          ))}
        </View>
      ) : (
        <View>
          {visible.map((row) => (
            <ListRow
              key={row.item.id}
              title={row.product.name}
              subtitle={[
                row.product.brand,
                quantityText(row.item.unopened, row.item.open_fraction),
                [row.location?.cabinet, row.location?.shelf].filter(Boolean).join(' › '),
              ]
                .filter(Boolean)
                .join(' · ')}
              leading={<SpriteView product={row.product} size={40} />}
              trailing={<StateBadge state={row.item.state} compact />}
              onPress={() => router.push({ pathname: '/item/[id]', params: { id: row.item.id } })}
            />
          ))}
        </View>
      )}
      <Button
        label="Add item here"
        icon="plus"
        onPress={() => router.push(`/item/new?locationId=${addTarget}`)}
        testID="room-add-item"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  shelves: { gap: space.lg },
});
