import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import { AnimatedCheck } from '@/components/fx';
import type { ScheduledItem } from '@/features/chores/repo';
import { completeOccurrence, reopenOccurrence } from '@/features/chores/repo';
import { localTime } from '@/features/chores/rules';
import { colors, space, touchTarget } from '@/theme';

import { SuppliesLine } from './SuppliesLine';

const statusWord = { done: 'Done', skipped: 'Skipped', snoozed: 'Snoozed', open: 'To do' } as const;

/**
 * A scheduled task with a check box: time, title, why this time, status in words. Ticking it
 * celebrates (pop, burst, sound, "+XP" when `xp` is given); un-ticking reopens it quietly.
 */
export function OccurrenceRow({
  occ,
  timeZone,
  onPress,
  xp,
}: {
  occ: ScheduledItem;
  timeZone: string;
  onPress?: () => void;
  /** XP shown floating up when ticked (leave out when XP is off). */
  xp?: number | null;
}) {
  const done = occ.status === 'done';
  const time = localTime(occ.dueAt, timeZone);
  return (
    <View style={styles.row}>
      <AnimatedCheck
        checked={done}
        onChange={(next) => (next ? completeOccurrence(occ) : reopenOccurrence(occ))}
        accessibilityLabel={`${occ.title} at ${time}`}
        accessibilityHint={done ? 'Marks it as not done' : 'Marks it as done'}
        testID={`occ-check-${occ.title}`}
        colour={occ.kind.startsWith('airing') ? colors.accent.cyan : colors.accent.mint}
        xp={xp}
      />
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        style={styles.text}
        accessibilityRole={onPress ? 'button' : undefined}>
        <AppText variant="bodyStrong" style={done ? styles.done : null}>
          {`${time}  ${occ.title}`}
        </AppText>
        <AppText variant="caption" tone="secondary" numberOfLines={2}>
          {`${statusWord[occ.status]} · ${occ.reason}`}
        </AppText>
        {occ.supplies.length > 0 && !done ? <SuppliesLine supplies={occ.supplies} /> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget + 8 },
  text: {
    flex: 1,
    gap: 2,
    paddingVertical: space.xs,
    minHeight: touchTarget,
    justifyContent: 'center',
  },
  done: { textDecorationLine: 'line-through', opacity: 0.7 },
});
