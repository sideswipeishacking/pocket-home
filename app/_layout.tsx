import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FxLayer } from '@/components/fx';
import { SetupRequired } from '@/components/SetupRequired';
import { useAppData } from '@/features/app/useAppData';
import { startAuthListener, useAuthStore } from '@/features/auth/session-store';
import { backendConfig } from '@/lib/env';
import { queryClient } from '@/lib/queryClient';
import { colors, fontAssets, fontFamily } from '@/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Header for pushed screens: raised bar, pixel title, system back button. */
const stackHeader = {
  headerShown: true,
  headerStyle: { backgroundColor: colors.bg.raised },
  headerTintColor: colors.text.primary,
  headerTitleStyle: { fontFamily: fontFamily.pixel, fontSize: 18 },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
} as const;

const settingsScreens = [
  ['settings/index', 'Settings'],
  ['settings/recovery-email', 'Recovery email'],
  ['settings/schedule', 'Schedule'],
  ['settings/alerts', 'Reminders & alerts'],
  ['settings/locations', 'Places'],
  ['settings/appearance', 'Appearance'],
  ['settings/features', 'Customize'],
  ['settings/data', 'Data & sync'],
  ['settings/reading', 'Photo reading'],
] as const;

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg.base,
    card: colors.bg.raised,
    border: colors.border.subtle,
    primary: colors.accent.cyan,
    text: colors.text.primary,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const status = useAuthStore((state) => state.status);
  const data = useAppData();

  useEffect(() => {
    startAuthListener();
  }, []);

  // Signed in: wait until the local database belongs to this account before showing data.
  const ready =
    (fontsLoaded || fontError !== null) &&
    status !== 'loading' &&
    (status !== 'signedIn' || data.ready);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  // Stack.Protected drops the screens whose guard turned false, but whatever is left underneath
  // (e.g. the "/" redirect screen) doesn't navigate by itself. On a real sign-in or sign-out, go
  // to the right start screen once the new guards have rendered.
  const previousStatus = useRef(status);
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = status;
    if (previous === 'loading' || previous === status || status === 'loading') return;
    router.replace(status === 'signedIn' ? '/today' : '/sign-in');
  }, [status]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={navigationTheme}>
            <StatusBar style="light" />
            {backendConfig ? (
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.bg.base },
                }}>
                <Stack.Protected guard={status === 'signedIn'}>
                  <Stack.Screen name="(tabs)" />
                  {/* Settings screens sit on the root stack (no nested stack), so every one of
                      them gets the system back button on iOS, including the first. */}
                  {settingsScreens.map(([name, title]) => (
                    <Stack.Screen key={name} name={name} options={{ ...stackHeader, title }} />
                  ))}
                  <Stack.Screen name="room/[id]" options={{ ...stackHeader, title: 'Room' }} />
                  <Stack.Screen name="item/[id]" options={{ ...stackHeader, title: 'Item' }} />
                  <Stack.Screen name="item/new" options={{ ...stackHeader, title: 'Add item' }} />
                  <Stack.Screen name="search" options={{ ...stackHeader, title: 'Find' }} />
                  <Stack.Screen name="list/[id]" options={{ ...stackHeader, title: 'List' }} />
                  <Stack.Screen
                    name="receipt/[id]"
                    options={{ ...stackHeader, title: 'Receipt' }}
                  />
                  <Stack.Screen
                    name="tasks"
                    options={{ ...stackHeader, title: 'Tasks & calendar' }}
                  />
                  <Stack.Screen
                    name="permission"
                    options={{ ...stackHeader, title: 'Reminders', presentation: 'modal' }}
                  />
                  <Stack.Screen name="checkout" options={{ ...stackHeader, title: 'Scan' }} />
                  <Stack.Screen name="nutrition" options={{ ...stackHeader, title: 'Nutrition' }} />
                  <Stack.Screen name="meal/[id]" options={{ ...stackHeader, title: 'Meal' }} />
                  <Stack.Screen
                    name="art/[locationId]"
                    options={{ ...stackHeader, title: 'Room art' }}
                  />
                  <Stack.Screen name="car/index" options={{ ...stackHeader, title: 'Car' }} />
                  <Stack.Screen name="car/[id]" options={{ ...stackHeader, title: 'Car' }} />
                  <Stack.Screen
                    name="car/edit"
                    options={{ ...stackHeader, title: 'Car details' }}
                  />
                  <Stack.Screen
                    name="car/look"
                    options={{ ...stackHeader, title: 'Car picture' }}
                  />
                  <Stack.Screen name="car/scan" options={{ ...stackHeader, title: 'Document' }} />
                  <Stack.Screen
                    name="car/costs"
                    options={{ ...stackHeader, title: 'Running costs' }}
                  />
                  <Stack.Screen
                    name="car/chargers"
                    options={{ ...stackHeader, title: 'Chargers' }}
                  />
                </Stack.Protected>
                <Stack.Protected guard={status !== 'signedIn'}>
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
              </Stack>
            ) : (
              <SetupRequired />
            )}
          </ThemeProvider>
        </QueryClientProvider>
        {/* Celebration effects (particles, +XP, level-up) above every screen; never takes touches. */}
        <FxLayer />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg.base },
});
