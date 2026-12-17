import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  EmptyState,
  ListRow,
  PixelIcon,
  Screen,
  Segmented,
  StateBadge,
} from '@/components';
import type { Location } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { queryItems, queryLocations, type ItemRow } from '@/features/inventory/repo';
import { quantityText } from '@/features/inventory/stock-state';
import { Shelf } from '@/features/inventory/ui/Shelf';
import { artFor, useArtMap } from '@/features/pixelart/repo';
import { ArtView } from '@/features/pixelart/ui/ArtView';
import { useLayout } from '@/lib/useLayout';
import { SpriteView } from '@/sprites';
import { colors, radius, space } from '@/theme';

const CUPBOARD_ART = 116;

function openArt(locationId: string) {
  router.push({ pathname: '/art/[locationId]', params: { locationId } });
}

/** "Edit art" on top of a picture. */
function EditArtChip({ label, testID }: { label: string; testID: string }) {
  return (
    <View style={styles.chip} pointerEvents="none" testID={testID}>
      <PixelIcon name="edit" size={14} color={colors.text.onAccent} />
      <AppText variant="caption" tone="onAccent" style={styles.chipText}>
        {label}
      </AppText>
    </View>
  );
}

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
  const artMap = useArtMap();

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
  // Cupboards with their own place row (cabinet set, no shelf) can have their own art.
  const cupboards = cabinets
    .map((name) => data.inRoom.find((l) => l.cabinet === name && !l.shelf))
    .filter((l): l is Location => !!l);
  const contentWidth = Math.min(isTabletLayout ? 720 : width, width - (isTabletLayout ? 96 : 0));
  const heroWidth = Math.min(contentWidth - space.xl * 2, isTabletLayout ? 560 : 520) - 8;
  const addTarget =
    area !== 'all' && area !== 'loose'
      ? (data.inRoom.find((l) => l.cabinet === area && !l.shelf)?.id ?? data.room.id)
      : data.room.id;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="room-screen">
      <Stack.Screen options={{ title: data.room.room }} />
      <Pressable
        onPress={() => openArt(data.room.id)}
        accessibilityRole="button"
        accessibilityLabel={`Edit the art for ${data.room.room}`}
        testID="room-edit-art"
        style={({ pressed }) => [styles.hero, pressed ? styles.pressed : null]}>
        <ArtView art={artFor(data.room, artMap)} width={heroWidth} />
        <EditArtChip label="Edit art" testID="room-edit-art-chip" />
      </Pressable>
      {cupboards.length > 0 ? (
        <View style={styles.cupboards}>
          <AppText variant="heading">Cupboards</AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cupboardRow}>
            {cupboards.map((c) => {
              const selected = area === c.cabinet;
              return (
                <View key={c.id} style={[styles.cupboard, selected ? styles.cupboardOn : null]}>
                  <Pressable
                    onPress={() => setArea(selected ? 'all' : (c.cabinet ?? 'all'))}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Show what is in ${c.cabinet}`}
                    testID={`room-cupboard-${c.cabinet}`}
                    style={({ pressed }) => [styles.cupboardMain, pressed ? styles.pressed : null]}>
                    <View style={styles.cupboardArt}>
                      <ArtView art={artFor(c, artMap)} width={CUPBOARD_ART} />
                    </View>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {c.cabinet}
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => openArt(c.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit the art for ${c.cabinet}`}
                    testID={`room-cupboard-art-${c.cabinet}`}
                    hitSlop={4}
                    style={({ pressed }) => [styles.cupboardEdit, pressed ? styles.pressed : null]}>
                    <PixelIcon name="edit" size={14} color={colors.accent.cyan} />
                    <AppText variant="caption" tone="info" style={styles.chipText}>
                      Edit art
                    </AppText>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      <Segmented label="Cupboards" options={options} value={area} onChange={setArea} scrollable />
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
  shelves: { gap: space.lg },
  hero: {
    alignSelf: 'center',
    padding: 2,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.sunken,
    overflow: 'hidden',
  },
  pressed: { transform: [{ scale: 0.98 }] },
  chip: {
    position: 'absolute',
    right: space.sm,
    bottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.outline,
    backgroundColor: colors.accent.mint,
  },
  chipText: { fontWeight: '700' },
  cupboards: { gap: space.sm },
  cupboardRow: { gap: space.sm, paddingRight: space.xl },
  cupboard: {
    width: CUPBOARD_ART + space.md * 2,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.raised,
    overflow: 'hidden',
  },
  cupboardOn: { borderColor: colors.accent.cyan },
  cupboardMain: { padding: space.md, paddingBottom: space.xs, gap: space.sm },
  cupboardArt: { borderRadius: 6, overflow: 'hidden', alignSelf: 'flex-start' },
  cupboardEdit: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
  },
});
