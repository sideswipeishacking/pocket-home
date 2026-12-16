import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, space, touchTarget } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';

type Props = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** How the value is shown and spoken, e.g. "Half full". */
  format?: (value: number) => string;
  testID?: string;
};

export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  format,
  testID,
}: Props) {
  const text = format ? format(value) : String(value);
  const set = (next: number) =>
    onChange(Math.min(max, Math.max(min, Math.round(next * 100) / 100)));
  return (
    <View style={styles.wrap}>
      <AppText variant="bodyStrong">{label}</AppText>
      <View
        style={styles.row}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))
        }
        testID={testID}>
        <Pressable
          onPress={() => set(value - step)}
          disabled={value <= min}
          accessibilityLabel={`Less ${label.toLowerCase()}`}
          style={[styles.button, value <= min ? styles.disabled : null]}
          testID={testID ? `${testID}-minus` : undefined}>
          <PixelIcon name="minus" size={18} color={colors.text.primary} />
        </Pressable>
        <AppText variant="bodyStrong" center style={styles.value}>
          {text}
        </AppText>
        <Pressable
          onPress={() => set(value + step)}
          disabled={value >= max}
          accessibilityLabel={`More ${label.toLowerCase()}`}
          style={[styles.button, value >= max ? styles.disabled : null]}
          testID={testID ? `${testID}-plus` : undefined}>
          <PixelIcon name="plus" size={18} color={colors.text.primary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, flex: 1, minWidth: 150 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.sunken,
  },
  button: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.35 },
  value: { flex: 1 },
});
