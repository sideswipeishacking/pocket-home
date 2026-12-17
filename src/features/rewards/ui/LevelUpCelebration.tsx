/**
 * Full-screen level-up card: "LEVEL UP", the new level and the decoration it adds to the house
 * (or the next one to aim for). Drawn by the FX layer; it never takes touches and leaves by itself.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/AppText';
import { FILL, EASE_OUT, POP_SPRING } from '@/components/fx/motion';
import { colors, fontFamily, radius, space } from '@/theme';
import { shade } from '@/theme/color';

import { nextUnlock, unlockAt } from '../levels';
import { DecorationSprite } from './DecorationSprite';

export const LEVEL_UP_MS = 2800;
const EXIT_MS = 220;
const RAYS = 12;

function Ray({ index, progress }: { index: number; progress: { get(): number } }) {
  const angle = (index / RAYS) * Math.PI * 2;
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    const r = 56 + p * 110;
    return {
      opacity: p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85),
      transform: [
        { translateX: Math.round((Math.cos(angle) * r) / 2) * 2 },
        { translateY: Math.round((Math.sin(angle) * r) / 2) * 2 },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.ray,
        { backgroundColor: index % 2 ? colors.accent.peach : '#FFD27A' },
        index % 3 === 0 ? styles.rayBig : null,
        style,
      ]}
    />
  );
}

export function LevelUpCelebration({
  level,
  reduceMotion,
  onDone,
}: {
  level: number;
  reduceMotion: boolean;
  onDone: () => void;
}) {
  const unlock = unlockAt(level);
  const upcoming = unlock ? null : nextUnlock(level);
  const shown = useSharedValue(0);
  const badge = useSharedValue(0);
  const details = useSharedValue(0);
  const rays = useSharedValue(0);

  useEffect(() => {
    shown.set(withTiming(1, { duration: reduceMotion ? 200 : 180, easing: EASE_OUT }));
    if (reduceMotion) {
      badge.set(withTiming(1, { duration: 200 }));
      details.set(withTiming(1, { duration: 200 }));
    } else {
      badge.set(withDelay(60, withSpring(1, POP_SPRING)));
      details.set(withDelay(260, withTiming(1, { duration: 260, easing: EASE_OUT })));
      rays.set(withDelay(80, withTiming(1, { duration: 700, easing: EASE_OUT })));
    }
    const exit = setTimeout(() => {
      shown.set(withTiming(0, { duration: EXIT_MS, easing: EASE_OUT }));
    }, LEVEL_UP_MS - EXIT_MS);
    const done = setTimeout(onDone, LEVEL_UP_MS);
    return () => {
      clearTimeout(exit);
      clearTimeout(done);
    };
    // Plays once per mount; the layer remounts it (key) for another level-up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrim = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, badge.get() * 2),
    transform: [{ translateY: reduceMotion ? 0 : (1 - Math.min(1, badge.get())) * 10 }],
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, badge.get() * 3),
    transform: [{ scale: reduceMotion ? 1 : 0.6 + 0.4 * badge.get() }],
  }));
  const detailStyle = useAnimatedStyle(() => ({
    opacity: details.get(),
    transform: [{ translateY: reduceMotion ? 0 : (1 - details.get()) * 12 }],
  }));

  return (
    <Animated.View
      style={[styles.fill, scrim]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <View style={styles.centre}>
        <Animated.View style={titleStyle}>
          <AppText variant="title" style={styles.levelUp}>
            Level up!
          </AppText>
        </Animated.View>
        <View>
          {reduceMotion ? null : (
            <View style={styles.rays}>
              {Array.from({ length: RAYS }, (_, i) => (
                <Ray key={i} index={i} progress={rays} />
              ))}
            </View>
          )}
          <Animated.View style={[styles.badge, badgeStyle]}>
            <AppText style={styles.badgeSmall}>LV</AppText>
            <AppText style={styles.badgeNumber}>{String(level)}</AppText>
          </Animated.View>
        </View>
        <Animated.View style={[styles.details, detailStyle]}>
          {unlock ? (
            <>
              <View style={styles.frame}>
                <DecorationSprite id={unlock.id} size={72} />
              </View>
              <AppText tone="secondary" center>
                New for your house
              </AppText>
              <AppText variant="heading" center>
                {unlock.label}
              </AppText>
            </>
          ) : upcoming ? (
            <>
              <View style={[styles.frame, styles.frameLocked]}>
                <DecorationSprite id={upcoming.id} size={48} />
              </View>
              <AppText tone="secondary" center>
                {`Next for your house: ${upcoming.label} at level ${upcoming.level}`}
              </AppText>
            </>
          ) : (
            <AppText tone="secondary" center>
              Every decoration is unlocked. Keep going!
            </AppText>
          )}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...FILL,
    backgroundColor: 'rgba(10, 16, 38, 0.86)',
    pointerEvents: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xxl,
  },
  centre: { alignItems: 'center', gap: space.lg, maxWidth: 340, width: '100%' },
  rays: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 0,
    height: 0,
  },
  ray: { position: 'absolute', width: 8, height: 8, left: -4, top: -4 },
  rayBig: { width: 12, height: 12, left: -6, top: -6 },
  levelUp: { color: colors.accent.peach, textTransform: 'uppercase' },
  badge: {
    minWidth: 132,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    alignItems: 'center',
    backgroundColor: colors.accent.lilac,
    borderRadius: radius.chip,
    borderWidth: 3,
    borderColor: shade(colors.accent.lilac, 0.25),
    borderBottomWidth: 6,
    borderBottomColor: shade(colors.accent.lilac, -0.4),
  },
  badgeSmall: {
    fontFamily: fontFamily.pixel,
    fontSize: 16,
    lineHeight: 18,
    color: colors.text.onAccent,
  },
  badgeNumber: {
    fontFamily: fontFamily.pixelBold,
    fontSize: 56,
    lineHeight: 60,
    color: colors.text.onAccent,
  },
  details: { alignItems: 'center', gap: space.xs },
  frame: {
    padding: space.md,
    marginBottom: space.sm,
    backgroundColor: colors.bg.raised,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.accent.peach,
    borderBottomWidth: 4,
  },
  frameLocked: { borderColor: colors.border.control, opacity: 0.8 },
});
