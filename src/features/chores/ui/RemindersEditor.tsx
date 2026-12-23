/** A task's own reminders: when before the due time, and whether to keep reminding until done. */
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import {
  MAX_REMINDERS,
  NAG_CHOICES,
  REMINDER_CHOICES,
  describeNag,
  describeOffset,
} from '@/features/chores/reminders';
import { space } from '@/theme';

import { ChoiceChips } from './ChoiceChips';

const OFF = 'off';

export function RemindersEditor({
  reminders,
  nagMinutes,
  onChange,
}: {
  reminders: number[];
  nagMinutes: number | null;
  onChange: (next: { reminders: number[]; nagMinutes: number | null }) => void;
}) {
  const toggle = (minutes: number) => {
    const next = reminders.includes(minutes)
      ? reminders.filter((m) => m !== minutes)
      : [...reminders, minutes].slice(-MAX_REMINDERS);
    onChange({ reminders: next.sort((a, b) => b - a), nagMinutes });
  };
  return (
    <View style={styles.block}>
      <AppText variant="bodyStrong">Reminders</AppText>
      <AppText variant="caption" tone="secondary">
        Pick as many as you like. None picked: no reminder, the task still shows on Today.
      </AppText>
      <ChoiceChips
        label="Reminders"
        choices={REMINDER_CHOICES.map((m) => ({ value: m, label: describeOffset(m) }))}
        selected={reminders}
        onToggle={toggle}
        testID="reminder"
      />
      <AppText variant="bodyStrong" style={styles.gap}>
        Remind until done
      </AppText>
      <AppText variant="caption" tone="secondary">
        After the due time, again and again (up to 6 times) until you tick it off.
      </AppText>
      <ChoiceChips
        single
        label="Remind until done"
        choices={[
          { value: OFF, label: 'Off' },
          ...NAG_CHOICES.map((m) => ({ value: String(m), label: describeNag(m) })),
        ]}
        selected={[nagMinutes ? String(nagMinutes) : OFF]}
        onToggle={(v) => onChange({ reminders, nagMinutes: v === OFF ? null : Number(v) })}
        testID="nag"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  gap: { marginTop: space.sm },
});
