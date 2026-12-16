import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon } from '@/components';
import type { ScheduledItem } from '@/features/chores/repo';
import { completeOccurrence, reopenOccurrence } from '@/features/chores/repo';
import { localTime } from '@/features/chores/rules';
import { colors, space, touchTarget } from '@/theme';

const statusWord = { done: 'Done', skipped: 'Skipped', snoozed: 'Snoozed', open: 'To do' } as const;

/** A scheduled task with a check box: time, title, why this time, status in words. */
export function OccurrenceRow({
  occ,
  timeZone,
  onPress,
}: {
  occ: ScheduledItem;
  timeZone: string;
  onPress?: () => void;
}) {
  const done = occ.status === 'done';
  const time = localTime(occ.dueAt, timeZone);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => void (done ? reopenOccurrence(occ) : completeOccurrence(occ))}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`${occ.title} at ${time}`}
        accessibilityHint={done ? 'Marks it as not done' : 'Marks it as done'}
        style={styles.check}
        testID={`occ-check-${occ.title}`}>
        <View style={[styles.box, done ? styles.boxOn : null]}>
          {done ? <PixelIcon name="check" size={16} color={colors.text.onAccent} /> : null}
        </View>
      </Pressable>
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
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget + 8 },
  check: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.border.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
  text: {
    flex: 1,
    gap: 2,
    paddingVertical: space.xs,
    minHeight: touchTarget,
    justifyContent: 'center',
  },
  done: { textDecorationLine: 'line-through', opacity: 0.7 },
});
