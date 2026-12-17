import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, radius, space, touchTarget } from '@/theme';
import { shade } from '@/theme/color';

import { AppText } from './AppText';
import { EASE_OUT } from './fx/motion';
import { haptic, useFxReduceMotion } from './fx/prefs';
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
  /** 'large' for the one main action of a card (taller, bigger label). */
  size?: 'regular' | 'large';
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

const PRESSED_SCALE = 0.96;

/**
 * Pixel-style button: flat face with a solid bottom edge that sinks when pressed, a quick squish
 * on touch (springing back on release) and a light haptic when it fires.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  accessibilityHint,
  fullWidth = true,
  size = 'regular',
  testID,
}: Props) {
  const fill = fills[variant];
  const inactive = disabled || loading;
  const reduceMotion = useFxReduceMotion();
  const scale = useSharedValue(1);
  const large = size === 'large';

  const squish = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const handlePress = () => {
    if (inactive) return;
    haptic('light');
    onPress();
  };

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      onPressIn={() => {
        if (!inactive && !reduceMotion)
          scale.set(withTiming(PRESSED_SCALE, { duration: 100, easing: EASE_OUT }));
      }}
      onPressOut={() => {
        if (!reduceMotion) scale.set(withSpring(1, { duration: 260, dampingRatio: 0.5 }));
      }}
      pressRetentionOffset={12}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={inactive}
      aria-busy={loading}
      hitSlop={variant === 'ghost' ? 4 : 0}
      style={fullWidth ? styles.fullWidth : styles.inline}>
      {({ pressed }) => (
        <Animated.View style={squish}>
          <View
            style={[
              styles.face,
              large ? styles.large : null,
              {
                backgroundColor: fill.bg,
                borderColor: fill.border,
                borderBottomColor: variant === 'ghost' ? 'transparent' : fill.edge,
                borderBottomWidth: pressed && !inactive ? 1 : large ? 5 : 4,
                marginTop: pressed && !inactive ? (large ? 4 : 3) : 0,
                opacity: disabled && !loading ? 0.5 : 1,
              },
            ]}>
            {loading ? (
              <ActivityIndicator color={fill.fg} accessibilityElementsHidden />
            ) : icon ? (
              <PixelIcon name={icon} size={large ? 24 : 18} color={fill.fg} />
            ) : null}
            <AppText
              variant={large ? 'heading' : 'bodyStrong'}
              // Heading size only: the label is part of the button, not a heading.
              accessibilityRole="text"
              style={{ color: fill.fg }}
              numberOfLines={2}>
              {label}
            </AppText>
          </View>
        </Animated.View>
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
  large: { minHeight: touchTarget + 16, paddingVertical: space.lg, gap: space.md },
});
