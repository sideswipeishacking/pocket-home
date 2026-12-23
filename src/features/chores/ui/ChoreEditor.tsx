/**
 * Add or edit a task: name, how it repeats, its own reminders, what it needs from the inventory.
 * Default tasks can be removed (and brought back from the Tasks page); added tasks are deleted.
 * Render with key={chore.id}.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Segmented,
  Sheet,
  Stepper,
  TextField,
  TimeInput,
  ToggleRow,
} from '@/components';
import { DatePickerSheet } from '@/components/DatePickerSheet';
import type { Chore, ChoreSupply } from '@/db/schema';
import { reminderOffsets } from '@/features/chores/reminders';
import {
  addChore,
  deleteChore,
  isDefaultChore,
  removeChore,
  updateChore,
} from '@/features/chores/repo';
import {
  dayName,
  describeRule,
  isoWeekday,
  ordinalDay,
  parseRule,
  type Rule,
} from '@/features/chores/rules';
import { confirmAction } from '@/lib/confirm';
import { colors, radius, space, touchTarget } from '@/theme';

import { RemindersEditor } from './RemindersEditor';
import { SuppliesEditor } from './SuppliesEditor';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** How a task repeats, as offered when adding or editing one. */
type Repeat = 'once' | 'weekdays' | 'days' | 'weeks' | 'monthly';
const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'once', label: 'Once' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'days', label: 'Every few days' },
  { value: 'weeks', label: 'Every few weeks' },
  { value: 'monthly', label: 'Monthly' },
];

function repeatOf(rule: Rule | null): Repeat | null {
  switch (rule?.type) {
    case 'once':
      return 'once';
    case 'weekdays':
      return 'weekdays';
    case 'every_n_days':
      return 'days';
    case 'every_n_weeks':
      return 'weeks';
    case 'monthly_day':
    case 'nth_weekday':
      return 'monthly';
    default:
      return null;
  }
}

function ruleFor(repeat: Repeat, time: string, today: string): Rule {
  const weekday = isoWeekday(today);
  const month = Number(today.slice(5, 7));
  switch (repeat) {
    case 'once':
      return { type: 'once', date: today, time };
    case 'weekdays':
      return { type: 'weekdays', days: [weekday], time };
    case 'days':
      return { type: 'every_n_days', days: 3, time };
    case 'weeks':
      return { type: 'every_n_weeks', weeks: 2, weekday, time };
    case 'monthly':
      return {
        type: 'monthly_day',
        day: Number(today.slice(8, 10)),
        time,
        everyMonths: 1,
        startMonth: month,
      };
  }
}

/** A blank task for the "New task" sheet (saved only when the person taps Add). */
export function draftChore(today: string): Chore {
  return {
    id: 'new',
    user_id: '',
    title: '',
    cadence: 'custom',
    interval_days: null,
    anchor_date: today,
    preferred_time: '10:00',
    window_minutes: 30,
    is_active: true,
    kind: 'custom',
    rule: { type: 'weekdays', days: [isoWeekday(today)], time: '10:00' },
    checklist: [],
    sort_order: 0,
    reminders: null,
    nag_minutes: null,
    supplies: [],
    removed_at: null,
    created_at: null,
  };
}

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

/** A date shown as a button that opens the calendar. */
function DateField({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  onChange: (date: string) => void;
  testID?: string;
}) {
  const [open, setOpen] = useState(false);
  const date = new Date(`${value}T12:00:00`);
  return (
    <View style={styles.dateField}>
      <AppText variant="bodyStrong">{label}</AppText>
      <Button
        label={date.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}
        icon="calendar"
        variant="secondary"
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <DatePickerSheet
        visible={open}
        title={label}
        value={date}
        onClose={() => setOpen(false)}
        onPick={(d) => {
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          onChange(`${y}-${m}-${day}`);
          setOpen(false);
        }}
      />
    </View>
  );
}

export function ChoreEditor({
  chore,
  isNew = false,
  today,
  onClose,
}: {
  chore: Chore | null;
  /** A draft from draftChore(): Save adds it. */
  isNew?: boolean;
  /** Local date (yyyy-MM-dd), for new schedules. */
  today: string;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(chore?.title ?? '');
  const [rule, setRule] = useState<Rule | null>(() => (chore ? parseRule(chore.rule) : null));
  const [active, setActive] = useState(chore?.is_active ?? true);
  const [window, setWindow] = useState(chore?.window_minutes ?? 30);
  const [anchor, setAnchor] = useState(chore?.anchor_date ?? today);
  const [checklist, setChecklist] = useState(chore?.checklist.join(', ') ?? '');
  const [reminders, setReminders] = useState<number[]>(() => reminderOffsets(chore?.reminders));
  const [nag, setNag] = useState<number | null>(chore?.nag_minutes ?? null);
  const [supplies, setSupplies] = useState<ChoreSupply[]>(chore?.supplies ?? []);
  const [error, setError] = useState<string | null>(null);

  if (!chore) return null;
  const repeat = repeatOf(rule);
  // Bin day and weekend prep reminders have their own wording; their timing is all there is.
  const ownReminders = chore.kind !== 'collection' && !chore.kind.startsWith('weekend_prep');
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
    const usesAnchor = rule?.type === 'every_n_weeks' || rule?.type === 'every_n_days';
    const values = {
      title: title.trim(),
      rule: (rule ?? chore.rule) as Record<string, unknown>,
      is_active: active,
      window_minutes: window,
      anchor_date: usesAnchor ? anchor || today : chore.anchor_date,
      checklist: checklist
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      preferred_time: times[0] ?? null,
      reminders: ownReminders ? reminders : chore.reminders,
      nag_minutes: ownReminders ? nag : chore.nag_minutes,
      supplies,
    };
    if (isNew) {
      if (!rule) return setError('Choose how often it repeats.');
      addChore({
        title: values.title,
        rule,
        anchorDate: values.anchor_date,
        reminders: values.reminders,
        nagMinutes: values.nag_minutes,
        supplies,
        checklist: values.checklist,
        windowMinutes: window,
      });
    } else {
      updateChore(chore.id, values);
    }
    onClose();
  };

  const time = times[0] ?? '10:00';

  return (
    <Sheet visible title={isNew ? 'New task' : 'Edit task'} onClose={onClose} testID="chore-editor">
      <TextField
        label="Name"
        value={title}
        onChangeText={setTitle}
        placeholder="Water the plants"
        testID="chore-name"
      />
      {repeat ? (
        <Segmented
          label="Repeats"
          scrollable
          options={REPEATS}
          value={repeat}
          onChange={(next) => {
            if (next === repeat) return;
            setRule(ruleFor(next, time, today));
            if (next === 'days' || next === 'weeks') setAnchor(today);
          }}
        />
      ) : null}
      <AppText tone="secondary">{describeRule(rule)}</AppText>
      {rule?.type === 'once' ? (
        <>
          <DateField
            label="Date"
            value={rule.date}
            onChange={(date) => setRule({ ...rule, date })}
            testID="chore-once-date"
          />
          <TimeInput
            label="Time"
            value={rule.time}
            onCommit={(t) => setRule({ ...rule, time: t })}
          />
        </>
      ) : null}
      {rule?.type === 'weekdays' ? (
        <>
          <DayPicker days={rule.days} onChange={(days) => setRule({ ...rule, days })} />
          <TimeInput
            label="Time"
            value={rule.time}
            onCommit={(t) => setRule({ ...rule, time: t })}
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
        <AppText tone="secondary">Times come from your work times in Settings › Schedule.</AppText>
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
            onCommit={(t) => setRule({ ...rule, time: t })}
          />
          <DateField label="Starting from the week of" value={anchor} onChange={setAnchor} />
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
            onCommit={(t) => setRule({ ...rule, time: t })}
          />
          <DateField label="Starting on" value={anchor} onChange={setAnchor} />
        </>
      ) : null}
      {rule?.type === 'monthly_day' || rule?.type === 'nth_weekday' ? (
        <Segmented
          label="Monthly on"
          options={[
            { value: 'day', label: 'A date' },
            { value: 'weekday', label: 'A weekday' },
          ]}
          value={rule.type === 'monthly_day' ? 'day' : 'weekday'}
          onChange={(v) =>
            setRule(
              v === 'day'
                ? {
                    type: 'monthly_day',
                    day: Number(today.slice(8, 10)),
                    time: rule.time,
                    everyMonths: rule.everyMonths,
                    startMonth: rule.startMonth,
                  }
                : {
                    type: 'nth_weekday',
                    nth: Math.min(4, Math.ceil(Number(today.slice(8, 10)) / 7)),
                    weekday: isoWeekday(today),
                    time: rule.time,
                    everyMonths: rule.everyMonths,
                    startMonth: rule.startMonth,
                  },
            )
          }
        />
      ) : null}
      {rule?.type === 'monthly_day' ? (
        <Stepper
          label="Day of the month"
          value={rule.day}
          min={1}
          max={31}
          onChange={(day) => setRule({ ...rule, day })}
          format={(n) => (n >= 29 ? `${ordinalDay(n)} (or last day)` : ordinalDay(n))}
        />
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
        </>
      ) : null}
      {rule?.type === 'monthly_day' || rule?.type === 'nth_weekday' ? (
        <>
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
            onCommit={(t) => setRule({ ...rule, time: t })}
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
      {ownReminders ? (
        <RemindersEditor
          reminders={reminders}
          nagMinutes={nag}
          onChange={(next) => {
            setReminders(next.reminders);
            setNag(next.nagMinutes);
          }}
        />
      ) : null}
      {chore.kind !== 'collection' ? (
        <SuppliesEditor supplies={supplies} onChange={setSupplies} />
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
      {isNew ? null : (
        <ToggleRow
          label="Active"
          description="Off: no reminders and not shown on Today."
          value={active}
          onChange={setActive}
        />
      )}
      {error ? <AppText tone="danger">{error}</AppText> : null}
      <Button
        label={isNew ? 'Add task' : 'Save task'}
        icon={isNew ? 'plus' : 'check'}
        onPress={save}
        testID="chore-save"
      />
      {isNew ? null : isDefaultChore(chore) ? (
        <Button
          label="Remove task"
          variant="ghost"
          icon="trash"
          onPress={async () => {
            const ok = await confirmAction({
              title: `Remove “${chore.title}”?`,
              message:
                'Its reminders stop and it leaves Today. You can bring it back, with its history, under Removed default tasks on the Tasks page.',
              confirmLabel: 'Remove',
              destructive: true,
            });
            if (ok) {
              removeChore(chore.id);
              onClose();
            }
          }}
          testID="chore-remove"
        />
      ) : (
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
          testID="chore-delete"
        />
      )}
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
  dateField: { gap: space.xs },
});
