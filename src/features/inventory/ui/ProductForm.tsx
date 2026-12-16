/** Name, brand, pack size, category, barcode: shared by Add item and Edit details. */
import { StyleSheet, View } from 'react-native';

import { AppText, Segmented, TextField } from '@/components';
import { categories, type CategoryKey } from '@/features/inventory/categories';
import { SpriteView } from '@/sprites';
import { spriteFieldsFor } from '@/sprites/product-sprite';
import { space } from '@/theme';

export type ProductFields = {
  name: string;
  brand: string;
  packSize: string;
  category: CategoryKey;
  barcode: string;
};

type Props = {
  value: ProductFields;
  onChange: (value: ProductFields) => void;
  nameError?: string | null;
};

export function ProductForm({ value, onChange, nameError }: Props) {
  const set = (patch: Partial<ProductFields>) => onChange({ ...value, ...patch });
  const preview = value.name.trim()
    ? {
        name: value.name,
        brand: value.brand || null,
        category: value.category,
        ...spriteFieldsFor(value.name, value.brand, value.category),
      }
    : null;
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <View style={styles.flex}>
          <TextField
            label="Product name"
            value={value.name}
            onChangeText={(name) => set({ name })}
            placeholder="Rice"
            error={nameError}
            testID="product-name"
            autoCapitalize="sentences"
          />
        </View>
        {preview ? (
          <SpriteView product={preview} size={64} label={`Pixel picture of ${value.name}`} />
        ) : null}
      </View>
      <View style={styles.pair}>
        <View style={styles.flex}>
          <TextField
            label="Brand"
            optional
            value={value.brand}
            onChangeText={(brand) => set({ brand })}
            testID="product-brand"
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Pack size"
            optional
            value={value.packSize}
            onChangeText={(packSize) => set({ packSize })}
            placeholder="1 kg"
            testID="product-size"
          />
        </View>
      </View>
      <View style={styles.wrapSmall}>
        <AppText variant="bodyStrong">Category</AppText>
        <Segmented
          label="Category"
          options={categories.map((c) => ({ value: c.key, label: c.label }))}
          value={value.category}
          onChange={(category) => set({ category })}
          scrollable
        />
      </View>
      <TextField
        label="Barcode"
        optional
        value={value.barcode}
        onChangeText={(barcode) => set({ barcode })}
        keyboardType="number-pad"
        testID="product-barcode"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  wrapSmall: { gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  pair: { flexDirection: 'row', gap: space.md, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 140 },
});
