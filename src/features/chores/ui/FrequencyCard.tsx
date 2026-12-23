/**
 * "How often": for a chosen period, each task's done count against how often it was planned,
 * as a bar per task. The household shares one sign-in, so there is no per-person split.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, ProgressBar, SectionHeader, Segmented } from '@/components';
import { DatePickerSheet } from '@/components/DatePickerSheet';
import { useDbQuery } from '@/db/useDbQuery';
import { doneShare, taskFrequency, type FrequencyRow } from '@/features/chores/frequency';
import { addDays, atLocal } from '@/features/chores/rules';
import { colors, space } from '@/theme';

type Period = '7' | '30' | '365' | 'custom';
const PERIODS: { value: Period; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '365', label: '12 months' },
  { value: 'custom', label: 'Choose dates' },
];

const TABLES = [
  'chores',
  'chore_occurrences',
  'household_settings',
  'school_timetable',
  'school_exceptions',
] as const;

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const shortDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

function rowDetail(r: FrequencyRow): string {
  const parts: string[] = [];
  if (r.skipped > 0) parts.push(`${r.skipped} skipped`);
  if (r.planned > r.done + r.skipped) parts.push(`${r.planned - r.done - r.skipped} missed`);
  if (r.upcoming > 0) parts.push(`${r.upcoming} still to come`);
  if (r.done > r.planned) parts.push('more than planned');
  return parts.join(' · ');
}

export function FrequencyCard({ today, tz, now }: { today: string; tz: string; now: Date }) {
  const [period, setPeriod] = useState<Period>('30');
  const [range, setRange] = useState<{ from: string; to: string }>({
    from: addDays(today, -29),
    to: today,
  });
  const [picking, setPicking] = useState(false);

  const span =
    period === 'custom' ? range : { from: addDays(today, -(Number(period) - 1)), to: today };
  const from = atLocal(span.from, '00:00', tz);
  const to = atLocal(addDays(span.to, 1), '00:00', tz);

  const summary = useDbQuery(() => taskFrequency(from, to, now), TABLES, [
    from.getTime(),
    to.getTime(),
    now,
  ]);
  const share = summary.planned > 0 ? Math.round((summary.done / summary.planned) * 100) : null;

  return (
    <Card testID="task-frequency">
      <SectionHeader title="How often" icon="calendar" />
      <Segmented
        label="Period"
        options={PERIODS}
        value={period}
        onChange={(p) => {
          setPeriod(p);
          if (p === 'custom') setPicking(true);
        }}
        scrollable
      />
      {period === 'custom' ? (
        <Button
          label={`${shortDate(span.from)} – ${shortDate(span.to)}`}
          icon="calendar"
          variant="secondary"
          onPress={() => setPicking(true)}
          testID="frequency-dates"
        />
      ) : null}
      <AppText tone="secondary">
        {share === null
          ? 'Nothing was planned in this period.'
          : `Done ${summary.done} of ${summary.planned} planned (${share}%), ${shortDate(span.from)} to ${shortDate(span.to)}.`}
      </AppText>
      {summary.rows.map((r) => {
        const detail = rowDetail(r);
        return (
          <View key={r.choreId} style={styles.row} testID={`frequency-${r.title}`}>
            <View style={styles.head}>
              <AppText variant="bodyStrong" style={styles.title} numberOfLines={1}>
                {r.title}
              </AppText>
              <AppText variant="bodyStrong">{`${r.done} of ${r.planned}`}</AppText>
            </View>
            <ProgressBar
              value={doneShare(r)}
              colour={colors.accent.mint}
              overColour={colors.accent.mint}
              label={r.title}
              valueText={`Done ${r.done} of ${r.planned} planned`}
              height={10}
              animateIn={false}
            />
            {detail ? (
              <AppText variant="caption" tone="secondary">
                {detail}
              </AppText>
            ) : null}
          </View>
        );
      })}
      <DatePickerSheet
        visible={picking}
        title="Period"
        range={{ from: new Date(`${range.from}T12:00:00`), to: new Date(`${range.to}T12:00:00`) }}
        onClose={() => setPicking(false)}
        onPickRange={(a, b) => {
          setRange({ from: ymd(a), to: ymd(b) });
          setPicking(false);
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.xs, paddingTop: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
});
