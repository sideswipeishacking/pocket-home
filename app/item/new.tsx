import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  ListRow,
  PixelIcon,
  Screen,
  Segmented,
  Stepper,
  ToggleRow,
} from '@/components';
import { newId } from '@/db/ids';
import { useDbQuery } from '@/db/useDbQuery';
import type { Location, Product } from '@/db/schema';
import { readLabel, labelReaderAvailable } from '@/features/food/label-reader';
import { lookupBarcode, validGtin } from '@/features/food/off';
import {
  emptyExtra,
  extraFromOff,
  mergeExtra,
  productValues,
  type ProductExtra,
} from '@/features/food/product-info';
import { ProductInfoForm } from '@/features/food/ui/ProductInfoForm';
import { parsePackSize } from '@/features/food/units';
import { categoryFor, isCategoryKey, type CategoryKey } from '@/features/inventory/categories';
import { breadcrumb, createItem, findByBarcode, queryLocations } from '@/features/inventory/repo';
import { fractionText } from '@/features/inventory/stock-state';
import { LocationPicker } from '@/features/inventory/ui/LocationPicker';
import { ProductForm, type ProductFields } from '@/features/inventory/ui/ProductForm';
import { saveLabelPhoto } from '@/features/receipts/images';
import { featureOn, useFeatures } from '@/features/modules/useFeatures';
import { useLayout } from '@/lib/useLayout';
import { RoomTile, SpriteView } from '@/sprites';
import { colors, radius, space } from '@/theme';

type Mode = 'scan' | 'photo' | 'manual';
type Side = 'front' | 'back';

const emptyFields: ProductFields = {
  name: '',
  brand: '',
  packSize: '',
  category: 'food',
  barcode: '',
};

export default function AddItem() {
  const params = useLocalSearchParams<{
    locationId?: string;
    barcode?: string;
    returnTo?: string;
  }>();
  const { isTabletLayout } = useLayout();
  const locations = useDbQuery(queryLocations, ['locations'], []);
  const [mode, setMode] = useState<Mode>(params.barcode ? 'manual' : 'scan');
  const [fields, setFields] = useState<ProductFields>({
    ...emptyFields,
    barcode: params.barcode ?? '',
  });
  const [existing, setExisting] = useState<Product | null>(null);
  const [counted, setCounted] = useState(true);
  const [unopened, setUnopened] = useState(1);
  const [open, setOpen] = useState(0);
  const [min, setMin] = useState(0);
  const [important, setImportant] = useState(false);
  const [locationId, setLocationId] = useState<string | null>(params.locationId ?? null);
  const [picking, setPicking] = useState(false);
  const [photos, setPhotos] = useState<Record<Side, string | null>>({ front: null, back: null });
  const [extra, setExtra] = useState<ProductExtra>(emptyExtra);
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<null | 'lookup' | 'reading'>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [permission, requestPermission] = useCameraPermissions();
  const scanned = useRef(false);

  const location: Location | null = locations.find((l) => l.id === locationId) ?? null;
  const features = useFeatures();
  const photosOn = features.on['scan.photos'];
  const shownMode: Mode = mode === 'photo' && !photosOn ? 'manual' : mode;

  const handleBarcode = async (raw: string) => {
    const code = raw.trim();
    const known = findByBarcode(code);
    if (known) {
      setExisting(known);
      setFields({
        name: known.name,
        brand: known.brand ?? '',
        packSize: known.pack_size ?? '',
        category: categoryFor(known.category).key as CategoryKey,
        barcode: code,
      });
      setNotice(`Found ${known.name} in your products. Add the count for this place.`);
      setMode('manual');
      return;
    }
    setExisting(null);
    setFields((f) => ({ ...f, barcode: code }));
    if (!featureOn('scan.lookup')) {
      // Lookups are off: the barcode stays on the phone.
      setNotice(
        featureOn('scan.photos')
          ? `Barcode ${code} saved. Photograph the front and back, or type the details.`
          : `Barcode ${code} saved. Type the name and details.`,
      );
      setMode(featureOn('scan.photos') ? 'photo' : 'manual');
      return;
    }
    setBusy('lookup');
    setNotice(`Barcode ${code}: asking Open Food Facts…`);
    const result = await lookupBarcode(code);
    setBusy(null);
    if (result.status === 'found') {
      const p = result.product;
      setFields((f) => ({
        name: f.name || p.shortName,
        brand: f.brand || (p.brand ?? ''),
        packSize: f.packSize || (p.packSize ?? ''),
        category: isCategoryKey(p.category) ? p.category : f.category,
        barcode: code,
      }));
      const off = extraFromOff(p);
      setExtra((e) => mergeExtra(e, off));
      setFilled(
        new Set([
          'fullName',
          ...Object.keys(off.nutrition).map((k) => `nutrition.${k}`),
          ...(off.ingredients ? ['ingredients'] : []),
          ...(off.allergens.length ? ['allergens'] : []),
          ...(off.servingSize ? ['servingSize'] : []),
        ]),
      );
      setShowDetails(true);
      const gaps = !p.nutrition
        ? ' It has no nutrition values: photograph the back to add them.'
        : '';
      setNotice(`Found “${p.fullName}” in Open Food Facts. Check the details, then save.${gaps}`);
      setMode(p.nutrition || !featureOn('scan.photos') ? 'manual' : 'photo');
      return;
    }
    setNotice(
      result.status === 'not_found'
        ? featureOn('scan.photos')
          ? `Barcode ${code} isn’t in Open Food Facts. Photograph the front and back once: the phone reads the label, you check it.`
          : `Barcode ${code} isn’t in Open Food Facts. Type the name and details.`
        : `${result.message} ${featureOn('scan.photos') ? 'Photograph the front and back instead, or try again later.' : 'Type the details, or try again later.'}`,
    );
    setMode(featureOn('scan.photos') ? 'photo' : 'manual');
  };

  const onScan = (result: BarcodeScanningResult) => {
    if (scanned.current) return;
    scanned.current = true;
    void handleBarcode(result.data);
  };

  // Arriving from the checkout scanner with an unknown code.
  useEffect(() => {
    const code = params.barcode;
    if (code && validGtin(code)) void Promise.resolve().then(() => handleBarcode(code));
    // Once, for the code we were opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readPhotos = async (next: Record<Side, string | null>) => {
    if (!labelReaderAvailable() || (!next.front && !next.back)) return;
    setBusy('reading');
    const result = await readLabel(next.front, next.back);
    setBusy(null);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setFields((f) => ({
      ...f,
      barcode: f.barcode || result.barcode || '',
      name: f.name || result.name || '',
      brand: f.brand || result.brand || '',
      packSize: f.packSize || result.packSize || '',
      category: result.category === 'cleaning' && !f.name ? 'cleaning' : f.category,
    }));
    setExtra((e) => mergeExtra(e, { ...emptyExtra, ...result.extra, source: 'photo' }));
    setFilled((s) => new Set([...s, ...result.filled]));
    setShowDetails(true);
    const parts = [
      result.usedModel
        ? 'Read on this phone (text reader, gaps filled by the on-device model).'
        : 'Read on this phone.',
      'Check everything against the pack once.',
      result.missing.length ? `Not found: ${result.missing.join(', ')}.` : '',
      result.barcode && !fields.barcode ? `Barcode ${result.barcode} found on the pack.` : '',
      ...result.warnings,
    ];
    setNotice(parts.filter(Boolean).join(' '));
  };

  const takePhoto = async (side: Side, fromLibrary: boolean) => {
    const options = { mediaTypes: ['images' as const], quality: 0.8 };
    const result = await (
      fromLibrary
        ? ImagePicker.launchImageLibraryAsync(options)
        : ImagePicker.launchCameraAsync(options)
    ).catch(() => null);
    const uri = result && !result.canceled ? (result.assets[0]?.uri ?? null) : null;
    if (!uri) return;
    const next = { ...photos, [side]: uri };
    setPhotos(next);
    if (side === 'front') setExtra((e) => ({ ...e, frontImage: uri }));
    else setExtra((e) => ({ ...e, backImage: uri }));
    if (next.front && next.back) void readPhotos(next);
  };

  const save = (unidentified: boolean, again: boolean) => {
    const name = fields.name.trim() || (unidentified ? 'Unidentified item' : '');
    if (!name) {
      setError('Enter a name, or save it as unidentified to review later.');
      return;
    }
    const keep = (uri: string | null) =>
      uri && !/^https?:/.test(uri) ? saveLabelPhoto(newId(), uri) : uri;
    const front = keep(extra.frontImage);
    const back = keep(extra.backImage);
    const values = productValues(
      { ...extra, source: extra.source ?? (showDetails ? 'manual' : null) },
      fields.packSize || null,
    );
    const { itemId } = createItem({
      name,
      brand: fields.brand || null,
      category: fields.category,
      packSize: fields.packSize || null,
      barcode: fields.barcode || null,
      locationId,
      unopened: counted ? unopened : null,
      openFraction: counted ? open : 0,
      min: min > 0 ? min : null,
      important,
      needsReview: unidentified,
      labelImagePath: front && !/^https?:/.test(front) ? front : null,
      productId: existing?.id,
      details: { ...values, front_image_path: front, back_image_path: back },
    });
    if (again) {
      setSavedCount((n) => n + 1);
      setFields({ ...emptyFields, category: fields.category });
      setExisting(null);
      setPhotos({ front: null, back: null });
      setExtra(emptyExtra);
      setFilled(new Set());
      setShowDetails(false);
      setUnopened(1);
      setOpen(0);
      setMin(0);
      setImportant(false);
      setError(null);
      setNotice(`Saved ${name}. Next item for ${breadcrumb(location).join(' › ')}.`);
      scanned.current = false;
      return;
    }
    if (params.returnTo === 'checkout') {
      router.back();
      return;
    }
    router.replace({ pathname: '/item/[id]', params: { id: itemId } });
  };

  const capture = (
    <Card>
      <Segmented
        label="How to add"
        options={[
          { value: 'scan', label: 'Scan barcode' },
          ...(photosOn ? [{ value: 'photo' as const, label: 'Photos' }] : []),
          { value: 'manual', label: 'Type it' },
        ]}
        value={shownMode}
        onChange={(m) => {
          scanned.current = false;
          setMode(m);
        }}
      />
      {shownMode === 'scan' ? (
        permission?.granted ? (
          <View style={styles.camera}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'itf14'],
              }}
              onBarcodeScanned={onScan}
              accessibilityLabel="Camera viewfinder for barcodes"
            />
            <View style={styles.reticle} pointerEvents="none" />
          </View>
        ) : (
          <View style={styles.gap}>
            <AppText tone="secondary">
              Pocket Home uses the camera only while this screen is open, to read barcodes. Nothing
              is uploaded.
            </AppText>
            <Button
              label={
                permission?.canAskAgain === false ? 'Camera blocked in settings' : 'Allow camera'
              }
              icon="camera"
              onPress={() => void requestPermission()}
              disabled={permission?.canAskAgain === false}
            />
          </View>
        )
      ) : null}
      {shownMode === 'photo' ? (
        <View style={styles.gap}>
          <View style={styles.pair}>
            {(['front', 'back'] as const).map((side) => (
              <View key={side} style={styles.slot}>
                <Pressable
                  onPress={() => void takePhoto(side, false)}
                  style={styles.slotPhoto}
                  accessibilityRole="button"
                  accessibilityLabel={`${photos[side] ? 'Retake' : 'Take'} photo of the ${side}`}
                  testID={`add-photo-${side}`}>
                  {photos[side] ? (
                    <Image
                      source={{ uri: photos[side]! }}
                      style={styles.slotImage}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={styles.slotEmpty}>
                      <PixelIcon name="camera" size={28} color={colors.accent.cyan} />
                      <AppText variant="bodyStrong" center>
                        {side === 'front' ? 'Front' : 'Back'}
                      </AppText>
                      <AppText variant="caption" tone="secondary" center>
                        {side === 'front' ? 'Name, brand, size' : 'Nutrition table, ingredients'}
                      </AppText>
                    </View>
                  )}
                </Pressable>
                <Button
                  label="From photos"
                  variant="ghost"
                  onPress={() => void takePhoto(side, true)}
                  testID={`add-photo-${side}-library`}
                />
              </View>
            ))}
          </View>
          {busy === 'reading' ? (
            <AppText tone="info">Reading the label on this phone…</AppText>
          ) : labelReaderAvailable() ? (
            <Button
              label="Read the label again"
              variant="secondary"
              disabled={!photos.front && !photos.back}
              onPress={() => void readPhotos(photos)}
            />
          ) : (
            <AppText variant="caption" tone="secondary">
              Photos are kept with the product. Reading text from them needs the next app version
              (it runs on the phone itself); until then, type the values below.
            </AppText>
          )}
        </View>
      ) : null}
      {busy === 'lookup' ? <AppText tone="info">Looking up the barcode…</AppText> : null}
      {notice ? <InlineMessage tone="info" message={notice} /> : null}
    </Card>
  );

  const form = (
    <Card>
      {existing ? (
        <ListRow
          title={existing.name}
          subtitle="Adding stock to this product"
          leading={<SpriteView product={existing} size={48} />}
          trailing={
            <Button
              label="New product"
              variant="ghost"
              fullWidth={false}
              onPress={() => setExisting(null)}
            />
          }
          chevron={false}
        />
      ) : (
        <ProductForm
          value={fields}
          onChange={(v) => {
            setFields(v);
            setError(null);
          }}
          nameError={error}
        />
      )}
    </Card>
  );

  const details = existing ? null : (
    <Card testID="add-details">
      <Pressable
        onPress={() => setShowDetails((v) => !v)}
        style={styles.detailsHead}
        accessibilityRole="button"
        accessibilityState={{ expanded: showDetails }}
        testID="add-details-toggle">
        <PixelIcon name="list" size={16} color={colors.accent.mint} />
        <View style={styles.flexText}>
          <AppText variant="heading">Pack details</AppText>
          <AppText variant="caption" tone="secondary">
            Full name, nutrition, ingredients, allergens
          </AppText>
        </View>
        <AppText variant="caption" tone="info">
          {showDetails ? 'Hide' : 'Show'}
        </AppText>
      </Pressable>
      {showDetails ? (
        <ProductInfoForm
          value={extra}
          onChange={(v) => {
            setExtra(v);
          }}
          basis={parsePackSize(fields.packSize)?.unit ?? null}
          filled={filled}
        />
      ) : null}
    </Card>
  );

  const quantities = (
    <Card>
      <ToggleRow
        label="Count it now"
        description="Off: it is listed but stays “not counted” and raises no alerts."
        value={counted}
        onChange={setCounted}
        testID="add-counted"
      />
      {counted ? (
        <View style={styles.pair}>
          <Stepper label="Unopened" value={unopened} onChange={setUnopened} testID="add-unopened" />
          <Stepper
            label="Open pack"
            value={open}
            onChange={setOpen}
            step={0.25}
            max={1}
            format={(v) => (v > 0 ? `${fractionText(v)} left` : 'None')}
            testID="add-open"
          />
        </View>
      ) : null}
      <ListRow
        title="Storage location"
        subtitle={location ? breadcrumb(location).join(' › ') : 'Not chosen yet'}
        leading={<RoomTile kind={location?.kind} size={40} />}
        onPress={() => setPicking(true)}
        testID="add-location"
      />
      {!existing ? (
        <>
          <Stepper
            label="Minimum unopened (0 = none)"
            value={min}
            onChange={setMin}
            testID="add-min"
          />
          <ToggleRow
            label="Important"
            description="Alert when low, out or estimated to run out within 7 days."
            value={important}
            onChange={setImportant}
          />
        </>
      ) : null}
    </Card>
  );

  const buttons = (
    <View style={styles.gap}>
      {savedCount > 0 ? (
        <AppText tone="success">{`${savedCount} saved in this stocktake.`}</AppText>
      ) : null}
      <Button label="Save item" icon="check" onPress={() => save(false, false)} testID="add-save" />
      <Button
        label="Save and add another here"
        variant="secondary"
        icon="plus"
        onPress={() => save(false, true)}
        testID="add-save-again"
      />
      <View style={styles.unidentified}>
        <AppText variant="bodyStrong">Can’t identify it?</AppText>
        <AppText variant="caption" tone="secondary">
          Save it as unidentified. It is listed under “Review later” on Home until you name it.
        </AppText>
        <Button
          label="Unidentified, review later"
          variant="secondary"
          onPress={() => save(true, false)}
          testID="add-unidentified"
        />
      </View>
    </View>
  );

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="add-item-screen">
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {capture}
            {form}
            {details}
          </View>
          <View style={styles.col}>
            {quantities}
            {buttons}
          </View>
        </View>
      ) : (
        <>
          {capture}
          {form}
          {details}
          {quantities}
          {buttons}
        </>
      )}
      <LocationPicker
        visible={picking}
        selectedId={locationId}
        onClose={() => setPicking(false)}
        onSelect={(l) => {
          setLocationId(l.id);
          setPicking(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  pair: { flexDirection: 'row', gap: space.md, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 140 },
  camera: {
    height: 260,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.bg.sunken,
  },
  reticle: {
    position: 'absolute',
    left: '15%',
    right: '15%',
    top: '35%',
    bottom: '35%',
    borderWidth: 3,
    borderColor: colors.accent.mint,
    borderRadius: 8,
  },
  slot: { flex: 1, minWidth: 140, gap: space.xs },
  slotPhoto: {
    height: 150,
    borderRadius: radius.card,
    overflow: 'hidden',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.border.control,
  },
  slotImage: { width: '100%', height: '100%' },
  slotEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: space.sm },
  detailsHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  flexText: { flex: 1 },
  unidentified: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.accent.lilac,
    borderStyle: 'dashed',
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
});
