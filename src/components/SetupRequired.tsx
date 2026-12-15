import { StyleSheet, View } from 'react-native';

import { colors, space } from '@/theme';

import { AppText } from './AppText';
import { InlineMessage } from './InlineMessage';
import { Screen } from './Screen';

/** Shown when the build has no Supabase URL/key, instead of crashing on first use. */
export function SetupRequired() {
  return (
    <Screen narrow>
      <View style={styles.wrap}>
        <AppText variant="display">Pocket Home</AppText>
        <InlineMessage
          tone="warning"
          title="No server configured"
          message="This build has no Supabase project. Copy .env.example to .env, fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY, then restart Expo. See the README for the full setup."
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xl, paddingTop: space.huge, backgroundColor: colors.bg.base },
});
