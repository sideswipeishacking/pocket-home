import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useReduceMotion } from '@/lib/motion';
import { colors } from '@/theme';
import { shade } from '@/theme/color';

import { EASE_OUT } from './fx/motion';

/** The fill's light top edge; colours that aren't #RRGGBB keep a plain fill. */
function lighter(hex: string): string {
  try {
    return shade(hex, 0.35);
  } catch {
    return hex;
  }
}

type Props = {
  /** 0..1 (values above 1 show a full bar in the over colour). */
  value: number;
  colour?: string;
  overColour?: string;
  label: string;
  valueText: string;
  height?: number;
  /** Divide the track into this many pixel segments (e.g. 10 for an XP bar). */
  segments?: number;
  /** Fill from empty when first shown (default) or start full at the value. */
  animateIn?: boolean;
};

/**
 * Pixel bar: square ends, a light top edge on the fill, optional segment ticks. The fill slides
 * to each new value (ease-out, ~0.5 s); with reduce motion it jumps.
 */
export function ProgressBar({
  value,
  colour = colors.accent.mint,
  overColour = colors.accent.danger,
  label,
  valueText,
  height = 12,
  segments = 0,
  animateIn = true,
}: Props) {
  const reduceMotion = useReduceMotion();
  const over = value > 1;
  const target = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const progress = useSharedValue(animateIn && !reduceMotion ? 0 : target);
  const overness = useSharedValue(over ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.set(target);
      overness.set(over ? 1 : 0);
      return;
    }
    progress.set(withTiming(target, { duration: 520, easing: EASE_OUT }));
    overness.set(withTiming(over ? 1 : 0, { duration: 200 }));
  }, [target, over, reduceMotion, progress, overness]);

  // The fill is absolutely placed and childless, so animating its width re-lays out nothing else.
  const fillStyle = useAnimatedStyle(() => {
    const bg = interpolateColor(overness.get(), [0, 1], [colour, overColour]);
    return {
      width: `${progress.get() * 100}%`,
      backgroundColor: bg,
    };
  });
  const edge = lighter(over ? overColour : colour);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueText }}
      style={[styles.track, { height }]}>
      <Animated.View style={[styles.fill, { borderTopColor: edge }, fillStyle]} />
      {segments > 1
        ? Array.from({ length: segments - 1 }, (_, i) => (
            <View key={i} style={[styles.tick, { left: `${((i + 1) / segments) * 100}%` }]} />
          ))
        : null}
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
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderTopWidth: 2,
  },
  tick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: colors.bg.sunken,
    opacity: 0.85,
  },
});
