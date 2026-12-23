import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  EmptyState,
  ListRow,
  PixelIcon,
  Screen,
  SectionHeader,
  StateBadge,
  SyncPill,
} from '@/components';
import { TabHeader } from '@/components/TabHeader';
import { useDbQuery } from '@/db/useDbQuery';
import { HomeCarCard } from '@/features/car/ui/HomeCarCard';
import {
  breadcrumb,
  productTotals,
  queryItems,
  queryLocations,
  summariseRooms,
} from '@/features/inventory/repo';
import { quantityText } from '@/features/inventory/stock-state';
import { HouseView } from '@/features/inventory/ui/HouseView';
import { RoomCard } from '@/features/inventory/ui/RoomCard';
import { useFeatures } from '@/features/modules/useFeatures';
import { useLayout } from '@/lib/useLayout';
import { SpriteView } from '@/sprites';
import { colors, radius, space, touchTarget } from '@/theme';

const TABLES = ['stock_items', 'products', 'locations'] as const;

export default function Home() {
  const { width, isTabletLayout, layout } = useLayout();
  const { on } = useFeatures();
  const house = on['home.house'];
  const data = useDbQuery(
    () => {
      const items = queryItems();
      return { rooms: summariseRooms(queryLocations(), items), totals: productTotals(items) };
    },
    TABLES,
    [],
  );
  const short = data.totals.filter((t) => t.state === 'low' || t.state === 'out');
  const review = data.totals.filter((t) => t.product.needs_review);

  const railWidth = isTabletLayout ? 96 : 0;
  const content = width - railWidth - space.xl * 2;
  const houseWidth = Math.min(560, Math.floor(content * 0.55));
  // Without the house picture the cards get the whole width.
  const cardColumns = layout === 'wide' || !house ? 2 : isTabletLayout ? 1 : 2;

  const search = (
    <Pressable
      onPress={() => router.push('/search')}
      accessibilityRole="search"
      accessibilityLabel="Find an item"
      style={styles.search}
      testID="home-search">
      <PixelIcon name="search" size={20} color={colors.text.secondary} />
      <AppText tone="secondary">Find an item…</AppText>
    </Pressable>
  );

  const roomCards = (
    <View style={styles.cards}>
      {data.rooms.map((r, i) => (
        <View key={r.room.id} style={{ width: cardColumns === 1 ? '100%' : '48.5%' }}>
          <RoomCard
            summary={r}
            index={i}
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: r.room.id } })}
          />
        </View>
      ))}
    </View>
  );

  const lowList =
    on['home.running_low'] && short.length > 0 ? (
      <View style={styles.section}>
        <SectionHeader title="Running low" icon="warning" detail={`${short.length}`} />
        {short.slice(0, isTabletLayout ? 12 : 5).map((t) => (
          <ListRow
            key={t.product.id}
            title={t.product.name}
            subtitle={`${quantityText(t.unopened, t.open)} · ${breadcrumb(t.rows[0]?.location ?? null).join(' › ')}`}
            leading={<SpriteView product={t.product} size={40} />}
            trailing={<StateBadge state={t.state} compact />}
            onPress={() =>
              router.push({ pathname: '/item/[id]', params: { id: t.rows[0]!.item.id } })
            }
          />
        ))}
      </View>
    ) : null;

  const carCard = on.car ? <HomeCarCard /> : null;

  const reviewList =
    on['home.review'] && review.length > 0 ? (
      <View style={styles.section}>
        <SectionHeader
          title="Review later"
          icon="info"
          iconColour={colors.accent.lilac}
          detail={`${review.length}`}
        />
        {review.slice(0, 5).map((t) => (
          <ListRow
            key={t.product.id}
            title={t.product.name}
            subtitle="Unidentified: add a name, brand or barcode"
            leading={<SpriteView product={t.product} size={40} />}
            onPress={() =>
              router.push({ pathname: '/item/[id]', params: { id: t.rows[0]!.item.id } })
            }
          />
        ))}
      </View>
    ) : null;

  return (
    <Screen testID="home-screen">
      <TabHeader
        title="Home"
        subtitle={`${data.totals.length} products in ${data.rooms.length} places`}
      />
      <SyncPill />
      {search}
      {data.rooms.length === 0 ? (
        <EmptyState
          illustration="empty-inventory"
          title="No rooms yet"
          body="Add the places where you keep things. They sync from your account when you are online."
          action={{ label: 'Manage places', onPress: () => router.push('/settings/locations') }}
        />
      ) : !house ? (
        <>
          {roomCards}
          {carCard}
          <Button
            label="Add item"
            icon="plus"
            onPress={() => router.push('/item/new')}
            testID="home-add-item"
          />
          {lowList}
          {reviewList}
        </>
      ) : isTabletLayout ? (
        <View style={styles.columns}>
          <View style={{ width: houseWidth }}>
            <HouseView
              rooms={data.rooms}
              width={houseWidth}
              onOpen={(id) => router.push({ pathname: '/room/[id]', params: { id: id } })}
            />
          </View>
          <View style={styles.side}>
            <Button
              label="Add item"
              icon="plus"
              onPress={() => router.push('/item/new')}
              testID="home-add-item"
            />
            {lowList}
            {carCard}
            {reviewList}
            {roomCards}
          </View>
        </View>
      ) : (
        <>
          {/* Phones: the dollhouse runs edge to edge, out of the screen's side padding. */}
          <View style={styles.bleed}>
            <HouseView
              rooms={data.rooms}
              width={width}
              bleed
              onOpen={(id) => router.push({ pathname: '/room/[id]', params: { id: id } })}
            />
          </View>
          {roomCards}
          {carCard}
          <Button
            label="Add item"
            icon="plus"
            onPress={() => router.push('/item/new')}
            testID="home-add-item"
          />
          {lowList}
          {reviewList}
        </>
      )}
      {data.totals.length === 0 && data.rooms.length > 0 ? (
        <EmptyState
          illustration="empty-inventory"
          title="Nothing recorded yet"
          body="Scan a barcode or type a name to add what you have. Counts start when you enter them."
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'space-between' },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  side: { flex: 1, gap: space.lg },
  bleed: { marginHorizontal: -space.xl },
  section: { gap: space.xs },
});
