/**
 * Top of Today: a ring of today's tasks (done of total) and, with XP on, the level badge, the XP
 * bar and the next decoration for the house. When everything due today is done it switches to a
 * happy state. Numbers roll to their new values.
 */
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Appear } from '@/components/fx/Appear';
import { CountUp } from '@/components/fx/CountUp';
import { PixelIcon } from '@/components/PixelIcon';
import { ProgressBar } from '@/components/ProgressBar';
import { colors, fontFamily, radius, space } from '@/theme';
import { shade } from '@/theme/color';

import { nextUnlock } from '../levels';
import type { XpSummary } from '../xp';
import { DecorationSprite } from './DecorationSprite';
import { ProgressRing } from './ProgressRing';

type Props = {
  done: number;
  total: number;
  left: number;
  allDone: boolean;
  xp: XpSummary | null;
  reduceMotion: boolean;
  /** Narrow phone: stack the ring above the level. */
  compact?: boolean;
};

export function LevelBadge({ level, big = false }: { level: number; big?: boolean }) {
  return (
    <View
      style={[styles.badge, big ? styles.badgeBig : null]}
      accessible
      accessibilityLabel={`Level ${level}`}>
      <AppText style={styles.badgeLv} maxFontSizeMultiplier={1.3}>
        LV
      </AppText>
      <CountUp
        value={level}
        variant="title"
        color={colors.text.onAccent}
        style={big ? styles.badgeNumberBig : styles.badgeNumber}
        accessibilityLabel={`Level ${level}`}
      />
    </View>
  );
}

export function TodayHero({ done, total, left, allDone, xp, reduceMotion, compact }: Props) {
  const upcoming = xp ? nextUnlock(xp.level) : null;
  const ring = (
    <ProgressRing
      value={total > 0 ? done / total : 0}
      celebrate={allDone}
      reduceMotion={reduceMotion}
      accessibilityLabel={
        total > 0 ? `${done} of ${total} tasks done today` : 'Nothing scheduled today'
      }>
      {allDone ? (
        <Appear from="pop" reduceMotion={reduceMotion} key="star">
          <PixelIcon name="star" size={36} color={colors.accent.peach} />
        </Appear>
      ) : (
        <>
          <CountUp value={done} variant="display" color={colors.text.primary} />
          <AppText variant="caption" tone="secondary">
            {total > 0 ? `of ${total}` : 'today'}
          </AppText>
        </>
      )}
    </ProgressRing>
  );

  const status = allDone ? (
    <Appear from="pop" reduceMotion={reduceMotion} key="all-done" style={styles.doneBanner}>
      <AppText variant="title" style={styles.doneTitle}>
        All done!
      </AppText>
      <AppText tone="secondary">Everything due today is finished. Enjoy the rest of it.</AppText>
    </Appear>
  ) : (
    <View style={styles.status}>
      <AppText variant="heading">
        {total === 0
          ? 'Nothing scheduled today'
          : left === 1
            ? '1 thing left today'
            : `${left} things left today`}
      </AppText>
      {total > 0 && done > 0 ? (
        <AppText
          variant="caption"
          tone="secondary">{`${done} done so far. Keep it rolling!`}</AppText>
      ) : null}
    </View>
  );

  const level = xp ? (
    <View style={styles.level}>
      <View style={styles.levelRow}>
        <LevelBadge level={xp.level} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{`Level ${xp.level}`}</AppText>
          <AppText variant="caption" tone="secondary">
            {`${xp.toNextLevel} XP to level ${xp.level + 1}`}
          </AppText>
        </View>
      </View>
      <ProgressBar
        value={xp.progress}
        colour={colors.accent.lilac}
        height={16}
        segments={10}
        label={`Level ${xp.level} progress`}
        valueText={`${xp.intoLevel} of ${xp.levelXp} XP`}
      />
      <View style={styles.xpRow}>
        <View style={styles.xpNumbers}>
          <CountUp value={xp.intoLevel} variant="caption" color={colors.text.primary} />
          <AppText variant="caption" tone="secondary">{` / ${xp.levelXp} XP`}</AppText>
        </View>
        {upcoming ? (
          <View style={styles.unlock}>
            <DecorationSprite id={upcoming.id} size={24} />
            <AppText variant="caption" tone="secondary" numberOfLines={1} style={styles.flexShrink}>
              {`${upcoming.label} at LV ${upcoming.level}`}
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  ) : null;

  return (
    <View style={[styles.card, allDone ? styles.cardDone : null]} testID="today-hero">
      <View style={[styles.top, compact ? styles.topCompact : null]}>
        {ring}
        <View style={[styles.flex, styles.side]}>
          {status}
          {compact ? null : level}
        </View>
      </View>
      {compact ? level : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg.raised,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderBottomColor: colors.bg.sunken,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.lg,
  },
  cardDone: { borderColor: colors.accent.mint, borderBottomColor: shade(colors.accent.mint, -0.5) },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  topCompact: { gap: space.md },
  side: { gap: space.md, maxWidth: 560 },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  status: { gap: 2 },
  doneBanner: { gap: 2 },
  doneTitle: { color: colors.accent.mint },
  level: { gap: space.sm },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  xpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  xpNumbers: { flexDirection: 'row', alignItems: 'center' },
  unlock: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    backgroundColor: colors.accent.lilac,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: shade(colors.accent.lilac, 0.2),
    borderBottomWidth: 4,
    borderBottomColor: shade(colors.accent.lilac, -0.4),
  },
  badgeBig: { paddingHorizontal: space.md, paddingVertical: space.xs },
  badgeLv: {
    fontFamily: fontFamily.pixel,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.onAccent,
  },
  badgeNumber: { fontFamily: fontFamily.pixelBold, fontSize: 20, lineHeight: 24 },
  badgeNumberBig: { fontFamily: fontFamily.pixelBold, fontSize: 28, lineHeight: 32 },
});
