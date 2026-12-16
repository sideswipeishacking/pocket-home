import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, maxContentWidth, radius, space } from '@/theme';

import { AppText } from './AppText';
import { IconButton } from './IconButton';

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
};

/** Bottom sheet on phones, centred dialog on tablets (same component, width-capped). */
export function Sheet({ visible, title, onClose, children, testID }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent>
      {/* The modal window is edge-to-edge and is not resized for the keyboard on Android either,
          so both platforms lift the sheet by the keyboard's height. */}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close"
          accessibilityRole="button"
        />
        <View
          style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}
          testID={testID}
          accessibilityViewIsModal>
          <View style={styles.header}>
            <AppText variant="heading" style={styles.flex}>
              {title}
            </AppText>
            <IconButton icon="close" accessibilityLabel="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(5, 8, 22, 0.72)',
  },
  sheet: {
    marginTop: 'auto',
    maxHeight: '88%',
    width: '100%',
    maxWidth: maxContentWidth + 80,
    alignSelf: 'center',
    backgroundColor: colors.bg.raised,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.xl,
    paddingRight: space.sm,
    paddingTop: space.sm,
  },
  body: { paddingHorizontal: space.xl, paddingBottom: space.md, gap: space.lg },
});
