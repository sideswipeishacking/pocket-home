/** Full name, serving, nutrition per 100, ingredients and allergens: the details a pack tells. */
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon, TextField } from '@/components';
import { colors, radius, space } from '@/theme';

import {
  EU_ALLERGEN_LABELS,
  NUTRITION_FIELDS,
  nutritionWarnings,
  type ProductExtra,
} from '../product-info';

const SOURCE_TEXT: Record<string, string> = {
  off: 'Filled in from Open Food Facts (volunteer data): check it against the pack.',
  photo: 'Read from your photos on this phone: check it against the pack.',
  demo: 'DEMO data: made up for testing, not a real product.',
};

type Props = {
  value: ProductExtra;
  onChange: (value: ProductExtra) => void;
  /** Volume (ml) or weight (g): the label above the nutrition table. */
  basis?: 'g' | 'ml' | 'pcs' | null;
  /** Fields filled automatically and not yet looked at: shown with a marker. */
  filled?: ReadonlySet<string>;
};

export function ProductInfoForm({ value, onChange, basis, filled }: Props) {
  const set = (patch: Partial<ProductExtra>) => onChange({ ...value, ...patch });
  const warnings = nutritionWarnings(value);
  const per = basis === 'ml' ? '100 ml' : '100 g';
  const mark = (key: string) => (filled?.has(key) ? ' ·  auto' : '');

  return (
    <View style={styles.wrap}>
      {value.source && SOURCE_TEXT[value.source] ? (
        <View style={styles.source}>
          <PixelIcon name="info" size={14} color={colors.accent.cyan} />
          <AppText variant="caption" tone="secondary" style={styles.flex}>
            {SOURCE_TEXT[value.source]}
          </AppText>
        </View>
      ) : null}
      <TextField
        label={`Full name on the pack${mark('fullName')}`}
        hint="Brand, name and variant. Used to recognise it on receipts."
        optional
        value={value.fullName}
        onChangeText={(fullName) => set({ fullName })}
        placeholder="Milsani Haltbare Vollmilch 3,5% 1 l"
        testID="product-full-name"
      />
      <View style={styles.headRow}>
        <AppText variant="bodyStrong" style={styles.flex}>
          {`Nutrition per ${per}`}
        </AppText>
        {value.nutriScore ? (
          <View
            style={styles.score}
            accessibilityLabel={`Nutri-Score ${value.nutriScore.toUpperCase()}`}>
            <AppText variant="caption" tone="onAccent" style={styles.scoreText}>
              {`Nutri-Score ${value.nutriScore.toUpperCase()}`}
            </AppText>
          </View>
        ) : null}
      </View>
      <View style={styles.grid}>
        {NUTRITION_FIELDS.map((f) => (
          <View key={f.key} style={styles.cell}>
            <TextField
              label={`${f.label} (${f.unit})${mark(`nutrition.${f.key}`)}`}
              value={value.nutrition[f.key] ?? ''}
              onChangeText={(t) => set({ nutrition: { ...value.nutrition, [f.key]: t } })}
              keyboardType="decimal-pad"
              optional
              testID={`nutrition-${f.key}`}
            />
          </View>
        ))}
      </View>
      {warnings.map((w) => (
        <View key={w} style={styles.source}>
          <PixelIcon name="warning" size={14} color={colors.accent.peach} />
          <AppText variant="caption" tone="warning" style={styles.flex}>
            {w}
          </AppText>
        </View>
      ))}
      <TextField
        label={`Serving size (${basis === 'ml' ? 'ml' : 'g'})${mark('servingSize')}`}
        optional
        value={value.servingSize}
        onChangeText={(servingSize) => set({ servingSize })}
        keyboardType="decimal-pad"
        placeholder="40"
        testID="product-serving"
      />
      <TextField
        label={`Ingredients${mark('ingredients')}`}
        optional
        value={value.ingredients}
        onChangeText={(ingredients) => set({ ingredients })}
        multiline
        testID="product-ingredients"
      />
      <AppText variant="bodyStrong">{`Allergens${mark('allergens')}`}</AppText>
      <View style={styles.chips}>
        {EU_ALLERGEN_LABELS.map((a) => {
          const on = value.allergens.includes(a);
          return (
            <Pressable
              key={a}
              onPress={() =>
                set({
                  allergens: on ? value.allergens.filter((x) => x !== a) : [...value.allergens, a],
                })
              }
              style={[styles.chip, on ? styles.chipOn : null]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={a}>
              {on ? <PixelIcon name="check" size={10} color={colors.text.onAccent} /> : null}
              <AppText
                variant="caption"
                style={{ color: on ? colors.text.onAccent : colors.text.primary }}>
                {a}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  flex: { flex: 1 },
  source: { flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  score: {
    backgroundColor: colors.accent.mint,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
  scoreText: { fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { flexGrow: 1, flexBasis: '45%', minWidth: 140 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: space.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  chipOn: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
});
