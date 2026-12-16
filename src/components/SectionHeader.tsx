import { Pressable, StyleSheet, View } from 'react-native';

import { colors, space, touchTarget } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

type Props = {
  title: string;
  icon?: PixelIconName;
  iconColour?: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
};

export function SectionHeader({
  title,
  icon,
  iconColour = colors.accent.peach,
  detail,
  action,
}: Props) {
  return (
    <View style={styles.row}>
      {icon ? <PixelIcon name={icon} size={18} color={iconColour} /> : null}
      <AppText variant="heading" style={styles.title}>
        {title}
      </AppText>
      {detail ? (
        <AppText variant="caption" tone="secondary">
          {detail}
        </AppText>
      ) : null}
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          hitSlop={8}
          style={styles.action}>
          <AppText variant="bodyStrong" tone="info">
            {action.label}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
  action: {
    minHeight: touchTarget,
    minWidth: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
});
