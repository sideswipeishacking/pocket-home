/**
 * A check box that celebrates: squash on press, a springy pop and a shock ring when ticked,
 * pixel burst + success haptic + sound + optional "+N XP" from the box. Un-ticking is quiet
 * (soft sound, light haptic). With reduce motion only the colours change.
 *
 * The checked state flips on the tap itself (accessibilityState included), before the write
 * behind `onChange` comes back; the `checked` prop takes over again as soon as it changes.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useReduceMotion } from '@/lib/motion';
import { colors, touchTarget } from '@/theme';

import { PixelIcon } from '../PixelIcon';
import { fx } from './fx';
import { FILL, EASE_OUT, POP_SPRING, SETTLE_SPRING } from './motion';

type Props = {
  checked: boolean;
  onChange: (next: boolean) => unknown;
  accessibilityLabel: string;
  accessibilityHint?: string;
  testID?: string;
  /** Fill and burst colour (default mint). */
  colour?: string;
  /** XP to float up when ticked; leave out for none. */
  xp?: number | null;
  /** Box edge in points (the touch target stays at least 44/48). */
  size?: number;
  /**
   * A label next to the box: the whole row becomes the touch target. A function gets the
   * checked state as shown (already flipped on tap).
   */
  children?: ReactNode | ((checked: boolean) => ReactNode);
  /** Style of the pressable row (only with children). */
  style?: StyleProp<ViewStyle>;
};

export function AnimatedCheck({
  checked,
  onChange,
  accessibilityLabel,
  accessibilityHint,
  testID,
  colour = colors.accent.mint,
  xp,
  size = 26,
  children,
  style,
}: Props) {
  const reduceMotion = useReduceMotion();
  // The tapped value, valid only while the prop still has the value it had at the tap.
  const [pending, setPending] = useState<{ value: boolean; base: boolean } | null>(null);
  const shown = pending && pending.base === checked ? pending.value : checked;
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boxRef = useRef<HostInstance>(null);
  const tapped = useRef(false);

  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const fill = useSharedValue(shown ? 1 : 0);
  const tick = useSharedValue(shown ? 1 : 0);
  const ring = useSharedValue(1);

  useEffect(() => {
    fill.set(withTiming(shown ? 1 : 0, { duration: 160, easing: EASE_OUT }));
    // A tap animates the tick itself (press, below); a change from elsewhere just fades.
    if (tapped.current) {
      tapped.current = false;
      return;
    }
    tick.set(withTiming(shown ? 1 : 0, { duration: 160 }));
  }, [shown, fill, tick]);

  useEffect(
    () => () => {
      if (clearTimer.current) clearTimeout(clearTimer.current);
    },
    [],
  );

  const pressIn = () => {
    if (reduceMotion) return;
    sx.set(withTiming(1.12, { duration: 90, easing: EASE_OUT }));
    sy.set(withTiming(0.84, { duration: 90, easing: EASE_OUT }));
  };
  const pressOut = () => {
    if (reduceMotion) return;
    sx.set(withSpring(1, SETTLE_SPRING));
    sy.set(withSpring(1, SETTLE_SPRING));
  };

  const press = () => {
    const next = !shown;
    tapped.current = true;
    setPending({ value: next, base: checked });
    if (clearTimer.current) clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => setPending(null), 4000);

    if (next) {
      fx.success();
      if (reduceMotion) tick.set(withTiming(1, { duration: 160 }));
      else {
        sx.set(withSequence(withTiming(0.86, { duration: 70 }), withSpring(1, POP_SPRING)));
        sy.set(withSequence(withTiming(1.2, { duration: 70 }), withSpring(1, POP_SPRING)));
        tick.set(withSequence(withTiming(0.4, { duration: 0 }), withSpring(1, POP_SPRING)));
        ring.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withTiming(1, { duration: 420, easing: EASE_OUT }),
          ),
        );
      }
      void fx.centreOf(boxRef).then((c) => {
        if (c) fx.burst(c.x, c.y, colour);
        if (xp) fx.xp(xp, c?.x, c ? c.y - 6 : undefined);
      });
    } else {
      fx.undo();
      tick.set(withTiming(0, { duration: 120 }));
      if (!reduceMotion) {
        sx.set(withSequence(withTiming(0.9, { duration: 70 }), withSpring(1, SETTLE_SPRING)));
        sy.set(withSequence(withTiming(0.9, { duration: 70 }), withSpring(1, SETTLE_SPRING)));
      }
    }
    void Promise.resolve()
      .then(() => onChange(next))
      .catch(() => setPending(null));
  };

  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fill.get(), [0, 1], [colors.bg.sunken, colour]),
    borderColor: interpolateColor(fill.get(), [0, 1], [colors.border.control, colour]),
    transform: [{ scaleX: sx.get() }, { scaleY: sy.get() }],
  }));
  const tickStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, tick.get() * 1.5),
    transform: [{ scale: reduceMotion ? 1 : Math.max(0, tick.get()) }],
  }));
  const ringStyle = useAnimatedStyle(() => {
    const r = ring.get();
    return {
      opacity: r >= 1 ? 0 : 0.9 * (1 - r),
      transform: [{ scale: 1 + r * 0.9 }],
    };
  });

  const box = (
    <View ref={boxRef} style={{ width: size, height: size }} collapsable={false}>
      {reduceMotion ? null : (
        <Animated.View
          style={[styles.ring, { borderColor: colour, borderRadius: size / 5 }, ringStyle]}
        />
      )}
      <Animated.View
        style={[
          styles.box,
          { width: size, height: size, borderRadius: Math.round(size / 6) },
          boxStyle,
        ]}>
        <Animated.View style={tickStyle}>
          <PixelIcon name="check" size={16} color={colors.text.onAccent} />
        </Animated.View>
      </Animated.View>
    </View>
  );

  const label = typeof children === 'function' ? children(shown) : children;

  return (
    <Pressable
      onPress={press}
      onPressIn={pressIn}
      onPressOut={pressOut}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: shown }}
      // The web build reads only aria-* for this.
      aria-checked={shown}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      pressRetentionOffset={12}
      style={label ? [styles.row, style] : styles.target}
      testID={testID}>
      {box}
      {label}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: touchTarget,
    // The box sits where it would in a 44/48 target, so rows with and without labels line up.
    paddingLeft: 9,
  },
  box: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    // Pixel drop edge under the box.
    borderBottomWidth: 3,
  },
  ring: {
    ...FILL,
    borderWidth: 2,
    pointerEvents: 'none',
  },
});
