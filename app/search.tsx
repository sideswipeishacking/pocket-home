import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import {
  AppText,
  Card,
  EmptyState,
  IconButton,
  ListRow,
  PixelIcon,
  Screen,
  SectionHeader,
  StateBadge,
} from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { breadcrumb, productTotals, queryItems } from '@/features/inventory/repo';
import { quantityText } from '@/features/inventory/stock-state';
import { Reveal } from '@/features/inventory/ui/Reveal';
import { normalise } from '@/features/receipts/match';
import { useReduceMotion } from '@/lib/motion';
import { useLayout } from '@/lib/useLayout';
import { SpriteView } from '@/sprites';
import { colors, radius, space, touchTarget } from '@/theme';

export default function Search() {
  const params = useLocalSearchParams<{ product?: string; q?: string }>();
  const { width, isTabletLayout } = useLayout();
  const reduceMotion = useReduceMotion();
  const items = useDbQuery(queryItems, ['stock_items', 'products', 'locations'], []);
  const [query, setQuery] = useState(params.q ?? '');
  const [productId, setProductId] = useState<string | null>(params.product ?? null);
  const [placeIndex, setPlaceIndex] = useState(0);

  const results = useMemo(() => {
    const q = normalise(query);
    const totals = productTotals(items);
    if (!q) return [];
    return totals
      .filter((t) => {
        const hay = normalise(`${t.product.name} ${t.product.brand ?? ''}`);
        return hay.includes(q) || (t.product.barcode ?? '') === query.trim();
      })
      .slice(0, 30);
  }, [items, query]);

  const selected = productId
    ? (productTotals(items).find((t) => t.product.id === productId) ?? null)
    : null;
  const target = selected?.rows[Math.min(placeIndex, selected.rows.length - 1)] ?? null;
  const shelfItems = target
    ? items.filter((r) => r.item.location_id === target.item.location_id)
    : [];
  const revealWidth =
    Math.min(isTabletLayout ? 640 : width, width - (isTabletLayout ? 400 : 0)) - space.xl * 2;

  const searchBox = (
    <View style={styles.search}>
      <PixelIcon name="search" size={20} color={colors.text.secondary} />
      <TextInput
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          setProductId(null);
        }}
        placeholder="Rice, detergent, batteries…"
        placeholderTextColor={colors.text.secondary}
        autoFocus={!params.product}
        returnKeyType="search"
        accessibilityLabel="Search your items"
        style={styles.input}
        testID="search-input"
      />
      {query ? (
        <IconButton icon="close" accessibilityLabel="Clear search" onPress={() => setQuery('')} />
      ) : null}
    </View>
  );

  const list = (
    <View>
      {query && results.length === 0 ? (
        <EmptyState
          illustration="no-results"
          title="Nothing found"
          body="Only what you have recorded can be found. Try another word, or add it."
          action={{ label: 'Add item', onPress: () => router.push('/item/new') }}
        />
      ) : null}
      {results.map((t) => (
        <ListRow
          key={t.product.id}
          title={t.product.name}
          subtitle={`${t.rows.length === 1 ? breadcrumb(t.rows[0]!.location).join(' › ') : `${t.rows.length} places`} · ${quantityText(t.unopened, t.open)}`}
          leading={<SpriteView product={t.product} size={40} />}
          trailing={<StateBadge state={t.state} compact />}
          onPress={() => {
            setProductId(t.product.id);
            setPlaceIndex(0);
          }}
          accessibilityHint="Shows where it is kept"
        />
      ))}
    </View>
  );

  const found =
    selected && target ? (
      <Card>
        <SectionHeader
          title={selected.product.name}
          detail={`Found in ${selected.rows.length} ${selected.rows.length === 1 ? 'place' : 'places'}`}
        />
        <AppText
          variant="heading"
          accessibilityLabel={`Kept at ${breadcrumb(target.location).join(', ')}`}
          testID="search-breadcrumb">
          {breadcrumb(target.location).join(' › ')}
        </AppText>
        <Reveal
          target={target}
          shelfItems={shelfItems}
          reduceMotion={reduceMotion}
          width={revealWidth}
        />
        {selected.rows.map((r, i) => (
          <ListRow
            key={r.item.id}
            title={breadcrumb(r.location).join(' › ')}
            subtitle={quantityText(r.item.unopened, r.item.open_fraction)}
            trailing={i === placeIndex ? <AppText tone="success">Shown</AppText> : null}
            onPress={() =>
              i === placeIndex
                ? router.push({ pathname: '/item/[id]', params: { id: r.item.id } })
                : setPlaceIndex(i)
            }
            accessibilityHint={i === placeIndex ? 'Opens the item' : 'Shows this place'}
          />
        ))}
      </Card>
    ) : null;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="search-screen">
      {searchBox}
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.listCol}>{list}</View>
          <View style={styles.flex}>
            {found ?? <AppText tone="secondary">Pick a result to see where it is.</AppText>}
          </View>
        </View>
      ) : (
        <>
          {found}
          {list}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    minHeight: touchTarget + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.accent.cyan,
    backgroundColor: colors.bg.sunken,
  },
  input: { flex: 1, color: colors.text.primary, fontSize: 16, minHeight: touchTarget },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  listCol: { width: 360 },
  flex: { flex: 1 },
});
