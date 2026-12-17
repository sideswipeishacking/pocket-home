import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { colors, fontFamily } from '@/theme';

export const XP_LABEL_MS = 900;
const WIDTH = 140;

/** "+10 XP" that pops, rises and fades from where it was earned. */
export function XpLabel({
  amount,
  x,
  y,
  reduceMotion,
}: {
  amount: number;
  x: number;
  y: number;
  reduceMotion: boolean;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withTiming(1, { duration: XP_LABEL_MS, easing: Easing.linear }));
  }, [t]);

  const style = useAnimatedStyle(() => {
    const v = t.get();
    const opacity = v < 0.1 ? v / 0.1 : v > 0.7 ? Math.max(0, 1 - (v - 0.7) / 0.3) : 1;
    if (reduceMotion) return { opacity };
    const eased = 1 - (1 - v) * (1 - v);
    const pop =
      v < 0.16 ? 0.7 + (v / 0.16) * 0.45 : v < 0.3 ? 1.15 - ((v - 0.16) / 0.14) * 0.15 : 1;
    return {
      opacity,
      transform: [{ translateY: Math.round((-48 * eased) / 2) * 2 }, { scale: pop }],
    };
  });

  return (
    <Animated.View style={[styles.wrap, { left: x - WIDTH / 2, top: y - 34 }, style]}>
      <Text style={styles.text} allowFontScaling={false}>{`+${amount} XP`}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', width: WIDTH, alignItems: 'center', pointerEvents: 'none' },
  text: {
    fontFamily: fontFamily.pixelBold,
    fontSize: 20,
    lineHeight: 24,
    color: colors.accent.lilac,
    textShadowColor: colors.outline,
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 0.1,
  },
});
