import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useKeyboardInset } from '@/lib/useKeyboardInset';
import { colors, maxContentWidth, space } from '@/theme';

type Props = {
  children: ReactNode;
  /** Scroll the content (default). Turn off for screens that manage their own lists. */
  scroll?: boolean;
  /** Constrain content to a readable column on wide screens (forms, text). */
  narrow?: boolean;
  /** Centre the content vertically when it is shorter than the screen (sign-in on tablets). */
  center?: boolean;
  edges?: Edge[];
  testID?: string;
};

export function Screen({
  children,
  scroll = true,
  narrow = false,
  center = false,
  edges,
  testID,
}: Props) {
  const { ref: keyboardRef, inset: keyboardInset } = useKeyboardInset();
  const content = (
    <View style={[styles.content, narrow ? styles.narrow : null, center ? styles.center : null]}>
      {children}
    </View>
  );
  return (
    <SafeAreaView style={styles.safe} edges={edges ?? ['top', 'left', 'right']} testID={testID}>
      <View ref={keyboardRef} style={[styles.flex, { paddingBottom: keyboardInset }]}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive">
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg.base },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    width: '100%',
    paddingHorizontal: space.xl,
    paddingVertical: space.xxl,
    gap: space.xl,
  },
  narrow: { maxWidth: maxContentWidth, alignSelf: 'center' },
  center: { justifyContent: 'center' },
});
