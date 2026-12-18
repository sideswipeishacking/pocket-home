import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Fragment, useEffect, useRef } from 'react';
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

type Props = BottomTabBarProps & {
  orientation: 'bottom' | 'rail';
  /** Tabs turned off in Customize: their screens stay reachable by link, not in the bar. */
  hidden?: readonly string[];
};

/** The scanner is one tap from every tab: it sits in the bar after this many tabs. */
const SCAN_AFTER = 2;

/** Not a tab: a raised button that opens the scanner (used or bought, as last chosen). */
function ScanButton({ rail }: { rail: boolean }) {
  return (
    <Pressable
      onPress={() => router.push('/checkout')}
      accessibilityRole="button"
      accessibilityLabel="Scan a barcode"
      accessibilityHint="Opens the scanner to use up or add stock"
      testID="tab-scan"
      style={rail ? styles.railItem : styles.scanItem}>
      {({ pressed }) => (
        <>
          <View style={[styles.scanBase, pressed ? styles.scanBasePressed : null]} />
          <View style={[styles.scanFace, pressed ? styles.scanFacePressed : null]}>
            <PixelIcon name="barcode" size={24} color={colors.text.onAccent} />
          </View>
          <AppText
            variant="caption"
            style={[styles.label, { color: colors.accent.mint }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}>
            Scan
          </AppText>
        </>
      )}
    </Pressable>
  );
}

/**
 * The tab icon pops in place once when its tab becomes selected (not on first show, not with
 * reduce motion). It grows from its centre and stays inside its own slot: an upward hop used to
 * run into the indicator bar and border above it.
 */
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
  const scale = useSharedValue(1);
  const wasFocused = useRef(focused);

  useEffect(() => {
    const becameFocused = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (!becameFocused || reduceMotion) return;
    scale.set(
      withSequence(
        withTiming(1.14, { duration: 110, easing: EASE_OUT }),
        withSpring(1, { duration: 280, dampingRatio: 0.45 }),
      ),
    );
  }, [focused, reduceMotion, scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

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
  hidden = [],
}: Props) {
  const rail = orientation === 'rail';
  const reduceMotion = useReduceMotion();
  const visible = state.routes.filter((r) => !hidden.includes(r.name));
  // After Today and Home, or at the end when fewer tabs are left.
  const scanAt = Math.min(SCAN_AFTER, visible.length);
  const current = state.routes[state.index];
  const currentHidden = current !== undefined && hidden.includes(current.name);
  const firstVisible = visible[0]?.key;
  useEffect(() => {
    // A page switched off while open (here or from another phone): go to the first one left.
    if (currentHidden && firstVisible) navigateToTab(firstVisible);
  }, [currentHidden, firstVisible, navigateToTab]);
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
      {visible.map((route, index) => {
        const focused = route.key === state.routes[state.index]?.key;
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
          <Fragment key={route.key}>
            {index === scanAt ? <ScanButton rail={rail} /> : null}
            <Pressable
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              aria-selected={focused}
              accessibilityLabel={`${label}, tab ${index + 1} of ${visible.length}`}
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
          </Fragment>
        );
      })}
      {scanAt === visible.length ? <ScanButton rail={rail} /> : null}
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
    // Room above the icon for its pop, clear of the indicator bar.
    paddingTop: space.sm,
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
  scanItem: {
    flex: 1,
    minWidth: 0,
    minHeight: touchTarget + 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  scanBase: {
    position: 'absolute',
    top: space.sm + 4,
    width: 40,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#2E9F84',
  },
  scanBasePressed: { top: space.sm + 4 },
  scanFace: {
    width: 40,
    height: 30,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.outline,
    backgroundColor: colors.accent.mint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  scanFacePressed: { transform: [{ translateY: 3 }] },
});
