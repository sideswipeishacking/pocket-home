import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  IconButton,
  ListRow,
  Screen,
  SectionHeader,
  Segmented,
  Stepper,
  TextField,
  TimeInput,
} from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import {
  addCollections,
  addWasteType,
  deleteCollection,
  deleteWasteType,
  queryWaste,
} from '@/features/chores/repo';
import { DEFAULT_WORK_START, dayName } from '@/features/chores/rules';
import { readPrefs, readScheduleContext, readSettings } from '@/features/household/context';
import {
  addException,
  clearWorkDay,
  deleteException,
  setWorkHours,
  updatePrefs,
  updateSettings,
} from '@/features/household/repo';
import { confirmAction } from '@/lib/confirm';
import { currentUserId } from '@/lib/user';
import { colors, space } from '@/theme';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function ScheduleSettings() {
  const data = useDbQuery(
    () => {
      const userId = currentUserId();
      return {
        prefs: readPrefs(userId),
        settings: readSettings(userId),
        ctx: readScheduleContext(userId),
        waste: queryWaste(),
      };
    },
    [
      'notification_prefs',
      'household_settings',
      'school_timetable',
      'school_exceptions',
      'waste_types',
      'waste_collections',
    ],
    [],
  );
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kind, setKind] = useState<'holiday' | 'override'>('holiday');
  const [overrideStart, setOverrideStart] = useState(DEFAULT_WORK_START);
  const [overrideTime, setOverrideTime] = useState('12:00');
  const [note, setNote] = useState('');
  const [exceptionError, setExceptionError] = useState<string | null>(null);
  const [wasteName, setWasteName] = useState('');
  const [dates, setDates] = useState<Record<string, string>>({});
  const [dateError, setDateError] = useState<string | null>(null);

  const workDay = (weekday: number) => data.ctx.timetable.find((t) => t.weekday === weekday);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="schedule-settings">
      <Card>
        <SectionHeader title="Wake times" icon="clock" iconColour={colors.accent.cyan} />
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TimeInput
              label="Weekdays"
              value={data.prefs.wake_time_weekday}
              onCommit={(t) => updatePrefs({ wake_time_weekday: `${t}:00` })}
            />
          </View>
          <View style={styles.flex}>
            <TimeInput
              label="Weekends"
              value={data.prefs.wake_time_weekend}
              onCommit={(t) => updatePrefs({ wake_time_weekend: `${t}:00` })}
            />
          </View>
        </View>
        <AppText variant="caption" tone="secondary">
          Morning airing moves to your wake time if that is later.
        </AppText>
      </Card>

      <Card>
        <SectionHeader title="Work times" icon="calendar" iconColour={colors.accent.lilac} />
        <AppText variant="caption" tone="secondary">
          Nothing is scheduled or sent while you work: a reminder that would fall inside these hours
          moves to finish time + travel time. After-work airing uses the same times.
        </AppText>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => {
          const row = workDay(d);
          if (!row) {
            return (
              <ListRow
                key={d}
                title={dayName(d)}
                subtitle="No work"
                trailing={
                  <Button
                    label="Add hours"
                    variant="ghost"
                    fullWidth={false}
                    onPress={() => setWorkHours(d, `${DEFAULT_WORK_START}:00`, '16:30:00')}
                    testID={`work-add-${d}`}
                  />
                }
                chevron={false}
              />
            );
          }
          const start = row.start_time ?? `${DEFAULT_WORK_START}:00`;
          return (
            <View key={d} style={styles.workDay}>
              <View style={styles.row}>
                <AppText variant="bodyStrong" style={styles.flex}>
                  {dayName(d)}
                </AppText>
                <IconButton
                  icon="close"
                  accessibilityLabel={`No work on ${dayName(d)}`}
                  onPress={() => clearWorkDay(d)}
                />
              </View>
              <View style={styles.pair}>
                <View style={styles.flex}>
                  <TimeInput
                    label="Start"
                    value={start}
                    hint={row.start_time ? undefined : 'Assumed, not set yet'}
                    onCommit={(t) => setWorkHours(d, `${t}:00`, row.finish_time)}
                    testID={`start-${d}`}
                  />
                </View>
                <View style={styles.flex}>
                  <TimeInput
                    label="Finish"
                    value={row.finish_time}
                    onCommit={(t) => setWorkHours(d, start, `${t}:00`)}
                    testID={`finish-${d}`}
                  />
                </View>
              </View>
            </View>
          );
        })}
        <Stepper
          label="Travel time (minutes)"
          value={data.settings.travel_offset_minutes}
          min={0}
          max={180}
          step={5}
          onChange={(v) => updateSettings({ travel_offset_minutes: v })}
        />
      </Card>

      <Card>
        <SectionHeader title="Days off and changed hours" icon="star" />
        {data.ctx.exceptions.length === 0 ? <AppText tone="secondary">None.</AppText> : null}
        {data.ctx.exceptions
          .slice()
          .sort((a, b) => a.starts_on.localeCompare(b.starts_on))
          .map((e) => {
            const full = e as typeof e & { id?: string; note?: string | null };
            return (
              <ListRow
                key={`${e.starts_on}-${e.ends_on}-${e.kind}`}
                title={`${e.starts_on}${e.ends_on !== e.starts_on ? ` – ${e.ends_on}` : ''}`}
                subtitle={`${e.kind === 'holiday' ? 'Day off' : `Work ${e.start_time ? `${e.start_time.slice(0, 5)}–` : 'until '}${e.finish_time?.slice(0, 5)}`}${full.note ? ` · ${full.note}` : ''}`}
                trailing={
                  full.id ? (
                    <IconButton
                      icon="trash"
                      accessibilityLabel="Remove"
                      onPress={() => deleteException(full.id!)}
                    />
                  ) : null
                }
                chevron={false}
              />
            );
          })}
        <Segmented
          label="Kind"
          options={[
            { value: 'holiday', label: 'Day off' },
            { value: 'override', label: 'Different hours' },
          ]}
          value={kind}
          onChange={setKind}
        />
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TextField
              label="From"
              value={from}
              onChangeText={setFrom}
              placeholder={today}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label="To"
              optional
              value={to}
              onChangeText={setTo}
              placeholder={today}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>
        {kind === 'override' ? (
          <View style={styles.pair}>
            <View style={styles.flex}>
              <TimeInput label="Work starts" value={overrideStart} onCommit={setOverrideStart} />
            </View>
            <View style={styles.flex}>
              <TimeInput label="Work ends" value={overrideTime} onCommit={setOverrideTime} />
            </View>
          </View>
        ) : null}
        <TextField
          label="Note"
          optional
          value={note}
          onChangeText={setNote}
          placeholder="Holiday"
        />
        {exceptionError ? <AppText tone="danger">{exceptionError}</AppText> : null}
        <Button
          label="Add"
          variant="secondary"
          icon="plus"
          onPress={() => {
            const end = to.trim() || from.trim();
            if (!DATE.test(from.trim()) || !DATE.test(end) || end < from.trim()) {
              setExceptionError('Dates look like 2027-02-01, and “To” can’t be before “From”.');
              return;
            }
            addException(
              from.trim(),
              end,
              kind,
              kind === 'override' ? `${overrideTime}:00` : null,
              note.trim() || null,
              kind === 'override' ? `${overrideStart}:00` : null,
            );
            setFrom('');
            setTo('');
            setNote('');
            setExceptionError(null);
          }}
        />
      </Card>

      <Card>
        <SectionHeader title="Waste collection" icon="trash" iconColour={colors.accent.mint} />
        <AppText variant="caption" tone="secondary">
          Enter the dates from your municipality’s calendar. Pocket Home doesn’t fetch them.
        </AppText>
        {data.waste.types.map((t) => {
          const upcoming = data.waste.collections.filter(
            (c) => c.waste_type_id === t.id && c.collection_date >= today,
          );
          return (
            <View key={t.id} style={styles.waste}>
              <View style={styles.row}>
                <AppText variant="bodyStrong" style={styles.flex}>
                  {t.name}
                </AppText>
                <IconButton
                  icon="trash"
                  accessibilityLabel={`Remove ${t.name}`}
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: `Remove ${t.name}?`,
                      message: 'Its collection dates are removed too.',
                      confirmLabel: 'Remove',
                      destructive: true,
                    });
                    if (ok) deleteWasteType(t.id);
                  }}
                />
              </View>
              {upcoming.slice(0, 6).map((c) => (
                <ListRow
                  key={c.id}
                  title={c.collection_date}
                  subtitle={c.ready_at ? 'Marked as out' : null}
                  trailing={
                    <IconButton
                      icon="close"
                      accessibilityLabel={`Remove ${c.collection_date}`}
                      onPress={() => deleteCollection(c.id)}
                    />
                  }
                  chevron={false}
                />
              ))}
              {upcoming.length > 6 ? (
                <AppText
                  variant="caption"
                  tone="secondary">{`+${upcoming.length - 6} more`}</AppText>
              ) : null}
              <TextField
                label="Add dates"
                hint="One or more, separated by commas: 2027-01-14, 2027-01-28"
                value={dates[t.id] ?? ''}
                onChangeText={(v) => setDates({ ...dates, [t.id]: v })}
                keyboardType="numbers-and-punctuation"
              />
              <Button
                label="Add dates"
                variant="secondary"
                fullWidth={false}
                onPress={() => {
                  const list = (dates[t.id] ?? '')
                    .split(/[,\s]+/)
                    .map((d) => d.trim())
                    .filter(Boolean);
                  if (list.length === 0 || list.some((d) => !DATE.test(d))) {
                    setDateError('Dates look like 2027-01-14.');
                    return;
                  }
                  addCollections(t.id, list);
                  setDates({ ...dates, [t.id]: '' });
                  setDateError(null);
                }}
              />
            </View>
          );
        })}
        {dateError ? <AppText tone="danger">{dateError}</AppText> : null}
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TextField
              label="New bin type"
              value={wasteName}
              onChangeText={setWasteName}
              placeholder="Restmüll"
            />
          </View>
        </View>
        <Button
          label="Add bin type"
          variant="secondary"
          icon="plus"
          disabled={!wasteName.trim()}
          onPress={() => {
            addWasteType(wasteName.trim(), null);
            setWasteName('');
          }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  workDay: {
    gap: space.xs,
    paddingBottom: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  waste: {
    gap: space.sm,
    paddingBottom: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
});
