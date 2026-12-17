/**
 * Today's progress as a ring of pixel blocks. Blocks light up one after another as the fill
 * grows (the block being filled swells a little), and a light runs once around the ring when
 * everything is done. All on the UI thread; with reduce motion the blocks just change colour.
 */
import { memo, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { FILL, EASE_OUT } from '@/components/fx/motion';
import { colors } from '@/theme';

const BLOCKS = 20;
const BLOCK = 8;

const Block = memo(function Block({
  index,
  x,
  y,
  progress,
  sweep,
  colour,
  reduceMotion,
}: {
  index: number;
  x: number;
  y: number;
  progress: SharedValue<number>;
  sweep: SharedValue<number>;
  colour: string;
  reduceMotion: boolean;
}) {
  const style = useAnimatedStyle(() => {
    const lit = Math.min(1, Math.max(0, progress.get() * BLOCKS - index));
    const s = sweep.get();
    const flash =
      s <= 0 || s >= 1 ? 0 : Math.max(0, 1 - Math.abs(s * (BLOCKS + 4) - 2 - index) / 2);
    const base = interpolateColor(lit, [0, 1], [colors.border.subtle, colour]);
    return {
      backgroundColor:
        flash > 0 ? interpolateColor(flash, [0, 1], [base, colors.text.primary]) : base,
      transform: [{ scale: reduceMotion ? 1 : 1 + lit * (1 - lit) + flash * 0.3 }],
    };
  });
  return <Animated.View style={[styles.block, { left: x, top: y }, style]} />;
});

type Props = {
  /** 0..1 */
  value: number;
  size?: number;
  colour?: string;
  /** Run the light around once (when everything just got done). */
  celebrate?: boolean;
  reduceMotion: boolean;
  /** Shown in the middle. */
  children?: ReactNode;
  accessibilityLabel: string;
};

export function ProgressRing({
  value,
  size = 108,
  colour = colors.accent.mint,
  celebrate = false,
  reduceMotion,
  children,
  accessibilityLabel,
}: Props) {
  const target = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const progress = useSharedValue(reduceMotion ? target : 0);
  const sweep = useSharedValue(0);
  const celebrated = useRef(celebrate);

  useEffect(() => {
    progress.set(reduceMotion ? target : withTiming(target, { duration: 650, easing: EASE_OUT }));
  }, [target, reduceMotion, progress]);

  useEffect(() => {
    const start = celebrate && !celebrated.current;
    celebrated.current = celebrate;
    if (!start || reduceMotion) return;
    sweep.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 750 })));
  }, [celebrate, reduceMotion, sweep]);

  const centre = size / 2;
  const r = centre - BLOCK / 2 - 4;
  const blocks = Array.from({ length: BLOCKS }, (_, i) => {
    const angle = -Math.PI / 2 + (i / BLOCKS) * Math.PI * 2;
    // Whole even points keep the blocks on the pixel grid.
    const x = Math.round((centre + r * Math.cos(angle) - BLOCK / 2) / 2) * 2;
    const y = Math.round((centre + r * Math.sin(angle) - BLOCK / 2) / 2) * 2;
    return { i, x, y };
  });

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(target * 100) }}
      style={{ width: size, height: size }}>
      {blocks.map((b) => (
        <Block
          key={b.i}
          index={b.i}
          x={b.x}
          y={b.y}
          progress={progress}
          sweep={sweep}
          colour={colour}
          reduceMotion={reduceMotion}
        />
      ))}
      <View
        style={styles.centre}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { position: 'absolute', width: BLOCK, height: BLOCK },
  centre: {
    ...FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
