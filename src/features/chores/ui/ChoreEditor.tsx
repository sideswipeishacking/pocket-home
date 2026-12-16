/** Edit one task's schedule. Only the fields its rule uses are shown. Render with key={chore.id}. */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Sheet, Stepper, TextField, TimeInput, ToggleRow } from '@/components';
import type { Chore } from '@/db/schema';
import { deleteChore, updateChore } from '@/features/chores/repo';
import { dayName, describeRule, parseRule, type Rule } from '@/features/chores/rules';
import { confirmAction } from '@/lib/confirm';
import { colors, radius, space, touchTarget } from '@/theme';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <View style={styles.days} accessibilityRole="none">
      {[1, 2, 3, 4, 5, 6, 7].map((d) => {
        const on = days.includes(d);
        return (
          <Pressable
            key={d}
            onPress={() => onChange(on ? days.filter((x) => x !== d) : [...days, d].sort())}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={dayName(d)}
            style={[styles.day, on ? styles.dayOn : null]}>
            <AppText variant="bodyStrong" tone={on ? 'onAccent' : 'primary'}>
              {dayName(d).slice(0, 2)}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ChoreEditor({ chore, onClose }: { chore: Chore | null; onClose: () => void }) {
  const [title, setTitle] = useState(chore?.title ?? '');
  const [rule, setRule] = useState<Rule | null>(() => (chore ? parseRule(chore.rule) : null));
  const [active, setActive] = useState(chore?.is_active ?? true);
  const [window, setWindow] = useState(chore?.window_minutes ?? 30);
  const [anchor, setAnchor] = useState(chore?.anchor_date ?? '');
  const [checklist, setChecklist] = useState(chore?.checklist.join(', ') ?? '');
  const [error, setError] = useState<string | null>(null);

  if (!chore) return null;
  const times: string[] = rule
    ? rule.type === 'collection'
      ? [rule.eveningTime, rule.morningTime]
      : 'time' in rule
        ? [rule.time]
        : []
    : [];

  const save = () => {
    if (!title.trim()) return setError('Give the task a name.');
    if (times.some((t) => !TIME.test(t))) return setError('Times must look like 06:30.');
    if (rule?.type === 'weekdays' && rule.days.length === 0)
      return setError('Pick at least one day.');
    if (rule?.type === 'every_n_weeks' && anchor && !/^\d{4}-\d{2}-\d{2}$/.test(anchor))
      return setError('Start date must look like 2027-01-09.');
    updateChore(chore.id, {
      title: title.trim(),
      rule: (rule ?? chore.rule) as Record<string, unknown>,
      is_active: active,
      window_minutes: window,
      anchor_date: rule?.type === 'every_n_weeks' ? anchor || null : chore.anchor_date,
      checklist: checklist
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      preferred_time: times[0] ?? null,
    });
    onClose();
  };

  return (
    <Sheet visible title="Edit task" onClose={onClose} testID="chore-editor">
      <TextField label="Name" value={title} onChangeText={setTitle} />
      <AppText tone="secondary">{describeRule(rule)}</AppText>
      {rule?.type === 'weekdays' ? (
        <>
          <DayPicker days={rule.days} onChange={(days) => setRule({ ...rule, days })} />
          <TimeInput
            label="Time"
            value={rule.time}
            onCommit={(time) => setRule({ ...rule, time })}
          />
          <ToggleRow
            label="Not before wake time"
            description="Moves it to your wake time when that is later."
            value={!!rule.respectWake}
            onChange={(respectWake) => setRule({ ...rule, respectWake })}
          />
        </>
      ) : null}
      {rule?.type === 'school' ? (
        <AppText tone="secondary">
          Times come from the school timetable in Settings › Schedule.
        </AppText>
      ) : null}
      {rule?.type === 'every_n_weeks' ? (
        <>
          <Stepper
            label="Every how many weeks"
            value={rule.weeks}
            min={1}
            max={12}
            onChange={(weeks) => setRule({ ...rule, weeks })}
          />
          <DayPicker
            days={[rule.weekday]}
            onChange={(d) =>
              setRule({ ...rule, weekday: d.find((x) => x !== rule.weekday) ?? rule.weekday })
            }
          />
          <TimeInput
            label="Time"
            value={rule.time}
            onCommit={(time) => setRule({ ...rule, time })}
          />
          <TextField
            label="Start week (a date in it)"
            hint="The week the cycle starts, e.g. 2027-01-09."
            value={anchor}
            onChangeText={setAnchor}
            keyboardType="numbers-and-punctuation"
          />
        </>
      ) : null}
      {rule?.type === 'nth_weekday' ? (
        <>
          <Stepper
            label="Which week of the month"
            value={rule.nth}
            min={1}
            max={4}
            onChange={(nth) => setRule({ ...rule, nth })}
            format={(n) => ['', 'First', 'Second', 'Third', 'Fourth'][n] ?? String(n)}
          />
          <DayPicker
            days={[rule.weekday]}
            onChange={(d) =>
              setRule({ ...rule, weekday: d.find((x) => x !== rule.weekday) ?? rule.weekday })
            }
          />
          <Stepper
            label="Every how many months"
            value={rule.everyMonths}
            min={1}
            max={12}
            onChange={(everyMonths) => setRule({ ...rule, everyMonths })}
          />
          {rule.everyMonths > 1 ? (
            <Stepper
              label="Starting month"
              value={rule.startMonth}
              min={1}
              max={12}
              onChange={(startMonth) => setRule({ ...rule, startMonth })}
              format={(m) => MONTHS[m - 1] ?? String(m)}
            />
          ) : null}
          <TimeInput
            label="Time"
            value={rule.time}
            onCommit={(time) => setRule({ ...rule, time })}
          />
        </>
      ) : null}
      {rule?.type === 'every_n_days' ? (
        <>
          <Stepper
            label="Every how many days"
            value={rule.days}
            min={1}
            max={60}
            onChange={(days) => setRule({ ...rule, days })}
          />
          <TimeInput
            label="Time"
            value={rule.time}
            onCommit={(time) => setRule({ ...rule, time })}
          />
        </>
      ) : null}
      {rule?.type === 'collection' ? (
        <>
          <TimeInput
            label="Evening before"
            value={rule.eveningTime}
            onCommit={(eveningTime) => setRule({ ...rule, eveningTime })}
          />
          <TimeInput
            label="Morning of (if not marked ready)"
            value={rule.morningTime}
            onCommit={(morningTime) => setRule({ ...rule, morningTime })}
          />
        </>
      ) : null}
      <Stepper
        label="Window (minutes)"
        value={window}
        min={5}
        max={240}
        step={5}
        onChange={setWindow}
      />
      <TextField
        label="Checklist"
        optional
        hint="Comma-separated steps, e.g. Vacuum, Bathroom, Towels"
        value={checklist}
        onChangeText={setChecklist}
      />
      <ToggleRow
        label="Active"
        description="Off: no reminders and not shown on Today."
        value={active}
        onChange={setActive}
      />
      {error ? <AppText tone="danger">{error}</AppText> : null}
      <Button label="Save task" icon="check" onPress={save} testID="chore-save" />
      <Button
        label="Delete task"
        variant="ghost"
        icon="trash"
        onPress={async () => {
          const ok = await confirmAction({
            title: `Delete “${chore.title}”?`,
            message: 'Its reminders stop. Completed history is removed with it.',
            confirmLabel: 'Delete',
            destructive: true,
          });
          if (ok) {
            deleteChore(chore.id);
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  day: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayOn: { backgroundColor: colors.accent.mint, borderColor: colors.accent.mint },
});
