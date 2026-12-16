import { Stack } from 'expo-router';

import { colors, fontFamily } from '@/theme';

export default function SettingsLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg.raised },
        headerTintColor: colors.text.primary,
        headerTitleStyle: { fontFamily: fontFamily.pixel, fontSize: 18 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg.base },
      }}>
      <Stack.Screen name="index" options={{ title: 'Settings' }} />
      <Stack.Screen name="recovery-email" options={{ title: 'Recovery email' }} />
      <Stack.Screen name="schedule" options={{ title: 'Schedule' }} />
      <Stack.Screen name="alerts" options={{ title: 'Reminders & alerts' }} />
      <Stack.Screen name="locations" options={{ title: 'Places' }} />
      <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
      <Stack.Screen name="data" options={{ title: 'Data & sync' }} />
    </Stack>
  );
}
