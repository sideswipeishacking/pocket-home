import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, space, touchTarget } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

const icons: Record<string, PixelIconName> = {
  today: 'today',
  home: 'home',
  shop: 'shop',
  money: 'money',
};

type Props = BottomTabBarProps & { orientation: 'bottom' | 'rail' };

/**
 * Tab bar for phones (bottom) and tablets (left rail). The selected tab is marked by an indicator
 * bar and a bold label as well as colour, and is announced as selected.
 */
export function PixelTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  orientation,
}: Props) {
  const rail = orientation === 'rail';
  return (
    <View
      accessibilityRole="tablist"
      style={[
        rail ? styles.rail : styles.bottom,
        rail
          ? { paddingTop: insets.top + space.lg, paddingLeft: insets.left }
          : {
              paddingBottom: Math.max(insets.bottom, space.sm),
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
      ]}>
      {state.routes.map((route, index) => {
        const focused = index === state.index;
        const options = descriptors[route.key]?.options;
        const label = typeof options?.title === 'string' ? options.title : route.name;
        const tint = focused ? colors.accent.cyan : colors.text.secondary;

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab"
            aria-selected={focused}
            accessibilityLabel={`${label}, tab ${index + 1} of ${state.routes.length}`}
            testID={`tab-${route.name}`}
            style={rail ? styles.railItem : styles.bottomItem}>
            <View
              style={[
                rail ? styles.railIndicator : styles.bottomIndicator,
                { backgroundColor: focused ? colors.accent.cyan : 'transparent' },
              ]}
            />
            <PixelIcon name={icons[route.name] ?? 'home'} size={24} color={tint} />
            <AppText
              variant={focused ? 'bodyStrong' : 'caption'}
              style={[styles.label, { color: tint }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bottom: {
    flexDirection: 'row',
    backgroundColor: colors.bg.raised,
    borderTopWidth: 2,
    borderTopColor: colors.border.subtle,
  },
  bottomItem: {
    flex: 1,
    minHeight: touchTarget + 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingBottom: space.xs,
  },
  bottomIndicator: { position: 'absolute', top: 0, left: '25%', right: '25%', height: 3 },
  rail: {
    width: 104,
    backgroundColor: colors.bg.raised,
    borderRightWidth: 2,
    borderRightColor: colors.border.subtle,
    gap: space.sm,
  },
  railItem: {
    minHeight: touchTarget + 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  railIndicator: { position: 'absolute', left: 0, top: '20%', bottom: '20%', width: 4 },
  label: { fontSize: 12, lineHeight: 16 },
});
