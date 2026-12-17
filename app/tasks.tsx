import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  ListRow,
  Screen,
  SectionHeader,
  Segmented,
  Sheet,
  TextField,
} from '@/components';
import type { Chore } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { addChore, queryChores, queryHistory, querySchedule } from '@/features/chores/repo';
import { addDays, dayName, describeRule, localDate, parseRule } from '@/features/chores/rules';
import { ChoreEditor } from '@/features/chores/ui/ChoreEditor';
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
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const data = useDbQuery(
    () => ({
      week: querySchedule(
        new Date(now.getTime() - 86_400_000),
        new Date(now.getTime() + 8 * 86_400_000),
      ),
      chores: queryChores(),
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
        action={{ label: 'Add', onPress: () => setAdding(true) }}
      />
      {data.chores.map((c) => (
        <ListRow
          key={c.id}
          title={c.title}
          subtitle={`${c.is_active ? '' : 'Paused · '}${describeRule(parseRule(c.rule))}`}
          dim={!c.is_active}
          onPress={() => setEditing(c)}
          testID={`chore-${c.title}`}
        />
      ))}
    </Card>
  );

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
            {history}
          </View>
          <View style={styles.col}>{regular}</View>
        </View>
      ) : (
        <>
          {schedule}
          {regular}
          {history}
        </>
      )}
      <ChoreEditor key={editing?.id ?? 'none'} chore={editing} onClose={() => setEditing(null)} />
      <Sheet visible={adding} title="New task" onClose={() => setAdding(false)}>
        <TextField
          label="Name"
          value={newTitle}
          onChangeText={setNewTitle}
          placeholder="Water the plants"
        />
        <AppText tone="secondary">
          It starts weekly on Saturday at 10:00. Change days and time after adding.
        </AppText>
        <Button
          label="Add task"
          icon="plus"
          disabled={!newTitle.trim()}
          onPress={() => {
            addChore(newTitle, { type: 'weekdays', days: [6], time: '10:00' }, null);
            setNewTitle('');
            setAdding(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.xl },
});
