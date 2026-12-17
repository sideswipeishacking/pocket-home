import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon } from '@/components';
import type { RoomSummary } from '@/features/inventory/repo';
import { artFor, useCustomArt } from '@/features/pixelart/repo';
import { ArtView } from '@/features/pixelart/ui/ArtView';
import { colors, radius, space } from '@/theme';
import { shade } from '@/theme/color';

/** The room's picture, as a small window into it. */
const ART_WIDTH = 72;

const palette = [colors.accent.cyan, colors.accent.lilac, colors.accent.peach, colors.accent.mint];

export function RoomCard({
  summary,
  index,
  onPress,
}: {
  summary: RoomSummary;
  index: number;
  onPress: () => void;
}) {
  const fill = palette[index % palette.length]!;
  const custom = useCustomArt(summary.room.id);
  const art = useMemo(() => artFor(summary.room, custom), [summary.room, custom]);
  const short = summary.lowCount + summary.outCount;
  const detail = [
    `${summary.itemCount} ${summary.itemCount === 1 ? 'item' : 'items'}`,
    summary.outCount ? `${summary.outCount} out` : null,
    summary.lowCount ? `${summary.lowCount} low` : null,
    summary.uncounted ? `${summary.uncounted} not counted` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${summary.room.room}, ${detail}`}
      testID={`room-card-${summary.room.room}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: fill, borderBottomColor: shade(fill, -0.35) },
        pressed ? styles.pressed : null,
      ]}>
      {/* Two cards share a phone's width, so the picture sits above the name and the name
          gets the card's full width (it may wrap between words rather than cut). */}
      <View style={styles.text}>
        <View style={[styles.art, { borderColor: shade(fill, -0.35) }]}>
          <ArtView art={art} width={ART_WIDTH} />
        </View>
        <AppText variant="heading" tone="onAccent" numberOfLines={2}>
          {summary.room.room}
        </AppText>
        <View style={styles.detail}>
          {short > 0 ? <PixelIcon name="warning" size={12} color={colors.text.onAccent} /> : null}
          <AppText variant="caption" tone="onAccent" numberOfLines={2} style={styles.text}>
            {detail}
          </AppText>
        </View>
      </View>
      <PixelIcon name="chevron" size={12} color={colors.text.onAccent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderBottomWidth: 4,
    minHeight: 76,
  },
  pressed: { borderBottomWidth: 1, marginTop: 3 },
  text: { flex: 1, gap: 2 },
  art: {
    alignSelf: 'flex-start',
    marginBottom: space.xs,
    borderWidth: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  detail: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
