import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon } from '@/components';
import type { RoomSummary } from '@/features/inventory/repo';
import { RoomTile } from '@/sprites';
import { colors, radius, space } from '@/theme';
import { shade } from '@/theme/color';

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
      <RoomTile kind={summary.room.kind} size={44} />
      {/* Two cards share a phone's width: the name gets the room, and may wrap rather than cut. */}
      <View style={styles.text}>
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
  text: { flex: 1 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
