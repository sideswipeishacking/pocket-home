/** A wrap of pill chips: several on (checkboxes) or exactly one (radio). */
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon } from '@/components';
import { haptic } from '@/components/fx';
import { colors, space } from '@/theme';

type Choice<T> = { value: T; label: string };

export function ChoiceChips<T extends string | number>({
  choices,
  selected,
  onToggle,
  single = false,
  label,
  showLabel = false,
  testID,
}: {
  choices: readonly Choice<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
  /** One choice at a time (spoken as radio buttons). */
  single?: boolean;
  /** Spoken name of the group. */
  label: string;
  /** Also show the name above the chips, like a field label. */
  showLabel?: boolean;
  testID?: string;
}) {
  const chips = (
    <View
      style={styles.chips}
      accessibilityRole={single ? 'radiogroup' : 'list'}
      accessibilityLabel={label}>
      {choices.map((c) => {
        const on = selected.includes(c.value);
        return (
          <Pressable
            key={String(c.value)}
            onPress={() => {
              haptic('selection');
              onToggle(c.value);
            }}
            style={({ pressed }) => [
              styles.chip,
              on ? styles.chipOn : null,
              pressed ? styles.pressed : null,
            ]}
            accessibilityRole={single ? 'radio' : 'checkbox'}
            accessibilityState={single ? { selected: on } : { checked: on }}
            accessibilityLabel={c.label}
            testID={testID ? `${testID}-${c.value}` : undefined}>
            {on && !single ? (
              <PixelIcon name="check" size={10} color={colors.text.onAccent} />
            ) : null}
            <AppText
              variant="caption"
              style={{ color: on ? colors.text.onAccent : colors.text.primary }}>
              {c.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
  if (!showLabel) return chips;
  return (
    <View style={styles.group}>
      <AppText variant="bodyStrong" importantForAccessibility="no">
        {label}
      </AppText>
      {chips}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  chipOn: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
  pressed: { opacity: 0.75 },
});
