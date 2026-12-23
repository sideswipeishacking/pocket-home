import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, ListRow, Screen, SectionHeader, Segmented } from '@/components';
import type { Chore } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { describeReminders } from '@/features/chores/reminders';
import {
  queryChores,
  queryHistory,
  queryRemovedChores,
  querySchedule,
  restoreChore,
} from '@/features/chores/repo';
import { addDays, dayName, describeRule, localDate, parseRule } from '@/features/chores/rules';
import { ChoreEditor, draftChore } from '@/features/chores/ui/ChoreEditor';
import { FrequencyCard } from '@/features/chores/ui/FrequencyCard';
import { OccurrenceRow } from '@/features/chores/ui/OccurrenceRow';
import { readScheduleContext, readSettings } from '@/features/household/context';
import { XP_RULES } from '@/features/rewards/xp';
import { useLayout } from '@/lib/useLayout';
import { useNow } from '@/lib/useNow';
import { currentUserId } from '@/lib/user';
import { space } from '@/theme';

const TABLES = [
  'chores',
  'chore_occurrences',
  'school_timetable',
  'school_exceptions',
  'household_settings',
  'notification_prefs',
  'waste_collections',
  'waste_types',
] as const;

export default function Tasks() {
  const now = useNow();
  const { isTabletLayout } = useLayout();
  const { tz, xpEnabled } = useDbQuery(
    () => {
      const userId = currentUserId();
      return {
        tz: readScheduleContext(userId).timeZone,
        xpEnabled: readSettings(userId).xp_enabled,
      };
    },
    ['household_settings'],
    [],
  );
  const today = localDate(now, tz);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState<Chore | null>(null);
  const [draft, setDraft] = useState<Chore | null>(null);

  const data = useDbQuery(
    () => ({
      week: querySchedule(
        new Date(now.getTime() - 86_400_000),
        new Date(now.getTime() + 8 * 86_400_000),
      ),
      chores: queryChores(),
      removed: queryRemovedChores(),
      history: queryHistory(40),
    }),
    TABLES,
    [now],
  );
  const forDay = data.week.filter((o) => o.date === day);

  const dayLabel = (d: string) => {
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay() || 7;
    return d === today ? 'Today' : `${dayName(wd).slice(0, 3)} ${Number(d.slice(8))}`;
  };

  const schedule = (
    <Card>
      <Segmented
        label="Day"
        options={days.map((d) => ({ value: d, label: dayLabel(d) }))}
        value={day}
        onChange={setDay}
        scrollable
      />
      {forDay.length === 0 ? (
        <AppText tone="secondary">Nothing scheduled.</AppText>
      ) : (
        forDay.map((o) => (
          <OccurrenceRow
            key={`${o.choreId}-${o.dueAt.toISOString()}`}
            occ={o}
            timeZone={tz}
            xp={xpEnabled ? XP_RULES.task : null}
            onPress={() => setEditing(data.chores.find((c) => c.id === o.choreId) ?? null)}
          />
        ))
      )}
    </Card>
  );

  const regular = (
    <Card>
      <SectionHeader
        title="Regular tasks"
        icon="list"
        action={{ label: 'Add', onPress: () => setDraft(draftChore(today)) }}
      />
      {data.chores.map((c) => {
        const own = c.kind !== 'collection' && !c.kind.startsWith('weekend_prep');
        const parts = [
          `${c.is_active ? '' : 'Paused · '}${describeRule(parseRule(c.rule))}`,
          own ? describeReminders(c.reminders, c.nag_minutes) : null,
          c.supplies.length > 0
            ? `Needs ${c.supplies.length} ${c.supplies.length === 1 ? 'item' : 'items'}`
            : null,
        ];
        return (
          <ListRow
            key={c.id}
            title={c.title}
            subtitle={parts.filter(Boolean).join('\n')}
            dim={!c.is_active}
            onPress={() => setEditing(c)}
            testID={`chore-${c.title}`}
          />
        );
      })}
    </Card>
  );

  const removed =
    data.removed.length > 0 ? (
      <Card testID="removed-tasks">
        <SectionHeader title="Removed default tasks" icon="trash" />
        <AppText tone="secondary">
          Removed tasks give no reminders and stay off Today. Bring one back with its history.
        </AppText>
        {data.removed.map((c) => (
          <ListRow
            key={c.id}
            title={c.title}
            subtitle={describeRule(parseRule(c.rule))}
            dim
            trailing={
              <Button
                label="Bring back"
                variant="secondary"
                onPress={() => restoreChore(c.id)}
                testID={`restore-${c.title}`}
              />
            }
          />
        ))}
      </Card>
    ) : null;

  const frequency = <FrequencyCard today={today} tz={tz} now={now} />;

  const history = (
    <Card>
      <SectionHeader title="Completed" icon="check" />
      {data.history.length === 0 ? (
        <AppText tone="secondary">Nothing completed yet.</AppText>
      ) : (
        data.history.map((h) => (
          <ListRow
            key={h.id}
            title={h.title}
            subtitle={new Date(h.completed_at!).toLocaleString()}
          />
        ))
      )}
    </Card>
  );

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="tasks-screen">
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {schedule}
            {frequency}
            {history}
          </View>
          <View style={styles.col}>
            {regular}
            {removed}
          </View>
        </View>
      ) : (
        <>
          {schedule}
          {regular}
          {frequency}
          {removed}
          {history}
        </>
      )}
      <ChoreEditor
        key={editing?.id ?? 'none'}
        chore={editing}
        today={today}
        onClose={() => setEditing(null)}
      />
      {draft ? (
        <ChoreEditor key="new" chore={draft} isNew today={today} onClose={() => setDraft(null)} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.xl },
});
