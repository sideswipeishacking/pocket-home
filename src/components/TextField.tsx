import { useState, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { colors, radius, space, touchTarget } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';

type Props = Omit<TextInputProps, 'style' | 'placeholderTextColor'> & {
  label: string;
  /** Always-visible help text below the field. */
  hint?: string;
  error?: string | null;
  /** Shows a show/hide toggle and starts hidden. */
  secret?: boolean;
  optional?: boolean;
  ref?: Ref<TextInputInstance>;
};

export function TextField({
  label,
  hint,
  error,
  secret = false,
  optional = false,
  onFocus,
  onBlur,
  testID,
  ref,
  ...inputProps
}: Props) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secret);
  const borderColor = error
    ? colors.accent.danger
    : focused
      ? colors.accent.cyan
      : colors.border.control;
  const spokenHint = [hint, error ? `Error: ${error}` : null].filter(Boolean).join('. ');

  return (
    <View style={styles.wrap}>
      <AppText variant="bodyStrong" nativeID={testID ? `${testID}-label` : undefined}>
        {label}
        {optional ? (
          <AppText variant="body" tone="secondary">
            {'  (optional)'}
          </AppText>
        ) : null}
      </AppText>
      <View style={[styles.field, { borderColor }]}>
        <TextInput
          ref={ref}
          testID={testID}
          {...inputProps}
          secureTextEntry={secret && hidden}
          accessibilityLabel={optional ? `${label}, optional` : label}
          accessibilityHint={spokenHint || undefined}
          placeholderTextColor={colors.text.secondary}
          selectionColor={colors.accent.cyan}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={styles.input}
        />
        {secret ? (
          <Pressable
            onPress={() => setHidden((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={
              hidden ? `Show ${label.toLowerCase()}` : `Hide ${label.toLowerCase()}`
            }
            hitSlop={6}
            style={styles.toggle}>
            <PixelIcon name={hidden ? 'eye' : 'eyeOff'} size={24} color={colors.text.secondary} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View
          style={styles.row}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <PixelIcon name="warning" size={14} color={colors.accent.danger} />
          <AppText variant="caption" tone="danger" style={styles.flex}>
            {error}
          </AppText>
        </View>
      ) : hint ? (
        <AppText
          variant="caption"
          tone="secondary"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  field: {
    minHeight: touchTarget + 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
    borderRadius: radius.chip,
    backgroundColor: colors.bg.sunken,
  },
  input: {
    flex: 1,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    color: colors.text.primary,
    fontSize: 16,
  },
  toggle: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1 },
});
