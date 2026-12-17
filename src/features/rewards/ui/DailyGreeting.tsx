/**
 * The greeting Today shows once per open: hello by name, the level and XP bar filling, what is
 * left today and what got done yesterday. About 2.5 s; a tap anywhere ends it at once, and once
 * it is leaving it no longer takes touches.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/AppText';
import { Appear } from '@/components/fx/Appear';
import { FILL, EASE_OUT } from '@/components/fx/motion';
import { PixelIcon } from '@/components/PixelIcon';
import { ProgressBar } from '@/components/ProgressBar';
import { colors, radius, space } from '@/theme';

import type { XpSummary } from '../xp';
import { LevelBadge } from './TodayHero';

export const GREETING_MS = 2500;
const EXIT_MS = 200;

type Props = {
  greeting: string;
  username: string | null;
  xp: XpSummary | null;
  left: number;
  nextTitles: string[];
  yesterday: number;
  reduceMotion: boolean;
  onDone: () => void;
};

export function DailyGreeting({
  greeting,
  username,
  xp,
  left,
  nextTitles,
  yesterday,
  reduceMotion,
  onDone,
}: Props) {
  const [leaving, setLeaving] = useState(false);
  const shown = useSharedValue(0);

  const leave = () => {
    if (leaving) return;
    setLeaving(true);
    shown.set(withTiming(0, { duration: EXIT_MS, easing: EASE_OUT }));
    setTimeout(onDone, EXIT_MS);
  };

  useEffect(() => {
    shown.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
    const leftText =
      left === 0 ? 'Nothing left today.' : `${left} ${left === 1 ? 'thing' : 'things'} left today.`;
    AccessibilityInfo.announceForAccessibility(
      `${greeting}${username ? `, ${username}` : ''}. ${leftText}${xp ? ` Level ${xp.level}.` : ''}`,
    );
    const timer = setTimeout(() => {
      setLeaving(true);
      shown.set(withTiming(0, { duration: EXIT_MS, easing: EASE_OUT }));
    }, GREETING_MS - EXIT_MS);
    const done = setTimeout(onDone, GREETING_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(done);
    };
    // Plays once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const step = (i: number) => 60 + i * 70;

  return (
    <Animated.View style={[styles.fill, leaving ? styles.passThrough : null, fade]}>
      <Pressable
        style={styles.press}
        onPress={leave}
        accessibilityRole="button"
        accessibilityLabel={`${greeting}${username ? `, ${username}` : ''}`}
        accessibilityHint="Closes the greeting"
        accessibilityViewIsModal
        testID="today-greeting">
        <View style={styles.content}>
          <Appear from="pop" reduceMotion={reduceMotion} delay={0}>
            <View style={styles.sun}>
              <PixelIcon name="today" size={36} color={colors.accent.peach} />
            </View>
          </Appear>
          <Appear reduceMotion={reduceMotion} delay={step(0)} style={styles.centre}>
            <AppText variant="title" style={styles.hello} center>
              {greeting}
            </AppText>
            {username ? (
              <AppText variant="display" center numberOfLines={1} adjustsFontSizeToFit>
                {`${username}!`}
              </AppText>
            ) : null}
          </Appear>
          {xp ? (
            <Appear reduceMotion={reduceMotion} delay={step(1)} style={styles.xp}>
              <View style={styles.xpRow}>
                <LevelBadge level={xp.level} big />
                <View style={styles.flex}>
                  <ProgressBar
                    value={xp.progress}
                    colour={colors.accent.lilac}
                    height={16}
                    segments={10}
                    label={`Level ${xp.level} progress`}
                    valueText={`${xp.intoLevel} of ${xp.levelXp} XP`}
                  />
                  <AppText variant="caption" tone="secondary">
                    {`${xp.intoLevel} / ${xp.levelXp} XP`}
                  </AppText>
                </View>
              </View>
            </Appear>
          ) : null}
          <Appear reduceMotion={reduceMotion} delay={step(2)} style={styles.box}>
            <AppText variant="heading">
              {left === 0
                ? 'Nothing left today. Enjoy!'
                : `${left} ${left === 1 ? 'thing' : 'things'} left today`}
            </AppText>
            {nextTitles.map((title, i) => (
              <View key={`${i}-${title}`} style={styles.item}>
                <View style={styles.bullet} />
                <AppText numberOfLines={1} style={styles.flex}>
                  {title}
                </AppText>
              </View>
            ))}
          </Appear>
          <Appear reduceMotion={reduceMotion} delay={step(3)} style={styles.yesterday}>
            <PixelIcon name="check" size={16} color={colors.accent.mint} />
            <AppText tone="secondary">
              {yesterday > 0
                ? `Yesterday you finished ${yesterday}.`
                : 'A fresh day. Pick one and go.'}
            </AppText>
          </Appear>
          <AppText variant="caption" tone="secondary" center>
            Tap anywhere to start
          </AppText>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...FILL,
    backgroundColor: colors.bg.base,
    zIndex: 10,
  },
  passThrough: { pointerEvents: 'none' },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  content: { width: '100%', maxWidth: 380, gap: space.lg, alignItems: 'stretch' },
  centre: { alignItems: 'center', gap: space.xs },
  sun: {
    alignSelf: 'center',
    padding: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.bg.raised,
    borderWidth: 2,
    borderColor: colors.accent.peach,
    borderBottomWidth: 4,
  },
  hello: { color: colors.accent.cyan },
  xp: { gap: space.xs },
  xpRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  box: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    borderBottomWidth: 3,
    borderBottomColor: colors.bg.sunken,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bullet: { width: 8, height: 8, backgroundColor: colors.accent.mint },
  yesterday: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
});
