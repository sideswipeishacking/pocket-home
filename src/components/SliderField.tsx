/**
 * A number picked by dragging instead of typing: a chunky pixel slider that snaps to `step`, with
 * a selection haptic per step. Tapping the track jumps there; tapping the value opens a small
 * number field for an exact figure (which may go past `max` unless `strictMax`). Screen readers
 * get an adjustable control (swipe up/down to change by one step).
 *
 * Dragging runs on the UI thread; only a change of the snapped value crosses to JS.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/components/fx/prefs';
import { colors, radius, space, touchTarget } from '@/theme';
import { shade } from '@/theme/color';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';

type Props = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  /** How the value is shown (default: the number). */
  format?: (value: number) => string;
  /** Labels under the two ends (default: the formatted min and max). */
  ends?: [string, string];
  /** Typed values are kept at or below `max` too (default: they may go past it). */
  strictMax?: boolean;
  /** Track fill colour (default mint). */
  colour?: string;
  hint?: string;
  testID?: string;
};

const THUMB_W = 26;
const THUMB_H = 32;
const TRACK_H = 14;
/** Fast drags cross many steps a second: one haptic per this many ms is plenty. */
const HAPTIC_GAP_MS = 35;

function snap(value: number, min: number, max: number, step: number): number {
  'worklet';
  const clamped = Math.min(max, Math.max(min, value));
  const snapped = min + Math.round((clamped - min) / step) * step;
  // Floating steps (0.05 packs) round to the step's decimals.
  return Math.round(Math.min(max, snapped) * 1000) / 1000;
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  format = (v) => String(v),
  ends,
  strictMax = false,
  colour = colors.accent.mint,
  hint,
  testID,
}: Props) {
  const width = useSharedValue(0);
  const shown = useSharedValue(value);
  const lastHaptic = useRef(0);
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState('');
  const range = Math.max(step, max - min);

  // A change from outside (a quick amount, a reset) moves the thumb.
  useEffect(() => {
    shown.set(value);
  }, [value, shown]);

  const emit = (next: number) => {
    const now = Date.now();
    if (now - lastHaptic.current > HAPTIC_GAP_MS) {
      lastHaptic.current = now;
      haptic('selection');
    }
    onChange(next);
  };

  const pick = (x: number) => {
    'worklet';
    const w = width.get() - THUMB_W;
    if (w <= 0) return;
    const ratio = Math.min(1, Math.max(0, (x - THUMB_W / 2) / w));
    const next = snap(min + ratio * range, min, max, step);
    if (next !== shown.get()) {
      shown.set(next);
      scheduleOnRN(emit, next);
    }
  };

  const pan = usePanGesture({
    // Horizontal drags only: a vertical swipe still scrolls the sheet or screen around it.
    activeOffsetX: [-4, 4],
    failOffsetY: [-10, 10],
    hitSlop: { vertical: 8 },
    onActivate: (e) => {
      'worklet';
      pick(e.x);
    },
    onUpdate: (e) => {
      'worklet';
      pick(e.x);
    },
  });
  const tap = useTapGesture({
    hitSlop: { vertical: 8 },
    onActivate: (e) => {
      'worklet';
      pick(e.x);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);

  const thumbStyle = useAnimatedStyle(() => {
    const w = Math.max(0, width.get() - THUMB_W);
    const ratio = Math.min(1, Math.max(0, (shown.get() - min) / range));
    return { transform: [{ translateX: Math.round(ratio * w) }] };
  });
  const fillStyle = useAnimatedStyle(() => {
    const w = Math.max(0, width.get() - THUMB_W);
    const ratio = Math.min(1, Math.max(0, (shown.get() - min) / range));
    return { width: Math.round(ratio * w) + THUMB_W / 2 };
  });

  const onLayout = (e: LayoutChangeEvent) => width.set(e.nativeEvent.layout.width);

  const commitTyped = () => {
    setEditing(false);
    const n = Number(typed.replace(',', '.'));
    if (!Number.isFinite(n) || typed.trim() === '') return;
    const top = strictMax ? max : Number.POSITIVE_INFINITY;
    const next = Math.round(Math.min(top, Math.max(min, n)) * 1000) / 1000;
    if (next !== value) onChange(next);
  };

  const set = (next: number) => {
    const v = snap(next, min, max, step);
    if (v !== value) emit(v);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <AppText variant="bodyStrong" style={styles.flex} numberOfLines={2}>
          {label}
        </AppText>
        {editing ? (
          <TextInput
            autoFocus
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={commitTyped}
            onBlur={commitTyped}
            keyboardType="decimal-pad"
            returnKeyType="done"
            selectTextOnFocus
            style={styles.input}
            accessibilityLabel={`${label}, exact value`}
            testID={testID ? `${testID}-input` : undefined}
          />
        ) : (
          <Pressable
            onPress={() => {
              setTyped(String(value).replace('.', ','));
              setEditing(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${format(value)}`}
            accessibilityHint="Type an exact value"
            hitSlop={8}
            style={styles.valuePill}
            testID={testID ? `${testID}-value` : undefined}>
            <AppText variant="bodyStrong" style={{ color: colour }}>
              {format(value)}
            </AppText>
            <PixelIcon name="edit" size={12} color={colors.text.secondary} />
          </Pressable>
        )}
      </View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.area}
          onLayout={onLayout}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: value, text: format(value) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))
          }
          testID={testID}>
          <View style={styles.track}>
            <Animated.View style={[styles.fill, { backgroundColor: colour }, fillStyle]} />
          </View>
          <Animated.View style={[styles.thumb, thumbStyle]}>
            <View style={[styles.thumbBase, { backgroundColor: shade(colour, -0.5) }]} />
            <View style={styles.thumbFace}>
              <View style={styles.grip} />
              <View style={styles.grip} />
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={styles.ends}>
        <AppText variant="caption" tone="secondary">
          {ends ? ends[0] : format(min)}
        </AppText>
        {/* The hint sits between the ends; without one the gap still pushes them apart. */}
        <AppText variant="caption" tone="secondary" center style={styles.flex}>
          {hint ?? ''}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {ends ? ends[1] : format(max)}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 },
  valuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radius.chip,
    backgroundColor: colors.bg.sunken,
    borderWidth: 2,
    borderColor: colors.border.subtle,
  },
  input: {
    minWidth: 96,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.accent.cyan,
    backgroundColor: colors.bg.sunken,
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'right',
  },
  area: { height: touchTarget, justifyContent: 'center' },
  track: {
    height: TRACK_H,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.sunken,
    overflow: 'hidden',
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  thumb: {
    position: 'absolute',
    left: 0,
    top: (touchTarget - THUMB_H) / 2,
    width: THUMB_W,
    height: THUMB_H,
  },
  thumbBase: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 4,
    bottom: 0,
    borderRadius: 6,
  },
  thumbFace: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 4,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.outline,
    backgroundColor: colors.text.primary,
    flexDirection: 'row',
    gap: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grip: { width: 2, height: 10, backgroundColor: colors.border.control },
  ends: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
