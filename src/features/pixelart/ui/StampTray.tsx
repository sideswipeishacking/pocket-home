import { memo, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { AppText, Segmented } from '@/components';
import { PixelCanvas } from '@/sprites/PixelCanvas';
import { colors, radius, space } from '@/theme';

import { spriteRects, spriteSize } from '../sprite';
import { STAMPS, stampGroups, type StampDef, type StampGroup } from '../stamps';

const TILE = 76;
const ART = 52;

/** Ready-made furniture, grouped by room. Tap one to add it to the picture. */
export function StampTray({
  onAdd,
  initialGroup = 'kitchen',
}: {
  onAdd: (id: string) => void;
  initialGroup?: StampGroup;
}) {
  const [group, setGroup] = useState<StampGroup>(initialGroup);
  // Tiles stretch to fill whole rows: as many as fit at about TILE wide.
  const [tileWidth, setTileWidth] = useState(TILE);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    const columns = Math.max(3, Math.floor((w + space.sm) / (TILE + space.sm)));
    setTileWidth(Math.floor((w - space.sm * (columns - 1)) / columns));
  };
  return (
    <View style={styles.tray}>
      <Segmented
        label="Furniture for"
        options={stampGroups.map((g) => ({ value: g.id, label: g.label }))}
        value={group}
        onChange={setGroup}
        scrollable
      />
      <View style={styles.grid} onLayout={onLayout}>
        {STAMPS.filter((s) => s.group === group).map((stamp) => (
          <StampTile key={stamp.id} stamp={stamp} width={tileWidth} onAdd={onAdd} />
        ))}
      </View>
    </View>
  );
}

const StampTile = memo(function StampTile({
  stamp,
  width,
  onAdd,
}: {
  stamp: StampDef;
  width: number;
  onAdd: (id: string) => void;
}) {
  const { w, h } = spriteSize(stamp.sprite);
  const ratio = PixelRatio.get();
  const unit = Math.max(1, Math.floor((ART * ratio) / Math.max(w, h))) / ratio;
  return (
    <Pressable
      onPress={() => onAdd(stamp.id)}
      accessibilityRole="button"
      accessibilityLabel={`Add ${stamp.label.toLowerCase()}`}
      testID={`stamp-${stamp.id}`}
      style={({ pressed }) => [styles.tile, { width }, pressed ? styles.pressed : null]}>
      <View style={styles.art}>
        <PixelCanvas rects={spriteRects(stamp.sprite)} width={w} height={h} unit={unit} />
      </View>
      <AppText variant="caption" tone="secondary" numberOfLines={2} style={styles.label}>
        {stamp.label}
      </AppText>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  tray: { gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    minHeight: TILE + 30,
    alignItems: 'center',
    gap: space.xs,
    paddingTop: space.sm,
    paddingBottom: space.xs,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.raised,
  },
  pressed: { transform: [{ scale: 0.96 }], borderColor: colors.accent.mint },
  art: { height: ART + 4, alignItems: 'center', justifyContent: 'center' },
  label: { paddingHorizontal: space.xs, textAlign: 'center' },
});
