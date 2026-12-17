import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { EASE_OUT, POP_SPRING } from './motion';

type From = 'pop' | 'right' | 'up';

/**
 * Animates its children in once, on mount: 'pop' (scale 0.92 → 1 with a little overshoot),
 * 'right' (slides 24 pt in from the right) or 'up' (rises 10 pt). Remount it (key) to play again.
 * Reduce motion: a short fade only. Works the same on native and web.
 */
export function Appear({
  children,
  from = 'up',
  delay = 0,
  reduceMotion,
  style,
}: {
  children: ReactNode;
  from?: From;
  delay?: number;
  reduceMotion: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useSharedValue(0);
  const o = useSharedValue(0);
  useEffect(() => {
    o.set(withDelay(delay, withTiming(1, { duration: reduceMotion ? 160 : 140 })));
    if (reduceMotion) t.set(1);
    else if (from === 'pop') t.set(withDelay(delay, withSpring(1, POP_SPRING)));
    else t.set(withDelay(delay, withTiming(1, { duration: 260, easing: EASE_OUT })));
    // Plays once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animated = useAnimatedStyle(() => {
    const v = t.get();
    if (reduceMotion) return { opacity: o.get() };
    if (from === 'pop') return { opacity: o.get(), transform: [{ scale: 0.92 + 0.08 * v }] };
    if (from === 'right') return { opacity: o.get(), transform: [{ translateX: (1 - v) * 24 }] };
    return { opacity: o.get(), transform: [{ translateY: (1 - v) * 10 }] };
  });

  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}
