/**
 * "Bought more": the scanner's add side. One tap on +1/+2/+3/+6 adds that many packs where the
 * product usually lives; other counts are dragged on a slider. The place can be changed first.
 * QuickAddNew does the same for a barcode Open Food Facts knows but this home doesn't yet.
 */
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, PixelIcon, SliderField, TextField } from '@/components';
import { fx } from '@/components/fx';
import type { Location, Product } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import type { ProductInfo } from '@/features/food/off';
import { extraFromOff, productValues } from '@/features/food/product-info';
import { ProductThumb } from '@/features/food/ui/ProductThumb';
import { isCategoryKey } from '@/features/inventory/categories';
import {
  breadcrumb,
  createItem,
  deleteProduct,
  queryLocations,
  restockProduct,
  suggestLocation,
  usualItem,
  type RestockResult,
} from '@/features/inventory/repo';
import { quantityText } from '@/features/inventory/stock-state';
import { colors, radius, space, touchTarget } from '@/theme';

import { LocationPicker } from './LocationPicker';

const QUICK = [1, 2, 3, 6] as const;
const packWord = (n: number) => (n === 1 ? 'pack' : 'packs');

/** The +1/+2/+3/+6 buttons: one tap adds. */
function QuickCounts({ onAdd }: { onAdd: (n: number, at: { x: number; y: number }) => void }) {
  return (
    <View style={styles.grid} accessibilityRole="list">
      {QUICK.map((n) => (
        <Pressable
          key={n}
          onPress={(e) => onAdd(n, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
          accessibilityRole="button"
          accessibilityLabel={`Add ${n} ${packWord(n)}`}
          style={({ pressed }) => [styles.quick, pressed ? styles.quickPressed : null]}
          testID={`add-${n}`}>
          <AppText variant="title" tone="onAccent" center>
            {`+${n}`}
          </AppText>
          <AppText variant="caption" tone="onAccent" center>
            {packWord(n)}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

/** "Goes to: Kitchen › Fridge" with a picker behind it. */
function PlaceRow({
  place,
  onChange,
}: {
  place: Location | null;
  onChange: (place: Location) => void;
}) {
  const [picking, setPicking] = useState(false);
  const text = breadcrumb(place).join(' › ');
  return (
    <>
      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel={`Goes to ${text}`}
        accessibilityHint="Choose another place"
        style={styles.place}
        testID="add-place">
        <PixelIcon name="map" size={16} color={colors.accent.peach} />
        <AppText variant="bodyStrong" style={styles.flex} numberOfLines={1}>
          {`Goes to: ${text}`}
        </AppText>
        <AppText variant="caption" tone="secondary">
          Change
        </AppText>
      </Pressable>
      <LocationPicker
        visible={picking}
        title="Where does it go?"
        selectedId={place?.id ?? null}
        onSelect={(l) => {
          onChange(l);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </>
  );
}

type Props = {
  product: Product;
  onAdded: (result: RestockResult, summary: string) => void;
  testID?: string;
};

export function AddPanel({ product, onAdded, testID }: Props) {
  const data = useDbQuery(
    () => ({ item: usualItem(product.id), locations: queryLocations() }),
    ['stock_items', 'locations'],
    [product.id],
  );
  const usual = data.item;
  const fallback = useMemo(
    () => (usual ? null : suggestLocation(product.category)),
    [usual, product.category],
  );
  const [chosen, setChosen] = useState<Location | null | undefined>(undefined);
  const [count, setCount] = useState(1);

  const place: Location | null =
    chosen !== undefined
      ? chosen
      : usual
        ? (data.locations.find((l) => l.id === usual.location_id) ?? null)
        : fallback;
  const placeText = breadcrumb(place).join(' › ');

  const add = (n: number, at?: { x: number; y: number }) => {
    const result = restockProduct(product.id, n, place?.id ?? null);
    if (!result) return;
    fx.success(at?.x, at?.y, colors.accent.peach);
    onAdded(result, `${product.name}: +${n} ${packWord(n)} in ${placeText}`);
    setCount(1);
  };

  const stock = usual
    ? usual.state === 'unknown'
      ? 'Not counted yet'
      : quantityText(usual.unopened, usual.open_fraction)
    : 'Not in stock yet';

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.head}>
        <ProductThumb product={product} size={56} />
        <View style={styles.flex}>
          <AppText variant="heading" numberOfLines={2}>
            {product.name}
          </AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={2}>
            {[product.brand, stock].filter(Boolean).join(' · ')}
          </AppText>
        </View>
      </View>

      <PlaceRow place={place} onChange={setChosen} />
      <QuickCounts onAdd={add} />

      <SliderField
        label="Other count"
        value={count}
        onChange={setCount}
        min={1}
        max={24}
        step={1}
        format={(n) => `${n} ${packWord(n)}`}
        colour={colors.accent.peach}
        testID="add-count"
      />
      <Button
        label={`Add ${count} ${packWord(count)}`}
        icon="plus"
        onPress={() => add(count)}
        testID="add-custom"
      />
    </View>
  );
}

type NewProps = {
  code: string;
  info: ProductInfo;
  onAdded: (result: { undo: () => void }, summary: string) => void;
  /** Open the full form (photos, nutrition) instead. */
  onMoreDetails: () => void;
};

/** A barcode Open Food Facts knows: name it (prefilled), pick how many, done. */
export function QuickAddNew({ code, info, onAdded, onMoreDetails }: NewProps) {
  const category = isCategoryKey(info.category) ? info.category : 'food';
  const [name, setName] = useState(info.shortName);
  const [place, setPlace] = useState<Location | null>(() => suggestLocation(category));
  const [count, setCount] = useState(1);

  const add = (n: number, at?: { x: number; y: number }) => {
    const title = name.trim() || info.shortName;
    const { productId } = createItem({
      name: title,
      brand: info.brand,
      category,
      packSize: info.packSize,
      barcode: code,
      locationId: place?.id ?? null,
      unopened: n,
      openFraction: 0,
      min: null,
      important: false,
      needsReview: false,
      details: {
        ...productValues(extraFromOff(info), info.packSize),
        front_image_path: info.imageUrl,
        back_image_path: null,
      },
    });
    fx.success(at?.x, at?.y, colors.accent.peach);
    onAdded(
      { undo: () => deleteProduct(productId) },
      `${title}: +${n} ${packWord(n)} in ${breadcrumb(place).join(' › ')}`,
    );
  };

  return (
    <View style={styles.wrap} testID="quick-add-new">
      <View style={styles.head}>
        {info.imageUrl ? (
          <Image source={{ uri: info.imageUrl }} style={styles.offImage} contentFit="contain" />
        ) : null}
        <View style={styles.flex}>
          <AppText variant="heading" numberOfLines={2}>
            New: {info.fullName}
          </AppText>
          <AppText variant="caption" tone="secondary">
            From Open Food Facts, with its nutrition. Saved once, recognised from then on.
          </AppText>
        </View>
      </View>
      <TextField label="Short name" value={name} onChangeText={setName} testID="quick-add-name" />
      <PlaceRow place={place} onChange={setPlace} />
      <QuickCounts onAdd={add} />
      <SliderField
        label="Other count"
        value={count}
        onChange={setCount}
        min={1}
        max={24}
        step={1}
        format={(n) => `${n} ${packWord(n)}`}
        colour={colors.accent.peach}
        testID="quick-add-count"
      />
      <Button
        label={`Add ${count} ${packWord(count)}`}
        icon="plus"
        onPress={() => add(count)}
        testID="quick-add-save"
      />
      <Button label="Check all details first" variant="ghost" onPress={onMoreDetails} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  head: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  flex: { flex: 1 },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.sunken,
  },
  grid: { flexDirection: 'row', gap: space.sm },
  quick: {
    flex: 1,
    minHeight: touchTarget + 20,
    paddingVertical: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.accent.peach,
    borderBottomWidth: 4,
    borderBottomColor: '#C9783F',
    justifyContent: 'center',
  },
  quickPressed: { borderBottomWidth: 1, marginTop: 3, backgroundColor: '#FFC79E' },
  offImage: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.text.primary },
});
