import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { colors, radius, space, touchTarget } from '@/theme';

import { AppText } from './AppText';

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Spoken name of the group, e.g. "Storage". */
  label: string;
  scrollable?: boolean;
};

/** Tabs / segmented control. Selected state is shown by fill, weight and the spoken "selected". */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  scrollable = false,
}: Props<T>) {
  const items = options.map((o) => {
    const selected = o.value === value;
    return (
      <Pressable
        key={o.value}
        onPress={() => onChange(o.value)}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={o.label}
        style={[styles.item, scrollable ? null : styles.grow, selected ? styles.selected : null]}>
        {/* Equal-width segments on a phone can be narrow: wrap to a second line, never cut. */}
        <AppText
          variant={selected ? 'bodyStrong' : 'body'}
          tone={selected ? 'onAccent' : 'primary'}
          numberOfLines={scrollable ? 1 : 2}
          style={styles.label}>
          {o.label}
        </AppText>
      </Pressable>
    );
  });
  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        accessibilityLabel={label}
        // A ScrollView grows to fill a column parent by default; this one is one row high.
        style={styles.noGrow}
        contentContainerStyle={styles.row}>
        {items}
      </ScrollView>
    );
  }
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.row, styles.fixed]}>
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm },
  noGrow: { flexGrow: 0 },
  fixed: { flexDirection: 'row' },
  item: {
    minHeight: touchTarget,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.chip,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  grow: { flex: 1, paddingHorizontal: space.sm, paddingVertical: space.xs },
  label: { textAlign: 'center' },
  selected: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
});
