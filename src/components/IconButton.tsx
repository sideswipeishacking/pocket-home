import { Pressable, StyleSheet } from 'react-native';

import { colors, radius, touchTarget } from '@/theme';

import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

type Props = {
  icon: PixelIconName;
  /** Required: icon-only controls must say what they do. */
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
};

export function IconButton({ icon, accessibilityLabel, onPress, testID }: Props) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}>
      <PixelIcon name={icon} size={24} color={colors.text.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.chip,
  },
  pressed: { backgroundColor: colors.bg.raised },
});
