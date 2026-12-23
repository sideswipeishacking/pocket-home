/**
 * Small controls for the art editor: a square tool button, colour swatches and a stepped
 * pixel slider (tap a step, drag along it, or use the − / + buttons and screen reader actions).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText, PixelIcon } from '@/components';
import { haptic } from '@/components/fx/prefs';
import type { PixelIconName } from '@/components/pixelIcons';
import { colors, radius, space, touchTarget } from '@/theme';

export function ToolButton({
  icon,
  label,
  onPress,
  disabled = false,
  active = false,
  rotate = 0,
  showLabel = true,
  testID,
}: {
  icon: PixelIconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  /** Degrees, to point the chevron up or down. */
  rotate?: number;
  showLabel?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => [
        styles.tool,
        showLabel ? styles.toolWide : null,
        active ? styles.toolActive : null,
        pressed ? styles.toolPressed : null,
        disabled ? styles.disabled : null,
      ]}>
      <View style={rotate ? { transform: [{ rotate: `${rotate}deg` }] } : null}>
        <PixelIcon
          name={icon}
          size={18}
          color={active ? colors.text.onAccent : colors.text.primary}
        />
      </View>
      {showLabel ? (
        <AppText variant="caption" tone={active ? 'onAccent' : 'primary'} style={styles.toolText}>
          {label}
        </AppText>
      ) : null}
    </Pressable>
  );
}

export function Swatches({
  colours,
  value,
  onChange,
  label,
  names,
}: {
  colours: readonly string[];
  value: string | undefined;
  onChange: (colour: string) => void;
  label: string;
  /** Spoken names for the colours, by hex; the hex is read out when one is missing. */
  names?: Readonly<Record<string, string>>;
}) {
  return (
    <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {colours.map((c) => {
        const selected = value?.toUpperCase() === c.toUpperCase();
        return (
          <Pressable
            key={c}
            onPress={() => onChange(c)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${label} ${names?.[c] ?? c}`}
            hitSlop={2}
            style={({ pressed }) => [
              styles.swatch,
              { backgroundColor: c },
              selected ? styles.swatchSelected : null,
              pressed ? styles.toolPressed : null,
            ]}>
            {selected ? <PixelIcon name="check" size={14} color={colors.outline} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A stepped slider over whole values `min..max`. */
export function PixelSlider({
  label,
  value,
  min,
  max,
  onChange,
  format = (v) => String(v),
  testID,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  testID?: string;
}) {
  const steps = max - min + 1;
  const [trackWidth, setTrackWidth] = useState(0);
  const width = useSharedValue(0);
  const last = useSharedValue(value);
  const set = (v: number) => {
    const next = Math.min(max, Math.max(min, v));
    if (next === value) return;
    haptic('selection');
    onChange(next);
  };
  const pick = (x: number) => {
    'worklet';
    const w = width.get();
    if (w <= 0) return;
    const step = Math.min(steps - 1, Math.max(0, Math.floor((x / w) * steps)));
    if (step + min !== last.get()) {
      last.set(step + min);
      scheduleOnRN(set, step + min);
    }
  };
  const pan = usePanGesture({
    minDistance: 0,
    hitSlop: { vertical: 10 },
    onBegin: (e) => {
      'worklet';
      last.set(value);
      pick(e.x);
    },
    onUpdate: (e) => {
      'worklet';
      pick(e.x);
    },
  });
  const onLayout = (e: LayoutChangeEvent) => {
    width.set(e.nativeEvent.layout.width);
    setTrackWidth(e.nativeEvent.layout.width);
  };
  return (
    <View
      style={styles.slider}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        set(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))
      }
      testID={testID}>
      <View style={styles.sliderHead}>
        <AppText variant="bodyStrong">{label}</AppText>
        <AppText tone="secondary">{format(value)}</AppText>
      </View>
      <View style={styles.sliderRow}>
        <ToolButton
          icon="minus"
          label={`Less ${label.toLowerCase()}`}
          showLabel={false}
          onPress={() => set(value - 1)}
          disabled={value <= min}
        />
        <GestureDetector gesture={pan}>
          <View style={styles.track} onLayout={onLayout}>
            {Array.from({ length: steps }, (_, i) => (
              <View
                key={i}
                style={[
                  styles.step,
                  { width: trackWidth > 0 ? (trackWidth - (steps - 1) * 3) / steps : 0 },
                  i + min <= value ? styles.stepOn : null,
                  i + min === value ? styles.stepThumb : null,
                ]}
              />
            ))}
          </View>
        </GestureDetector>
        <ToolButton
          icon="plus"
          label={`More ${label.toLowerCase()}`}
          showLabel={false}
          onPress={() => set(value + 1)}
          disabled={value >= max}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tool: {
    minWidth: touchTarget,
    height: touchTarget,
    paddingHorizontal: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.raised,
  },
  toolWide: { paddingHorizontal: space.md },
  toolActive: { backgroundColor: colors.accent.cyan, borderColor: colors.accent.cyan },
  toolPressed: { transform: [{ scale: 0.96 }] },
  toolText: { fontWeight: '600' },
  disabled: { opacity: 0.4 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchSelected: { borderWidth: 3, borderColor: colors.text.primary },
  slider: { gap: space.xs },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: {
    flex: 1,
    height: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  step: {
    height: 18,
    borderRadius: 2,
    backgroundColor: colors.bg.sunken,
    borderWidth: 2,
    borderColor: colors.border.subtle,
  },
  stepOn: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
  stepThumb: { height: 30, borderColor: colors.text.primary },
});
