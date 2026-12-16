import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { colors, space, touchTarget } from '@/theme';

import { AppText } from './AppText';

type Props = {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
};

/**
 * Label, description and switch as one control: the whole row toggles, and screen readers hear a
 * single "label, switch, on/off" element instead of the text and the switch separately.
 */
export function ToggleRow({ label, description, value, onChange, disabled, testID }: Props) {
  return (
    <Pressable
      style={styles.row}
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      testID={testID}>
      <View style={styles.text}>
        <AppText variant="bodyStrong">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="secondary">
            {description}
          </AppText>
        ) : null}
      </View>
      {/* Visual only: the row handles the touch, so the switch is not a second target. */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Switch
          value={value}
          disabled={disabled}
          trackColor={{ false: colors.border.control, true: colors.accent.mint }}
          thumbColor={colors.text.primary}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touchTarget + 8, flexDirection: 'row', alignItems: 'center', gap: space.md },
  text: { flex: 1, gap: 2 },
});
