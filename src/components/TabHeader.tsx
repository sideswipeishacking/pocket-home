import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { space } from '@/theme';

import { AppText } from './AppText';
import { IconButton } from './IconButton';

type Props = {
  title: string;
  subtitle?: string;
};

/** Screen title for the tab screens, with the way into Settings. */
export function TabHeader({ title, subtitle }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? (
          <AppText variant="body" tone="secondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <IconButton
        icon="settings"
        accessibilityLabel="Settings"
        onPress={() => router.push('/settings')}
        testID="open-settings"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  text: { flex: 1, gap: space.xs },
});
