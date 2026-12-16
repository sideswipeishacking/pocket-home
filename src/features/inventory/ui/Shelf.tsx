/**
 * One shelf of a cupboard: the products standing on a wooden plank. The picture is one Skia
 * canvas (SpriteGrid); each product gets a pressable cell on top for touch and screen readers.
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import type { ItemRow } from '@/features/inventory/repo';
import { quantityText, stockStateLabel } from '@/features/inventory/stock-state';
import { SpriteGrid } from '@/sprites';
import { colors, space } from '@/theme';

const WOOD = '#8A5A3B';
const WOOD_DARK = '#5E3B27';
const BACK = '#3A2A2A';

type Props = {
  title: string;
  items: ItemRow[];
  width: number;
  onOpen: (itemId: string) => void;
  highlightId?: string | null;
};

export function Shelf({ title, items, width, onOpen, highlightId }: Props) {
  const cell = 56;
  const gap = space.xs;
  const inner = width - space.md * 2;
  const columns = Math.max(1, Math.floor((inner + gap) / (cell + gap)));
  const rows = Math.max(1, Math.ceil(items.length / columns));
  return (
    <View style={styles.wrap}>
      <AppText variant="caption" tone="secondary">
        {title}
      </AppText>
      <View style={[styles.back, { width }]}>
        {Array.from({ length: rows }).map((_, r) => (
          <View key={r} style={styles.row}>
            <SpriteGrid
              items={items.slice(r * columns, (r + 1) * columns).map((i) => i.product)}
              columns={columns}
              cell={cell}
              gap={gap}
            />
            <View style={[StyleSheet.absoluteFill, styles.overlay]}>
              {items.slice(r * columns, (r + 1) * columns).map((row) => {
                const short = row.item.state === 'low' || row.item.state === 'out';
                const lit = row.item.id === highlightId;
                return (
                  <Pressable
                    key={row.item.id}
                    onPress={() => onOpen(row.item.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${row.product.name}, ${quantityText(row.item.unopened, row.item.open_fraction)}, ${stockStateLabel[row.item.state]}`}
                    style={[
                      styles.cell,
                      { width: cell, height: cell, marginRight: gap },
                      lit ? styles.lit : null,
                    ]}>
                    {short ? (
                      <View
                        style={[
                          styles.flag,
                          {
                            backgroundColor:
                              row.item.state === 'out' ? colors.accent.danger : colors.accent.peach,
                          },
                        ]}>
                        <AppText variant="caption" tone="onAccent" style={styles.flagText}>
                          !
                        </AppText>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.plank} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  back: {
    backgroundColor: BACK,
    borderWidth: 4,
    borderColor: WOOD_DARK,
    borderRadius: 4,
    paddingHorizontal: space.md - 4,
    paddingTop: space.sm,
  },
  row: { marginBottom: space.xs },
  overlay: { flexDirection: 'row', paddingBottom: 10 },
  plank: {
    height: 8,
    backgroundColor: WOOD,
    borderBottomWidth: 3,
    borderBottomColor: WOOD_DARK,
    marginHorizontal: -(space.md - 4),
  },
  cell: { borderRadius: 4 },
  lit: {
    borderWidth: 3,
    borderColor: colors.accent.mint,
    backgroundColor: 'rgba(111, 227, 196, 0.18)',
  },
  flag: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 18,
    height: 18,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flagText: { fontWeight: '800' },
});
