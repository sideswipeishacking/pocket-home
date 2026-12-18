/**
 * The "done" control: a chunky pixel power-up block instead of a plain check box. Untouched it is
 * a raised navy block with a faint star; a tap squashes it into its base, it pops back as a
 * coloured block, the star spins in, a shine sweeps across, a shock ring and a pixel burst fly
 * out, with success haptic, sound and an optional "+N XP". Un-ticking is quiet (soft sound, light
 * haptic). With reduce motion only the colours change.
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
import { shade } from '@/theme/color';

import { PixelIcon } from '../PixelIcon';
import type { PixelIconName } from '../pixelIcons';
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
  /** Block edge in points (the touch target stays at least 44/48). */
  size?: number;
  /** Glyph on the block (default a star; shopping uses the cart). */
  glyph?: PixelIconName;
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
  size = 28,
  glyph = 'star',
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
  /** 0 = raised, 1 = pushed into its base. */
  const press = useSharedValue(0);
  /** Shine sweep across the face, 0 -> 1 after a tick. */
  const shine = useSharedValue(1);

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
    press.set(withTiming(1, { duration: 80, easing: EASE_OUT }));
    sx.set(withTiming(1.08, { duration: 90, easing: EASE_OUT }));
    sy.set(withTiming(0.9, { duration: 90, easing: EASE_OUT }));
  };
  const pressOut = () => {
    if (reduceMotion) return;
    press.set(withSpring(0, POP_SPRING));
    sx.set(withSpring(1, SETTLE_SPRING));
    sy.set(withSpring(1, SETTLE_SPRING));
  };

  const onPress = () => {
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
        tick.set(withSequence(withTiming(0, { duration: 0 }), withSpring(1, POP_SPRING)));
        shine.set(
          withSequence(
            withTiming(0, { duration: 0 }),
            withTiming(1, { duration: 520, easing: EASE_OUT }),
          ),
        );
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

  const face = colour;
  const faceEdge = shade(colour, -0.3);
  const faceBase = shade(colour, -0.5);
  const radius = Math.round(size / 5);

  const faceStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fill.get(), [0, 1], [colors.bg.raised, face]),
    borderColor: interpolateColor(fill.get(), [0, 1], [colors.border.control, faceEdge]),
    transform: [{ translateY: press.get() * DEPTH }, { scaleX: sx.get() }, { scaleY: sy.get() }],
  }));
  const baseStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fill.get(), [0, 1], [colors.outline, faceBase]),
  }));
  const glyphStyle = useAnimatedStyle(() => {
    const t = tick.get();
    return {
      // Faint star while waiting, full and spun in once done.
      opacity: 0.28 + 0.72 * Math.min(1, Math.max(0, t)),
      transform: reduceMotion
        ? []
        : [{ rotate: `${(1 - t) * -200}deg` }, { scale: 0.7 + 0.3 * Math.max(0, t) }],
    };
  });
  const shineStyle = useAnimatedStyle(() => {
    const s = shine.get();
    return {
      opacity: s >= 1 ? 0 : 0.7,
      transform: [{ translateX: -size + s * size * 2 }, { rotate: '20deg' }],
    };
  });
  const ringStyle = useAnimatedStyle(() => {
    const r = ring.get();
    return {
      opacity: r >= 1 ? 0 : 0.9 * (1 - r),
      transform: [{ scale: 1 + r * 0.9 }],
    };
  });

  const box = (
    <View ref={boxRef} style={{ width: size, height: size + DEPTH }} collapsable={false}>
      {reduceMotion ? null : (
        <Animated.View
          style={[
            styles.ring,
            { borderColor: colour, borderRadius: radius, height: size, top: DEPTH / 2 },
            ringStyle,
          ]}
        />
      )}
      <Animated.View
        style={[styles.base, { width: size, height: size, borderRadius: radius }, baseStyle]}
      />
      <Animated.View
        style={[styles.face, { width: size, height: size, borderRadius: radius }, faceStyle]}>
        <Animated.View style={glyphStyle}>
          <PixelIcon
            name={glyph}
            size={size >= 26 ? 16 : 12}
            color={shown ? colors.text.onAccent : colors.text.secondary}
          />
        </Animated.View>
        {reduceMotion ? null : (
          <Animated.View style={[styles.shine, { height: size * 2, top: -size / 2 }, shineStyle]} />
        )}
        <View style={styles.gloss} />
      </Animated.View>
    </View>
  );

  const label = typeof children === 'function' ? children(shown) : children;

  return (
    <Pressable
      onPress={onPress}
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

/** Height of the block's base: the face sits on it and is pushed into it on press. */
const DEPTH = 4;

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
    // The block sits where it would in a 44/48 target, so rows with and without labels line up.
    paddingLeft: 8,
  },
  base: {
    position: 'absolute',
    left: 0,
    top: DEPTH,
  },
  face: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shine: {
    position: 'absolute',
    width: 6,
    backgroundColor: '#FFFFFF',
    pointerEvents: 'none',
  },
  /** One light pixel in the top-left corner: the block reads as lit from above. */
  gloss: {
    position: 'absolute',
    top: 2,
    left: 2,
    width: 3,
    height: 3,
    backgroundColor: '#FFFFFF',
    opacity: 0.45,
    pointerEvents: 'none',
  },
  ring: {
    ...FILL,
    borderWidth: 2,
    pointerEvents: 'none',
  },
});
