import { colors, fontFamily } from '@/theme';

/**
 * Header for pushed screens: raised bar, pixel title, system back button. The root stack hides
 * headers by default; a screen turns this on with <Stack.Screen options={{ ...stackHeader }} />.
 */
export const stackHeader = {
  headerShown: true,
  headerStyle: { backgroundColor: colors.bg.raised },
  headerTintColor: colors.text.primary,
  headerTitleStyle: { fontFamily: fontFamily.pixel, fontSize: 18 },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
} as const;
