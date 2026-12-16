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
      <RoomTile kind={summary.room.kind} size={52} />
      <View style={styles.text}>
        <AppText variant="heading" tone="onAccent" numberOfLines={1}>
          {summary.room.room}
        </AppText>
        <AppText variant="caption" tone="onAccent" numberOfLines={2}>
          {detail}
        </AppText>
      </View>
      {short > 0 ? <PixelIcon name="warning" size={16} color={colors.text.onAccent} /> : null}
      <PixelIcon name="chevron" size={16} color={colors.text.onAccent} />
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
});
