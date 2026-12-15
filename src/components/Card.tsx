import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radius, space } from '@/theme';

type Props = {
  children: ReactNode;
  style?: ViewStyle;
  testID?: string;
};

/** Raised surface with a hairline outline and a 2px pixel drop edge. */
export function Card({ children, style, testID }: Props) {
  return (
    <View testID={testID} style={[styles.card, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg.raised,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderBottomColor: colors.bg.sunken,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.md,
  },
});
