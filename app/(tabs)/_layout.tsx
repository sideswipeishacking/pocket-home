import { router, Tabs } from 'expo-router';
import { useEffect } from 'react';

import { PixelTabBar } from '@/components/PixelTabBar';
import { useAuthStore } from '@/features/auth/session-store';
import { useLayout } from '@/lib/useLayout';
import { colors } from '@/theme';

// Today is the anchor: deep links into a tab still have Today underneath, and Back returns to it.
export const unstable_settings = { anchor: 'today' };

export default function TabsLayout() {
  const { isTabletLayout } = useLayout();
  const pendingRecoveryEmail = useAuthStore((state) => state.pendingRecoveryEmail);

  // A recovery email typed at sign-up: open the confirm screen, which takes the address from the
  // store and sends the code.
  useEffect(() => {
    if (pendingRecoveryEmail) router.push('/settings/recovery-email');
  }, [pendingRecoveryEmail]);

  return (
    <Tabs
      backBehavior="initialRoute"
      tabBar={(props) => (
        <PixelTabBar {...props} orientation={isTabletLayout ? 'rail' : 'bottom'} />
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
