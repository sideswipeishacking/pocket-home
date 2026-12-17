import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useReduceMotion } from '@/lib/motion';
import { colors, space, touchTarget } from '@/theme';

import { AppText } from './AppText';
import { EASE_OUT } from './fx/motion';
import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

const icons: Record<string, PixelIconName> = {
  today: 'today',
  home: 'home',
  food: 'food',
  shop: 'shop',
  money: 'money',
};

type Props = BottomTabBarProps & { orientation: 'bottom' | 'rail' };

/** The tab icon hops once when its tab becomes selected (not on first show, not with reduce motion). */
function TabIcon({
  name,
  focused,
  tint,
  reduceMotion,
}: {
  name: PixelIconName;
  focused: boolean;
  tint: string;
  reduceMotion: boolean;
}) {
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const wasFocused = useRef(focused);

  useEffect(() => {
    const becameFocused = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (!becameFocused || reduceMotion) return;
    y.set(
      withSequence(
        withTiming(-6, { duration: 110, easing: EASE_OUT }),
        withSpring(0, { duration: 260, dampingRatio: 0.45 }),
      ),
    );
    scale.set(
      withSequence(
        withTiming(1.16, { duration: 110, easing: EASE_OUT }),
        withSpring(1, { duration: 260, dampingRatio: 0.5 }),
      ),
    );
  }, [focused, reduceMotion, y, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }, { scale: scale.get() }],
  }));

  return (
    <Animated.View style={style}>
      <PixelIcon name={name} size={24} color={tint} />
    </Animated.View>
  );
}

/**
 * Tab bar for phones (bottom) and tablets (left rail). The selected tab is marked by an indicator
 * bar and a bold label as well as colour, and is announced as selected. Five tabs fit a 320 pt
 * phone: labels are short and shrink to fit rather than truncate at large text sizes.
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
  const reduceMotion = useReduceMotion();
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
            <TabIcon
              name={icons[route.name] ?? 'home'}
              focused={focused}
              tint={tint}
              reduceMotion={reduceMotion}
            />
            <AppText
              variant={focused ? 'bodyStrong' : 'caption'}
              style={[styles.label, { color: tint }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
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
    minWidth: 0,
    minHeight: touchTarget + 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
    paddingBottom: space.xs,
  },
  bottomIndicator: { position: 'absolute', top: 0, left: '22%', right: '22%', height: 3 },
  rail: {
    width: 104,
    backgroundColor: colors.bg.raised,
    borderRightWidth: 2,
    borderRightColor: colors.border.subtle,
    gap: space.xs,
  },
  railItem: {
    minHeight: touchTarget + 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  railIndicator: { position: 'absolute', left: 0, top: '20%', bottom: '20%', width: 4 },
  label: { fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
