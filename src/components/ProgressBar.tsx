import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

type Props = {
  /** 0..1 (values above 1 show a full bar in the over colour). */
  value: number;
  colour?: string;
  overColour?: string;
  label: string;
  valueText: string;
  height?: number;
};

/** Pixel bar: square ends, segmented track. */
export function ProgressBar({
  value,
  colour = colors.accent.mint,
  overColour = colors.accent.danger,
  label,
  valueText,
  height = 12,
}: Props) {
  const over = value > 1;
  const width = `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` as const;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueText }}
      style={[styles.track, { height }]}>
      <View style={[styles.fill, { width, backgroundColor: over ? overColour : colour }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: colors.bg.sunken,
    borderWidth: 2,
    borderColor: colors.border.subtle,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: { height: '100%' },
});
