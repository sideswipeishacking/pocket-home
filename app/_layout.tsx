import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SetupRequired } from '@/components/SetupRequired';
import { startAuthListener, useAuthStore } from '@/features/auth/session-store';
import { backendConfig } from '@/lib/env';
import { queryClient } from '@/lib/queryClient';
import { colors, fontAssets } from '@/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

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

  useEffect(() => {
    startAuthListener();
  }, []);

  const ready = (fontsLoaded || fontError !== null) && status !== 'loading';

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
                  <Stack.Screen name="settings" />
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
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg.base },
});
