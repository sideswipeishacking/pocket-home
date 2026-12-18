import * as Linking from 'expo-linking';
import { router, Tabs, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { PixelTabBar } from '@/components/PixelTabBar';
import { readMeta } from '@/db/sync';
import { useAuthStore } from '@/features/auth/session-store';
import { useFeatures } from '@/features/modules/useFeatures';
import { useLayout } from '@/lib/useLayout';
import { colors } from '@/theme';

// Today is the anchor: deep links into a tab still have Today underneath, and Back returns to it.
export const unstable_settings = { anchor: 'today' };

/** Away at least this long counts as opening the app again. */
const REOPEN_MS = 10 * 60_000;

/**
 * "Open on the scanner" (Settings › Customize): on launch, and when coming back after a while,
 * the scanner opens over Today, so Back still leads home. Skipped when a link (a widget, a
 * notification) opened the app somewhere else.
 */
function useOpenOnScanner() {
  const pathname = usePathname();
  const current = useRef(pathname);
  useEffect(() => {
    current.current = pathname;
  }, [pathname]);
  useEffect(() => {
    const open = () => {
      try {
        if (readMeta('open_scanner') !== '1' || current.current === '/checkout') return;
      } catch {
        return;
      }
      router.push('/checkout');
    };
    void Linking.getInitialURL().then((url) => {
      const path = url ? Linking.parse(url).path : null;
      if (!path || path === 'today') open();
    });
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      else if (state === 'active' && leftAt > 0) {
        if (Date.now() - leftAt >= REOPEN_MS) open();
        leftAt = 0;
      }
    });
    return () => sub.remove();
  }, []);
}

export default function TabsLayout() {
  const { isTabletLayout } = useLayout();
  const pendingRecoveryEmail = useAuthStore((state) => state.pendingRecoveryEmail);
  const { on } = useFeatures();
  const hidden = (['food', 'shop', 'money'] as const).filter((tab) => !on[tab]);
  useOpenOnScanner();

  // A recovery email typed at sign-up: open the confirm screen, which takes the address from the
  // store and sends the code.
  useEffect(() => {
    if (pendingRecoveryEmail) router.push('/settings/recovery-email');
  }, [pendingRecoveryEmail]);

  return (
    <Tabs
      backBehavior="initialRoute"
      tabBar={(props) => (
        <PixelTabBar {...props} orientation={isTabletLayout ? 'rail' : 'bottom'} hidden={hidden} />
      )}
      screenOptions={{
        headerShown: false,
        tabBarPosition: isTabletLayout ? 'left' : 'bottom',
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: colors.bg.base },
      }}>
      <Tabs.Screen name="today" options={{ title: 'Today' }} />
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="food" options={{ title: 'Food' }} />
      <Tabs.Screen name="shop" options={{ title: 'Shop' }} />
      <Tabs.Screen name="money" options={{ title: 'Money' }} />
    </Tabs>
  );
}
