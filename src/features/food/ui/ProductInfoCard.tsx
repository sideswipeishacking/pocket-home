/** What the pack says: photos, nutrition per 100, ingredients, allergens, receipt names. */
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card, PixelIcon, SectionHeader, Tag } from '@/components';
import { newId } from '@/db/ids';
import type { Product } from '@/db/schema';
import { updateProduct } from '@/features/inventory/repo';
import { productImageUri, saveLabelPhoto } from '@/features/receipts/images';
import { colors, radius, space } from '@/theme';

import { energyKcal, formatNutrient } from '../nutrition';
import { NUTRITION_FIELDS } from '../product-info';
import { netQuantity } from '../use-math';
import { formatQuantity } from '../units';

const SOURCE: Record<string, string> = {
  off: 'From Open Food Facts',
  photo: 'Read from your photos',
  manual: 'Typed in',
  demo: 'DEMO data (made up for testing)',
};

function PackPhoto({ product, side }: { product: Product; side: 'front' | 'back' }) {
  const path = side === 'front' ? product.front_image_path : product.back_image_path;
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void productImageUri(path).then((u) => live && setUri(u));
    return () => {
      live = false;
    };
  }, [path]);

  const take = async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    }).catch(() => null);
    const picked = result && !result.canceled ? result.assets[0]?.uri : null;
    if (!picked) return;
    const stored = saveLabelPhoto(newId(), picked);
    updateProduct(
      product.id,
      side === 'front' ? { front_image_path: stored } : { back_image_path: stored },
    );
  };

  return (
    <Pressable
      onPress={() => void take()}
      style={styles.photo}
      accessibilityRole="button"
      accessibilityLabel={`${uri ? 'Replace' : 'Add'} photo of the ${side}`}>
      {uri ? (
        <Image source={{ uri }} style={styles.photoImage} contentFit="cover" />
      ) : (
        <View style={styles.photoEmpty}>
          <PixelIcon name="camera" size={20} color={colors.accent.cyan} />
          <AppText variant="caption" tone="secondary" center>
            {path ? 'Photo on another device' : `Add ${side}`}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

export function ProductInfoCard({ product }: { product: Product }) {
  const n = product.nutrition;
  const net = netQuantity(product);
  const per = net?.unit === 'ml' ? '100 ml' : '100 g';
  const hasNutrition = !!n && Object.keys(n).length > 0;
  const kcal = energyKcal(n);
  return (
    <Card testID="item-product-info">
      <SectionHeader title="On the pack" icon="info" iconColour={colors.accent.cyan} />
      {product.info_source ? (
        <AppText variant="caption" tone="secondary">
          {SOURCE[product.info_source] ?? product.info_source}
        </AppText>
      ) : null}
      {product.full_name && product.full_name !== product.name ? (
        <AppText variant="bodyStrong">{product.full_name}</AppText>
      ) : null}
      <View style={styles.photos}>
        <PackPhoto product={product} side="front" />
        <PackPhoto product={product} side="back" />
      </View>
      <View style={styles.tags}>
        {net ? <Tag label={formatQuantity(net.quantity, net.unit)} tone="info" /> : null}
        {product.serving_size ? (
          <Tag
            label={`Serving ${formatQuantity(product.serving_size, net?.unit === 'ml' ? 'ml' : 'g')}`}
            tone="info"
          />
        ) : null}
        {product.nutri_score ? (
          <Tag label={`Nutri-Score ${product.nutri_score.toUpperCase()}`} tone="success" />
        ) : null}
      </View>
      {hasNutrition ? (
        <View>
          <View style={[styles.tr, styles.th]}>
            <AppText variant="caption" tone="secondary" style={styles.flex}>
              Nutrition
            </AppText>
            <AppText variant="caption" tone="secondary">{`per ${per}`}</AppText>
          </View>
          {NUTRITION_FIELDS.filter((f) => f.key !== 'energy_kj').map((f) => {
            const v = f.key === 'energy_kcal' ? kcal : n?.[f.key];
            if (v === undefined) return null;
            return (
              <View
                key={f.key}
                style={[styles.tr, f.label.startsWith('of which') ? styles.sub : null]}>
                <AppText
                  variant={f.label.startsWith('of which') ? 'caption' : 'body'}
                  style={styles.flex}>
                  {f.label}
                </AppText>
                <AppText variant="numeric">{formatNutrient(v, f.unit)}</AppText>
              </View>
            );
          })}
        </View>
      ) : (
        <AppText tone="secondary">
          No nutrition values yet. Add them in Edit details (or photograph the back).
        </AppText>
      )}
      {product.ingredients ? (
        <View style={styles.block}>
          <AppText variant="bodyStrong">Ingredients</AppText>
          <AppText variant="caption">{product.ingredients}</AppText>
        </View>
      ) : null}
      {product.allergens && product.allergens.length > 0 ? (
        <View style={styles.block}>
          <AppText variant="bodyStrong">Allergens</AppText>
          <View style={styles.tags}>
            {product.allergens.map((a) => (
              <Tag key={a} label={a} tone="warning" />
            ))}
          </View>
        </View>
      ) : null}
      {product.receipt_names && product.receipt_names.length > 0 ? (
        <View style={styles.block}>
          <AppText variant="bodyStrong">On receipts as</AppText>
          <AppText variant="caption" tone="secondary">
            {product.receipt_names.join(' · ')}
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  photos: { flexDirection: 'row', gap: space.sm },
  photo: {
    flex: 1,
    height: 110,
    borderRadius: radius.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.sunken,
  },
  photoImage: { width: '100%', height: '100%' },
  photoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 30,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  th: { borderBottomColor: colors.border.control },
  sub: { paddingLeft: space.lg },
  block: { gap: space.xs },
});
