import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, space, touchTarget } from '@/theme';
import { shade } from '@/theme/color';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: PixelIconName;
  loading?: boolean;
  disabled?: boolean;
  /** Spoken after the label, e.g. what happens next. */
  accessibilityHint?: string;
  fullWidth?: boolean;
  testID?: string;
};

const fills: Record<Variant, { bg: string; fg: string; edge: string; border: string }> = {
  primary: {
    bg: colors.accent.cyan,
    fg: colors.text.onAccent,
    edge: shade(colors.accent.cyan, -0.35),
    border: colors.accent.cyan,
  },
  secondary: {
    bg: colors.bg.raised,
    fg: colors.text.primary,
    // Same as the outline so the 3:1 control border stays unbroken; only thicker at the bottom.
    edge: colors.border.control,
    border: colors.border.control,
  },
  ghost: {
    bg: 'transparent',
    fg: colors.accent.cyan,
    edge: 'transparent',
    border: 'transparent',
  },
  danger: {
    bg: colors.accent.danger,
    fg: colors.text.onAccent,
    edge: shade(colors.accent.danger, -0.35),
    border: colors.accent.danger,
  },
};

/** Pixel-style button: flat face with a solid bottom edge that sinks when pressed. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  accessibilityHint,
  fullWidth = true,
  testID,
}: Props) {
  const fill = fills[variant];
  const inactive = disabled || loading;

  const handlePress = () => {
    if (inactive) return;
    if (variant === 'primary' || variant === 'danger') {
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
    }
    onPress();
  };

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={inactive}
      aria-busy={loading}
      hitSlop={variant === 'ghost' ? 4 : 0}
      style={fullWidth ? styles.fullWidth : styles.inline}>
      {({ pressed }) => (
        <View
          style={[
            styles.face,
            {
              backgroundColor: fill.bg,
              borderColor: fill.border,
              borderBottomColor: variant === 'ghost' ? 'transparent' : fill.edge,
              borderBottomWidth: pressed && !inactive ? 1 : 4,
              marginTop: pressed && !inactive ? 3 : 0,
              opacity: disabled && !loading ? 0.5 : 1,
            },
          ]}>
          {loading ? (
            <ActivityIndicator color={fill.fg} accessibilityElementsHidden />
          ) : icon ? (
            <PixelIcon name={icon} size={18} color={fill.fg} />
          ) : null}
          <AppText variant="bodyStrong" style={{ color: fill.fg }} numberOfLines={2}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fullWidth: { alignSelf: 'stretch' },
  inline: { alignSelf: 'flex-start' },
  face: {
    minHeight: touchTarget + 4,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    borderRadius: radius.chip,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
});
