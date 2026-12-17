/**
 * A number whose digits roll to the new value (odometer style), on the UI thread: each digit is a
 * strip of 0–9 moved by a transform, so React renders once per value, not once per frame.
 * Screen readers get the plain number. With reduce motion the number just changes.
 */
import { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReduceMotion } from '@/lib/motion';
import { colors, maxFontScale, textVariants, type TextVariant } from '@/theme';

import { EASE_OUT } from './motion';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

const Digit = memo(function Digit({
  digit,
  height,
  textStyle,
  maxScale,
  start,
  reduceMotion,
  delay,
}: {
  digit: number;
  height: number;
  textStyle: StyleProp<TextStyle>;
  maxScale: number | undefined;
  start: number;
  reduceMotion: boolean;
  delay: number;
}) {
  const pos = useSharedValue(reduceMotion ? digit : start);
  useEffect(() => {
    if (reduceMotion) {
      pos.set(digit);
      return;
    }
    const timer = setTimeout(
      () => pos.set(withTiming(digit, { duration: 520, easing: EASE_OUT })),
      delay,
    );
    return () => clearTimeout(timer);
  }, [digit, reduceMotion, delay, pos]);

  const strip = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.round(pos.get() * height) }],
  }));

  return (
    <View style={{ height, overflow: 'hidden' }}>
      {/* Sizes the column: as wide as a 0 in this font. */}
      <Text style={[textStyle, styles.hidden]} maxFontSizeMultiplier={maxScale}>
        0
      </Text>
      <Animated.View style={[styles.strip, strip]}>
        {DIGITS.map((d) => (
          <View key={d} style={[styles.cell, { height }]}>
            <Text style={textStyle} maxFontSizeMultiplier={maxScale}>
              {d}
            </Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
});

type Props = {
  value: number;
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  /** Roll up from zero when first shown (default) or start at the value. */
  fromZero?: boolean;
  /** What screen readers hear; default the number. */
  accessibilityLabel?: string;
};

export function CountUp({
  value,
  variant = 'numeric',
  color = colors.text.primary,
  style,
  fromZero = true,
  accessibilityLabel,
}: Props) {
  const reduceMotion = useReduceMotion();
  const n = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  const digits = String(n).split('').map(Number);
  const [height, setHeight] = useState(0);
  const textStyle: StyleProp<TextStyle> = [
    textVariants[variant],
    { color, fontVariant: ['tabular-nums'] },
    style,
  ];
  const maxScale = maxFontScale[variant];

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? String(n)}
      style={styles.row}>
      {height === 0 ? (
        // First layout: plain text, measured once for the strip cell height.
        <Text
          style={textStyle}
          maxFontSizeMultiplier={maxScale}
          onLayout={(e) => setHeight(Math.ceil(e.nativeEvent.layout.height))}>
          {String(n)}
        </Text>
      ) : (
        digits.map((d, i) => (
          <Digit
            // Keyed from the right, so the ones column stays the ones column as numbers grow.
            key={digits.length - i}
            digit={d}
            height={height}
            textStyle={textStyle}
            maxScale={maxScale}
            start={fromZero ? 0 : d}
            reduceMotion={reduceMotion}
            delay={(digits.length - 1 - i) * 40}
          />
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  hidden: { opacity: 0 },
  strip: { position: 'absolute', left: 0, right: 0, top: 0 },
  cell: { alignItems: 'center', justifyContent: 'center' },
});
