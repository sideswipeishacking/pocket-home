import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, space, touchTarget } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';

type Props = {
  title: string;
  subtitle?: string | null;
  /** Left visual: sprite, room tile, checkbox… */
  leading?: ReactNode;
  /** Right side: value, badge, button. */
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  dim?: boolean;
};

export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  onLongPress,
  chevron = !!onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
  dim = false,
}: Props) {
  const body = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={2} style={dim ? styles.dim : null}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {chevron ? <PixelIcon name="chevron" size={16} color={colors.text.secondary} /> : null}
    </>
  );
  if (!onPress && !onLongPress) {
    return (
      <View
        style={styles.row}
        testID={testID}
        accessible={!!accessibilityLabel}
        accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  pressed: { opacity: 0.7 },
  leading: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  trailing: { alignItems: 'flex-end', gap: 2 },
  dim: { opacity: 0.6, textDecorationLine: 'line-through' },
});
