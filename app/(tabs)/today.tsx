import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  ListRow,
  PixelIcon,
  ProgressBar,
  Screen,
  SectionHeader,
  StateBadge,
  SyncPill,
  Tag,
} from '@/components';
import { TabHeader } from '@/components/TabHeader';
import { useDbQuery } from '@/db/useDbQuery';
import { isSyntheticEmail } from '@/features/auth/credentials';
import { useSession, useUsername } from '@/features/auth/session-store';
import { openAlerts } from '@/features/alerts/repo';
import {
  completeOccurrence,
  queryToday,
  skipOccurrence,
  snoozeOccurrence,
  toggleWeekendItem,
  weekendPrep,
  xpFromHistory,
} from '@/features/chores/repo';
import { localTime } from '@/features/chores/rules';
import { OccurrenceRow } from '@/features/chores/ui/OccurrenceRow';
import { readPrefs, readScheduleContext, readSettings } from '@/features/household/context';
import { productTotals, queryItems } from '@/features/inventory/repo';
import { permissionStatus } from '@/features/notifications/setup';
import { addProductToDefaultList } from '@/features/shopping/repo';
import { useLayout } from '@/lib/useLayout';
import { useNow } from '@/lib/useNow';
import { currentUserId } from '@/lib/user';
import { SpriteView } from '@/sprites';
import { colors, radius, space, touchTarget } from '@/theme';

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  if (hour >= 18 && hour < 23) return 'Good evening';
  return 'Hello';
}

const TABLES = [
  'chores',
  'chore_occurrences',
  'school_timetable',
  'school_exceptions',
  'household_settings',
  'notification_prefs',
  'waste_collections',
  'stock_alerts',
  'stock_items',
  'products',
] as const;

export default function Today() {
  const session = useSession();
  const username = useUsername();
  const now = useNow();
  const { isTabletLayout } = useLayout();
  const user = session?.user;
  const needsRecoveryEmail = isSyntheticEmail(user?.email) && !user?.new_email;
  const [remindersOn, setRemindersOn] = useState<boolean | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void permissionStatus()
      .then((s) => setRemindersOn(s === 'granted'))
      .catch(() => setRemindersOn(null));
  }, [now]);

  const data = useDbQuery(
    () => {
      const userId = currentUserId();
      const ctx = readScheduleContext(userId);
      const today = queryToday(now);
      const totals = productTotals(queryItems());
      const alerts = openAlerts()
        .map((a) => ({
          alert: a,
          total: totals.find((t) => t.product.id === a.product_id) ?? null,
        }))
        .filter((a) => a.total);
      return {
        tz: ctx.timeZone,
        today,
        prep: weekendPrep(now),
        alerts,
        xp: readSettings(userId).xp_enabled ? xpFromHistory() : null,
        prefs: readPrefs(userId),
      };
    },
    TABLES,
    [now],
  );

  const open = data.today.filter((o) => o.status === 'open' || o.status === 'snoozed');
  const upcoming = open.filter((o) => o.dueAt.getTime() + o.windowMinutes * 60_000 > now.getTime());
  const next = upcoming.find((o) => !o.kind.startsWith('airing')) ?? upcoming[0] ?? null;
  const airing = data.today.filter((o) => o.kind.startsWith('airing'));
  const showPrep = !!data.prep.preview && data.prep.items.length > 0;
  const uniqueAlerts = data.alerts.filter(
    (a, i) => data.alerts.findIndex((b) => b.alert.product_id === a.alert.product_id) === i,
  );

  const nextCard = (
    <Card testID="today-next">
      <SectionHeader
        title="Next task"
        icon="clock"
        iconColour={colors.accent.cyan}
        action={{ label: 'View all', onPress: () => router.push('/tasks') }}
      />
      {next ? (
        <>
          <AppText variant="heading">{next.title}</AppText>
          <AppText tone="secondary">{`${localTime(next.dueAt, data.tz)}–${localTime(new Date(next.dueAt.getTime() + next.windowMinutes * 60_000), data.tz)} · ${next.reason}`}</AppText>
          {next.checklist.length > 0 && !next.kind.startsWith('weekend') ? (
            <AppText tone="secondary">{next.checklist.join(' · ')}</AppText>
          ) : null}
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button
                label="Done"
                icon="check"
                onPress={() => void completeOccurrence(next)}
                testID="today-done"
              />
            </View>
            <View style={styles.action}>
              <Button
                label="Snooze 15 min"
                variant="secondary"
                onPress={() =>
                  void snoozeOccurrence(next, 15).then(() =>
                    setNote(`${next.title}: snoozed 15 minutes.`),
                  )
                }
              />
            </View>
            <View style={styles.action}>
              <Button label="Skip" variant="ghost" onPress={() => void skipOccurrence(next)} />
            </View>
          </View>
        </>
      ) : (
        <EmptyState
          illustration="nothing-due"
          title="Nothing else due today"
          body="Your schedule is in Tasks. Reminders follow the times you set."
        />
      )}
      {note ? <InlineMessage tone="success" message={note} /> : null}
    </Card>
  );

  const airingCard =
    airing.length > 0 ? (
      <Card>
        <SectionHeader title="Airing" icon="wind" iconColour={colors.accent.cyan} />
        {airing.map((o) => (
          <OccurrenceRow key={`${o.choreId}-${o.dueAt.toISOString()}`} occ={o} timeZone={data.tz} />
        ))}
      </Card>
    ) : null;

  const prepCard = showPrep ? (
    <Card testID="today-weekend">
      <SectionHeader
        title="Weekend prep"
        icon="star"
        detail={`${data.prep.items.length - data.prep.unfinished.length}/${data.prep.items.length}`}
      />
      {data.prep.items.map((item) => {
        const done = data.prep.done.has(item);
        return (
          <Pressable
            key={item}
            onPress={() => void toggleWeekendItem(item, now)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={item}
            style={styles.checkRow}>
            <View style={[styles.box, done ? styles.boxOn : null]}>
              {done ? <PixelIcon name="check" size={16} color={colors.text.onAccent} /> : null}
            </View>
            <AppText style={[styles.flex, done ? styles.struck : null]}>{item}</AppText>
          </Pressable>
        );
      })}
    </Card>
  ) : null;

  const alertsCard = (
    <Card testID="today-alerts">
      <SectionHeader
        title="Stock alerts"
        icon="warning"
        detail={uniqueAlerts.length ? String(uniqueAlerts.length) : undefined}
      />
      {uniqueAlerts.length === 0 ? (
        <AppText tone="secondary">
          No alerts. Alerts come only from counts you recorded and minimums you set.
        </AppText>
      ) : (
        uniqueAlerts.slice(0, 8).map(({ alert, total }) => (
          <ListRow
            key={alert.id}
            title={total!.product.name}
            subtitle={alert.message}
            leading={<SpriteView product={total!.product} size={40} />}
            trailing={
              alert.level === 'forecast' ? (
                <Tag label="Estimate" tone="info" />
              ) : (
                <StateBadge state={total!.state} compact />
              )
            }
            onPress={() =>
              router.push({ pathname: '/item/[id]', params: { id: total!.rows[0]!.item.id } })
            }
            onLongPress={() => {
              const { added } = addProductToDefaultList(total!.product.id);
              setNote(
                added
                  ? `${total!.product.name} added to your list.`
                  : `${total!.product.name} is already on your list.`,
              );
            }}
            accessibilityHint="Opens the item. Long press adds it to the shopping list."
          />
        ))
      )}
    </Card>
  );

  const todayList = (
    <Card>
      <SectionHeader
        title="Today"
        icon="calendar"
        iconColour={colors.accent.lilac}
        detail={`${data.today.filter((o) => o.status === 'done').length}/${data.today.length} done`}
      />
      {data.today.filter((o) => !o.kind.startsWith('airing')).length === 0 ? (
        <AppText tone="secondary">No other tasks today.</AppText>
      ) : (
        data.today
          .filter((o) => !o.kind.startsWith('airing'))
          .map((o) => (
            <OccurrenceRow
              key={`${o.choreId}-${o.dueAt.toISOString()}`}
              occ={o}
              timeZone={data.tz}
            />
          ))
      )}
    </Card>
  );

  const xpCard = data.xp ? (
    <View style={styles.xp}>
      <AppText variant="bodyStrong">{`LV ${data.xp.level}`}</AppText>
      <View style={styles.flex}>
        <ProgressBar
          value={data.xp.intoLevel / 100}
          label="Level progress"
          valueText={`${data.xp.intoLevel} of 100 XP`}
        />
      </View>
      <AppText variant="caption" tone="secondary">{`${data.xp.intoLevel}/100 XP`}</AppText>
    </View>
  ) : null;

  const reminderNudge =
    remindersOn === false ? (
      <Pressable
        onPress={() => router.push('/permission')}
        accessibilityRole="button"
        style={styles.nudge}
        testID="today-enable-reminders">
        <PixelIcon name="bell" size={20} color={colors.accent.peach} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">Reminders are off</AppText>
          <AppText variant="caption" tone="secondary">
            Turn them on to get airing, chore and stock alerts on time.
          </AppText>
        </View>
        <PixelIcon name="chevron" size={16} color={colors.text.secondary} />
      </Pressable>
    ) : null;

  const recovery = needsRecoveryEmail ? (
    <Card>
      <InlineMessage
        tone="warning"
        title="No recovery email"
        message="If you forget your password, Pocket Home can't reset it. Add an email you can receive codes at."
      />
      <Button
        label="Add recovery email"
        variant="secondary"
        icon="mail"
        onPress={() => router.push('/settings/recovery-email')}
      />
    </Card>
  ) : null;

  return (
    <Screen testID="today-screen">
      <TabHeader
        title="Today"
        subtitle={`${greeting(now.getHours())}${username ? `, ${username}` : ''}.`}
      />
      <SyncPill />
      {xpCard}
      {recovery}
      {reminderNudge}
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {nextCard}
            {airingCard}
            {todayList}
          </View>
          <View style={styles.col}>
            {alertsCard}
            {prepCard}
          </View>
        </View>
      ) : (
        <>
          {nextCard}
          {airingCard}
          {prepCard}
          {alertsCard}
          {todayList}
        </>
      )}
      <AppText variant="caption" tone="secondary" center>
        {`Times in ${data.tz}. Pocket Home shows only what you record.${data.prefs.delivery === 'push' ? ' Reminders are sent by the server.' : ''}`}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1, flexBasis: 120 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touchTarget },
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
  struck: { textDecorationLine: 'line-through', opacity: 0.7 },
  flex: { flex: 1 },
  xp: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  nudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: colors.accent.peach,
    minHeight: touchTarget + 8,
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.xl },
});
