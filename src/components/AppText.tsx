import { Text, type TextProps } from 'react-native';

import { colors, maxFontScale, textVariants, type TextVariant } from '@/theme';

type TextTone = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'danger' | 'onAccent';

const toneColor: Record<TextTone, string> = {
  primary: colors.text.primary,
  secondary: colors.text.secondary,
  success: colors.accent.mint,
  info: colors.accent.cyan,
  warning: colors.accent.peach,
  danger: colors.accent.danger,
  onAccent: colors.text.onAccent,
};

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  tone?: TextTone;
  center?: boolean;
};

export function AppText({
  variant = 'body',
  tone = 'primary',
  center = false,
  style,
  maxFontSizeMultiplier,
  accessibilityRole,
  ...rest
}: AppTextProps) {
  const isHeading = variant === 'display' || variant === 'title' || variant === 'heading';
  return (
    <Text
      {...rest}
      accessibilityRole={accessibilityRole ?? (isHeading ? 'header' : undefined)}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? maxFontScale[variant]}
      style={[
        textVariants[variant],
        { color: toneColor[tone] },
        center ? { textAlign: 'center' } : null,
        style,
      ]}
    />
  );
}
