/**
 * Quick checkout: scan a barcode (or pick from a list) and tap how much was used. The camera keeps
 * running, so a whole meal is scan, tap, scan, tap. Everything used goes into the active meal.
 */
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  ListRow,
  PixelIcon,
  Screen,
  Sheet,
  StateBadge,
  TextField,
} from '@/components';
import { fx } from '@/components/fx';
import { useDbQuery } from '@/db/useDbQuery';
import type { Product } from '@/db/schema';
import { lookupBarcode, validGtin, type ProductInfo } from '@/features/food/off';
import {
  finishMeal,
  hydrateActiveMeal,
  mealTypeFor,
  MEAL_TYPES,
  pickStockItem,
  startMeal,
  usableProducts,
  useActiveMeal,
  type ConsumeResult,
  xpForNewEntry,
} from '@/features/food/repo';
import { ProductThumb } from '@/features/food/ui/ProductThumb';
import { UsePanel } from '@/features/food/ui/UsePanel';
import { findByBarcode } from '@/features/inventory/repo';
import { useLayout } from '@/lib/useLayout';
import { stackHeader } from '@/lib/stackHeader';
import { colors, radius, space, touchTarget } from '@/theme';

type Found =
  | { kind: 'none' }
  | { kind: 'product'; productId: string }
  | { kind: 'looking'; code: string }
  | { kind: 'unknown'; code: string; info: ProductInfo | null; message: string | null };

const BARCODES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'itf14'] as const;

export default function Checkout() {
  const params = useLocalSearchParams<{ mealType?: string; productId?: string }>();
  const { isTabletLayout } = useLayout();
  const [permission, requestPermission] = useCameraPermissions();
  const [found, setFound] = useState<Found>(
    params.productId ? { kind: 'product', productId: params.productId } : { kind: 'none' },
  );
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);
  const [last, setLast] = useState<{ summary: string; result: ConsumeResult } | null>(null);
  const [count, setCount] = useState(0);
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  const meal = useActiveMeal((s) => s.meal);

  useEffect(() => {
    hydrateActiveMeal();
    const type = MEAL_TYPES.find((m) => m.type === params.mealType)?.type;
    if (type && !useActiveMeal.getState().meal) startMeal(type);
  }, [params.mealType]);

  useEffect(() => {
    if (!last) return;
    const t = setTimeout(() => setLast(null), 6000);
    return () => clearTimeout(t);
  }, [last]);

  const data = useDbQuery(() => ({ usable: usableProducts() }), ['products', 'stock_items'], []);
  const product: Product | null =
    found.kind === 'product'
      ? (data.usable.find((u) => u.product.id === found.productId)?.product ?? null)
      : null;
  const item = useMemo(
    () => (product ? pickStockItem(product.id) : null),
    // Re-pick after every use (stock changed).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product, count],
  );

  const handleCode = useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const known = findByBarcode(code);
    if (known) {
      setFound({ kind: 'product', productId: known.id });
      return;
    }
    setFound({ kind: 'looking', code });
    const result = await lookupBarcode(code);
    setFound({
      kind: 'unknown',
      code,
      info: result.status === 'found' ? result.product : null,
      message:
        result.status === 'offline' || result.status === 'error'
          ? `${result.message} You can still add it with photos.`
          : null,
    });
  }, []);

  const onScan = (result: BarcodeScanningResult) => {
    const code = result.data.trim();
    const now = Date.now();
    // The camera reports the same code many times a second: act once per code and pause.
    if (lastCode.current && lastCode.current.code === code && now - lastCode.current.at < 4000)
      return;
    if (found.kind === 'looking') return;
    lastCode.current = { code, at: now };
    void handleCode(code);
  };

  const onUsed = (result: ConsumeResult, summary: string) => {
    setLast({ result, summary });
    setCount((n) => n + 1);
    // Ready for the next scan; the same code can be scanned again right away.
    lastCode.current = null;
    setFound({ kind: 'none' });
  };

  const filtered = data.usable.filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [u.product.name, u.product.brand, u.product.full_name]
      .filter(Boolean)
      .some((t) => t!.toLowerCase().includes(q));
  });

  const mealBar = (
    <View style={styles.mealBar}>
      {meal ? (
        <>
          <View style={styles.mealOn}>
            <PixelIcon name="food" size={16} color={colors.text.onAccent} />
            <AppText variant="bodyStrong" tone="onAccent" numberOfLines={1} style={styles.flex}>
              {`Logging into: ${meal.title}`}
            </AppText>
          </View>
          <Button
            label="Finish meal"
            variant="secondary"
            fullWidth={false}
            onPress={() => {
              const done = finishMeal();
              if (!done) return;
              fx.confetti();
              fx.xp(xpForNewEntry('meal'));
              router.replace({ pathname: '/meal/[id]', params: { id: done.id } });
            }}
            testID="checkout-finish-meal"
          />
        </>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}>
          <AppText variant="caption" tone="secondary" style={styles.chipsLabel}>
            Start a meal:
          </AppText>
          {MEAL_TYPES.filter((m) => m.type !== 'other').map((m) => {
            const suggested = m.type === mealTypeFor();
            return (
              <Pressable
                key={m.type}
                onPress={() => startMeal(m.type)}
                accessibilityRole="button"
                accessibilityLabel={`Start ${m.label}`}
                style={[styles.chip, suggested ? styles.chipSuggested : null]}
                testID={`checkout-start-${m.type}`}>
                <AppText
                  variant="caption"
                  style={{
                    color: suggested ? colors.text.onAccent : colors.text.primary,
                    fontWeight: '700',
                  }}>
                  {m.label}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );

  const camera = permission?.granted ? (
    <View style={[styles.camera, isTabletLayout ? styles.cameraTablet : null]}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: [...BARCODES] }}
        onBarcodeScanned={onScan}
        accessibilityLabel="Camera viewfinder for barcodes"
      />
      <View style={styles.reticle} pointerEvents="none" />
      <View style={styles.cameraHint} pointerEvents="none">
        <AppText variant="caption" style={styles.cameraHintText}>
          {found.kind === 'looking' ? 'Looking it up…' : 'Point at a barcode'}
        </AppText>
      </View>
    </View>
  ) : (
    <Card>
      <AppText tone="secondary">
        The camera is used only while this screen is open, to read barcodes. Nothing is uploaded.
      </AppText>
      <Button
        label={permission?.canAskAgain === false ? 'Camera blocked in settings' : 'Allow camera'}
        icon="camera"
        onPress={() => void requestPermission()}
        disabled={permission?.canAskAgain === false}
      />
    </Card>
  );

  const findTyped = () => {
    if (typed.length < 8) return;
    if (!validGtin(typed)) {
      setTypedError('That number doesn’t look complete: check the digits under the barcode.');
      return;
    }
    void handleCode(typed);
    setTyped('');
  };

  const typeCode = (
    <View style={styles.typeRow}>
      <View style={styles.flex}>
        <TextField
          returnKeyType="search"
          onSubmitEditing={findTyped}
          label="Or type the barcode number"
          value={typed}
          onChangeText={(t) => {
            setTyped(t.replace(/\D/g, ''));
            setTypedError(null);
          }}
          keyboardType="number-pad"
          placeholder="9001234567890"
          error={typedError}
          testID="checkout-type-code"
        />
      </View>
      <Button
        label="Find"
        variant="secondary"
        fullWidth={false}
        disabled={typed.length < 8}
        onPress={findTyped}
        testID="checkout-type-find"
      />
    </View>
  );

  let panel: React.ReactNode = null;
  if (found.kind === 'product' && product) {
    panel = (
      <Card testID="checkout-found">
        <UsePanel product={product} item={item} mealTitle={meal?.title} onUsed={onUsed} />
        <Button
          label="Scan something else"
          variant="ghost"
          onPress={() => setFound({ kind: 'none' })}
        />
      </Card>
    );
  } else if (found.kind === 'looking') {
    panel = (
      <Card>
        <AppText variant="heading">{`Barcode ${found.code}`}</AppText>
        <AppText tone="secondary">Not in your home yet. Asking Open Food Facts…</AppText>
      </Card>
    );
  } else if (found.kind === 'unknown') {
    panel = (
      <Card testID="checkout-unknown">
        <AppText variant="heading">Not in your home yet</AppText>
        {found.info ? (
          <View style={styles.offRow}>
            {found.info.imageUrl ? (
              <Image
                source={{ uri: found.info.imageUrl }}
                style={styles.offImage}
                contentFit="contain"
              />
            ) : null}
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{found.info.fullName}</AppText>
              <AppText variant="caption" tone="secondary">
                Found in Open Food Facts. Add it once (you check the details), then it’s recognised
                instantly.
              </AppText>
            </View>
          </View>
        ) : (
          <AppText tone="secondary">
            {found.message ??
              `Barcode ${found.code} isn’t in Open Food Facts either. Photograph the front and back once and it’s recognised from then on.`}
          </AppText>
        )}
        <Button
          label="Add it to my home"
          icon="plus"
          onPress={() =>
            router.push({
              pathname: '/item/new',
              params: { barcode: found.code, returnTo: 'checkout' },
            })
          }
          testID="checkout-add-unknown"
        />
        <Button
          label="Scan something else"
          variant="ghost"
          onPress={() => setFound({ kind: 'none' })}
        />
      </Card>
    );
  }

  const undo = last ? (
    <View style={styles.undo} accessibilityLiveRegion="polite">
      <PixelIcon name="check" size={16} color={colors.accent.mint} />
      <AppText variant="bodyStrong" style={styles.flex} numberOfLines={2}>
        {`${last.summary}${last.result.shortfall > 0 ? ' (more than was in stock)' : ''}`}
      </AppText>
      <Button
        label="Undo"
        variant="ghost"
        fullWidth={false}
        onPress={() => {
          last.result.undo();
          setLast(null);
          setCount((n) => n + 1);
        }}
        testID="checkout-undo"
      />
    </View>
  ) : null;

  const side = (
    <>
      {undo}
      {panel ?? (
        <Card>
          <View style={styles.idle}>
            <PixelIcon name="scan" size={28} color={colors.accent.cyan} />
            <View style={styles.flex}>
              <AppText variant="heading">Scan what you use</AppText>
              <AppText variant="caption" tone="secondary">
                Then tap how much: the stock goes down and food goes into your nutrition.
              </AppText>
            </View>
          </View>
          <Button
            label="Pick from my products"
            variant="secondary"
            icon="list"
            onPress={() => setSearching(true)}
            testID="checkout-search"
          />
          {typeCode}
        </Card>
      )}
    </>
  );

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="checkout-screen">
      <Stack.Screen options={{ ...stackHeader, title: 'Use & scan' }} />
      {mealBar}
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>{camera}</View>
          <View style={styles.col}>{side}</View>
        </View>
      ) : (
        <>
          {camera}
          {side}
        </>
      )}
      <Sheet visible={searching} title="What did you use?" onClose={() => setSearching(false)}>
        <TextField
          label="Search"
          value={query}
          onChangeText={setQuery}
          placeholder="Milk"
          testID="checkout-query"
        />
        {filtered.length === 0 ? (
          <AppText tone="secondary">
            Nothing matches. Products appear here once they are in your home.
          </AppText>
        ) : null}
        {filtered.slice(0, 60).map(({ product: p, item: i }) => (
          <ListRow
            key={p.id}
            title={p.name}
            subtitle={[p.brand, p.pack_size].filter(Boolean).join(' · ') || null}
            leading={<ProductThumb product={p} size={40} />}
            trailing={<StateBadge state={i.state} compact />}
            onPress={() => {
              setSearching(false);
              setQuery('');
              setFound({ kind: 'product', productId: p.id });
            }}
            testID={`checkout-pick-${p.name}`}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mealBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget },
  mealOn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.accent.mint,
    borderRadius: radius.chip,
    paddingHorizontal: space.md,
    minHeight: touchTarget,
  },
  chips: { gap: space.sm, alignItems: 'center', paddingRight: space.lg },
  chipsLabel: { marginRight: space.xs },
  chip: {
    minHeight: touchTarget - 8,
    paddingHorizontal: space.md,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.border.control,
    justifyContent: 'center',
  },
  chipSuggested: { backgroundColor: colors.accent.peach, borderColor: colors.accent.peach },
  camera: {
    height: 240,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.bg.sunken,
  },
  cameraTablet: { height: 420 },
  reticle: {
    position: 'absolute',
    left: '12%',
    right: '12%',
    top: '32%',
    bottom: '32%',
    borderWidth: 3,
    borderColor: colors.accent.mint,
    borderRadius: 8,
  },
  cameraHint: {
    position: 'absolute',
    bottom: space.sm,
    alignSelf: 'center',
    backgroundColor: 'rgba(14,20,48,0.75)',
    borderRadius: 999,
    paddingHorizontal: space.md,
    paddingVertical: 2,
  },
  cameraHintText: { color: colors.text.primary },
  idle: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  typeRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' },
  offRow: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  offImage: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.text.primary },
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.accent.mint,
    backgroundColor: colors.bg.raised,
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
});
