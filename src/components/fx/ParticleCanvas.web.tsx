import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { colors } from '@/theme';

import { CAPACITY, STRIDE, colourIndexOf, particleState, type ParticlePool } from './particles';
import { FILL } from './motion';

const DOT = 8;
const HIDDEN = { opacity: 0, transform: [{ translateX: -40 }, { translateY: -40 }, { scale: 1 }] };

type DotProps = {
  index: number;
  pool: SharedValue<number[]>;
  clock: SharedValue<number>;
  palette: SharedValue<string[]>;
};

const Dot = memo(function Dot({ index, pool, clock, palette }: DotProps) {
  const style = useAnimatedStyle(() => {
    const out = [0, 0, 0, 0];
    const arr = pool.get();
    const base = index * STRIDE;
    if (!particleState(arr, base, clock.get(), out)) return HIDDEN;
    const [x = 0, y = 0, size = DOT, alpha = 0] = out;
    return {
      opacity: alpha,
      backgroundColor: palette.get()[colourIndexOf(arr, base)] ?? colors.accent.mint,
      transform: [{ translateX: x - DOT / 2 }, { translateY: y - DOT / 2 }, { scale: size / DOT }],
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
});

/** Web: Skia isn't loaded here, so the pool is drawn as a fixed set of absolutely placed views. */
export function ParticleCanvas({ pool, clock, palette }: ParticlePool) {
  return (
    <View style={styles.fill}>
      {Array.from({ length: CAPACITY }, (_, i) => (
        <Dot key={i} index={i} pool={pool} clock={clock} palette={palette} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...FILL, pointerEvents: 'none' },
  dot: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: DOT,
    height: DOT,
    // The same hard navy drop pixel as the native canvas.
    boxShadow: `2px 2px 0 ${colors.outline}8C`,
  },
});
