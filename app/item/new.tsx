import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  ListRow,
  Screen,
  Segmented,
  Stepper,
  ToggleRow,
} from '@/components';
import { newId } from '@/db/ids';
import { useDbQuery } from '@/db/useDbQuery';
import type { Location, Product } from '@/db/schema';
import { categoryFor, type CategoryKey } from '@/features/inventory/categories';
import { breadcrumb, createItem, findByBarcode, queryLocations } from '@/features/inventory/repo';
import { fractionText } from '@/features/inventory/stock-state';
import { LocationPicker } from '@/features/inventory/ui/LocationPicker';
import { ProductForm, type ProductFields } from '@/features/inventory/ui/ProductForm';
import { saveLabelPhoto } from '@/features/receipts/images';
import { useLayout } from '@/lib/useLayout';
import { RoomTile, SpriteView } from '@/sprites';
import { colors, radius, space } from '@/theme';

type Mode = 'scan' | 'photo' | 'manual';

const emptyFields: ProductFields = {
  name: '',
  brand: '',
  packSize: '',
  category: 'food',
  barcode: '',
};

export default function AddItem() {
  const params = useLocalSearchParams<{ locationId?: string; barcode?: string }>();
  const { isTabletLayout } = useLayout();
  const locations = useDbQuery(queryLocations, ['locations'], []);
  const [mode, setMode] = useState<Mode>('manual');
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
  const [labelUri, setLabelUri] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [permission, requestPermission] = useCameraPermissions();
  const scanned = useRef(false);

  const location: Location | null = locations.find((l) => l.id === locationId) ?? null;

  const onScan = (result: BarcodeScanningResult) => {
    if (scanned.current) return;
    scanned.current = true;
    const code = result.data.trim();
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
    } else {
      setExisting(null);
      setFields((f) => ({ ...f, barcode: code }));
      setNotice(`Barcode ${code} is new to you. Type the name once; next time it is recognised.`);
    }
    setMode('manual');
  };

  const takeLabel = async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.6,
    }).catch(() => null);
    if (!result || result.canceled || !result.assets[0]) {
      setNotice('No photo taken. You can also pick one from your photos or type the name.');
      return;
    }
    setLabelUri(result.assets[0].uri);
  };
  const pickLabel = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
    }).catch(() => null);
    if (result && !result.canceled && result.assets[0]) setLabelUri(result.assets[0].uri);
  };

  const save = (unidentified: boolean, again: boolean) => {
    const name = fields.name.trim() || (unidentified ? 'Unidentified item' : '');
    if (!name) {
      setError('Enter a name, or save it as unidentified to review later.');
      return;
    }
    const labelPath = labelUri ? saveLabelPhoto(newId(), labelUri) : null;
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
      labelImagePath: labelPath,
      productId: existing?.id,
    });
    if (again) {
      setSavedCount((n) => n + 1);
      setFields({ ...emptyFields, category: fields.category });
      setExisting(null);
      setLabelUri(null);
      setUnopened(1);
      setOpen(0);
      setMin(0);
      setImportant(false);
      setError(null);
      setNotice(`Saved ${name}. Next item for ${breadcrumb(location).join(' › ')}.`);
      scanned.current = false;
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
          { value: 'photo', label: 'Label photo' },
          { value: 'manual', label: 'Type it' },
        ]}
        value={mode}
        onChange={(m) => {
          scanned.current = false;
          setMode(m);
        }}
      />
      {mode === 'scan' ? (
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
      {mode === 'photo' ? (
        <View style={styles.gap}>
          {labelUri ? (
            <Image
              source={{ uri: labelUri }}
              style={styles.label}
              contentFit="cover"
              accessibilityLabel="Label photo"
            />
          ) : null}
          <View style={styles.pair}>
            <View style={styles.flex}>
              <Button
                label={labelUri ? 'Retake' : 'Take photo'}
                icon="camera"
                onPress={() => void takeLabel()}
              />
            </View>
            <View style={styles.flex}>
              <Button label="From photos" variant="secondary" onPress={() => void pickLabel()} />
            </View>
          </View>
          <AppText variant="caption" tone="secondary">
            The photo is kept with the product to help you identify it later. Text is not read from
            it automatically.
          </AppText>
        </View>
      ) : null}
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
  label: { width: '100%', height: 180, borderRadius: radius.card },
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
