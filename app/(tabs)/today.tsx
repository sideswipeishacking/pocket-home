import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  ListRow,
  PixelIcon,
  Screen,
  SectionHeader,
  StateBadge,
  SyncPill,
  Tag,
} from '@/components';
import { AnimatedCheck, Appear, fx } from '@/components/fx';
import { FILL } from '@/components/fx/motion';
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
  type ScheduledItem,
} from '@/features/chores/repo';
import { localTime } from '@/features/chores/rules';
import { OccurrenceRow } from '@/features/chores/ui/OccurrenceRow';
import { SuppliesLine } from '@/features/chores/ui/SuppliesLine';
import { readPrefs, readScheduleContext } from '@/features/household/context';
import { productTotals, queryItems } from '@/features/inventory/repo';
import { permissionStatus } from '@/features/notifications/setup';
import {
  finishedYesterday,
  greetingFor,
  openVersion,
  setShownGreeting,
  shownGreeting,
  subscribeOpens,
  subscribeShownGreeting,
  takeGreeting,
  watchOpens,
} from '@/features/rewards/greeting';
import { readCompletedSince } from '@/features/rewards/history';
import { DailyGreeting } from '@/features/rewards/ui/DailyGreeting';
import { TodayHero } from '@/features/rewards/ui/TodayHero';
import { featureOn, useFeatures } from '@/features/modules/useFeatures';
import { useRewards } from '@/features/rewards/useRewards';
import { XP_RULES } from '@/features/rewards/xp';
import { addProductToDefaultList } from '@/features/shopping/repo';
import { useReduceMotion } from '@/lib/motion';
import { useLayout } from '@/lib/useLayout';
import { useNow } from '@/lib/useNow';
import { currentUserId } from '@/lib/user';
import { SpriteView } from '@/sprites';
import { colors, radius, space, touchTarget } from '@/theme';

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

const keyOf = (o: Pick<ScheduledItem, 'choreId' | 'dueAt'>) =>
  `${o.choreId}-${o.dueAt.toISOString()}`;

export default function Today() {
  const session = useSession();
  const username = useUsername();
  const now = useNow();
  const { isTabletLayout, width } = useLayout();
  const reduceMotion = useReduceMotion();
  const isFocused = useIsFocused();
  const xp = useRewards();
  const { on } = useFeatures();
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
        prefs: readPrefs(userId),
      };
    },
    TABLES,
    [now],
  );

  // "Done" on the next-task card counts at once, until the data that comes back replaces it.
  const [pendingDone, setPendingDone] = useState<{ key: string; data: typeof data } | null>(null);
  const optimisticKey = pendingDone && pendingDone.data === data ? pendingDone.key : null;
  const isDone = (o: ScheduledItem) => o.status === 'done' || keyOf(o) === optimisticKey;

  const counted = data.today.filter((o) => o.status !== 'skipped');
  const doneCount = counted.filter(isDone).length;
  const total = counted.length;
  const left = total - doneCount;
  const allDone = total > 0 && left === 0;

  const open = data.today.filter(
    (o) => (o.status === 'open' || o.status === 'snoozed') && keyOf(o) !== optimisticKey,
  );
  const upcoming = open.filter((o) => o.dueAt.getTime() + o.windowMinutes * 60_000 > now.getTime());
  const next = upcoming.find((o) => !o.kind.startsWith('airing')) ?? upcoming[0] ?? null;
  const airing = data.today.filter((o) => o.kind.startsWith('airing'));
  const showPrep = on.weekend && !!data.prep.preview && data.prep.items.length > 0;
  const uniqueAlerts = data.alerts.filter(
    (a, i) => data.alerts.findIndex((b) => b.alert.product_id === a.alert.product_id) === i,
  );
  const xpOn = xp !== null;

  // Everything due today just got done (not: it already was when Today opened).
  const wasAllDone = useRef(allDone);
  useEffect(() => {
    const finished = allDone && !wasAllDone.current;
    wasAllDone.current = allDone;
    if (!finished || !isFocused) return;
    // After the last tick's own pop.
    const timer = setTimeout(() => fx.confetti(), 380);
    return () => clearTimeout(timer);
  }, [allDone, isFocused]);

  // Daily greeting: once per open (cold start or back after 15+ minutes), while Today is showing.
  const greeting = useSyncExternalStore(subscribeShownGreeting, shownGreeting, shownGreeting);
  const opens = useSyncExternalStore(subscribeOpens, openVersion, openVersion);
  useEffect(() => {
    watchOpens();
    return () => setShownGreeting(null);
  }, []);
  useEffect(() => {
    if (!isFocused || !featureOn('today.greeting') || !takeGreeting()) return;
    let yesterday = 0;
    try {
      const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
      yesterday = finishedYesterday(readCompletedSince(since), new Date(), data.tz);
    } catch {
      yesterday = 0;
    }
    setShownGreeting({ yesterday });
    // Only a new open or coming into view shows it; data changes don't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, opens]);

  // The next-task card celebrates its Done: a squeeze, a mint flash, burst and +XP from the button.
  const pulse = useSharedValue(0);
  const doneButton = useRef<HostInstance>(null);
  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : 1 + pulse.get() * 0.025 }],
  }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: pulse.get() }));

  const finishing = useRef<string | null>(null);
  const finishNext = (occ: ScheduledItem) => {
    const key = keyOf(occ);
    if (finishing.current === key) return;
    finishing.current = key;
    // Feedback on the tap itself; the card swaps once the button is measured (the next task's
    // content replaces it), a frame later at most.
    fx.success();
    pulse.set(
      withSequence(
        withTiming(1, { duration: 90 }),
        reduceMotion
          ? withTiming(0, { duration: 300 })
          : withSpring(0, { duration: 420, dampingRatio: 0.5 }),
      ),
    );
    const measured = Promise.race([
      fx.centreOf(doneButton),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 80)),
    ]);
    void measured.then((c) => {
      setPendingDone({ key, data });
      void completeOccurrence(occ).finally(() => {
        if (finishing.current === key) finishing.current = null;
      });
      if (c) fx.burst(c.x, c.y, colors.accent.cyan);
      fx.xp(XP_RULES.task, c?.x, c ? c.y - 24 : undefined);
    });
  };

  const nextCard = (
    <Animated.View style={cardStyle}>
      <Card testID="today-next" style={styles.nextCard}>
        <Animated.View style={[styles.flash, flashStyle]} />
        <SectionHeader
          title="Next task"
          icon="clock"
          iconColour={colors.accent.cyan}
          action={{ label: 'View all', onPress: () => router.push('/tasks') }}
        />
        {next ? (
          <Appear key={keyOf(next)} from="right" reduceMotion={reduceMotion} style={styles.next}>
            <AppText variant="heading" style={styles.nextTitle}>
              {next.title}
            </AppText>
            <View style={styles.when}>
              <PixelIcon name="clock" size={12} color={colors.accent.cyan} />
              <AppText variant="bodyStrong" tone="info">
                {`${localTime(next.dueAt, data.tz)}–${localTime(new Date(next.dueAt.getTime() + next.windowMinutes * 60_000), data.tz)}`}
              </AppText>
              {next.status === 'snoozed' ? <Tag label="Snoozed" tone="warning" /> : null}
            </View>
            <AppText tone="secondary">{next.reason}</AppText>
            {next.checklist.length > 0 && !next.kind.startsWith('weekend') ? (
              <AppText tone="secondary">{next.checklist.join(' · ')}</AppText>
            ) : null}
            {next.supplies.length > 0 ? <SuppliesLine supplies={next.supplies} withButton /> : null}
            <View ref={doneButton} collapsable={false}>
              <Button
                label={xpOn ? `Done  +${XP_RULES.task} XP` : 'Done'}
                icon="check"
                size="large"
                onPress={() => finishNext(next)}
                accessibilityHint={`Marks ${next.title} as done`}
                testID="today-done"
              />
            </View>
            <View style={styles.actions}>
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
          </Appear>
        ) : allDone ? (
          <Appear key="all-done" from="pop" reduceMotion={reduceMotion}>
            <EmptyState
              illustration="nothing-due"
              title="All done for today!"
              body="Everything due today is finished. Your schedule is in Tasks."
            />
          </Appear>
        ) : (
          <EmptyState
            illustration="nothing-due"
            title="Nothing else due today"
            body="Your schedule is in Tasks. Reminders follow the times you set."
          />
        )}
        {note ? <InlineMessage tone="success" message={note} /> : null}
      </Card>
    </Animated.View>
  );

  const airingCard =
    airing.length > 0 ? (
      <Card>
        <SectionHeader title="Airing" icon="wind" iconColour={colors.accent.cyan} />
        {airing.map((o) => (
          <OccurrenceRow
            key={keyOf(o)}
            occ={o}
            timeZone={data.tz}
            xp={xpOn ? XP_RULES.task : null}
          />
        ))}
      </Card>
    ) : null;

  const prepDone = data.prep.items.length - data.prep.unfinished.length;
  const prepCard = showPrep ? (
    <Card testID="today-weekend">
      <SectionHeader
        title="Weekend prep"
        icon="star"
        detail={`${prepDone}/${data.prep.items.length}`}
      />
      {data.prep.items.map((item) => (
        <AnimatedCheck
          key={item}
          checked={data.prep.done.has(item)}
          onChange={() => toggleWeekendItem(item, now)}
          accessibilityLabel={item}
          colour={colors.accent.peach}
          xp={xpOn ? XP_RULES.checklistStep : null}>
          {(checked) => (
            <AppText style={[styles.flex, checked ? styles.struck : null]}>{item}</AppText>
          )}
        </AnimatedCheck>
      ))}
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
        uniqueAlerts.slice(0, 8).map(({ alert, total: t }) => (
          <ListRow
            key={alert.id}
            title={t!.product.name}
            subtitle={alert.message}
            leading={<SpriteView product={t!.product} size={40} />}
            trailing={
              alert.level === 'forecast' ? (
                <Tag label="Estimate" tone="info" />
              ) : (
                <StateBadge state={t!.state} compact />
              )
            }
            onPress={() =>
              router.push({ pathname: '/item/[id]', params: { id: t!.rows[0]!.item.id } })
            }
            onLongPress={
              on.shop
                ? () => {
                    const { added } = addProductToDefaultList(t!.product.id);
                    setNote(
                      added
                        ? `${t!.product.name} added to your list.`
                        : `${t!.product.name} is already on your list.`,
                    );
                  }
                : undefined
            }
            accessibilityHint={
              on.shop
                ? 'Opens the item. Long press adds it to the shopping list.'
                : 'Opens the item.'
            }
          />
        ))
      )}
    </Card>
  );

  const listed = data.today.filter((o) => !o.kind.startsWith('airing'));
  const todayList = (
    <Card>
      <SectionHeader
        title="Today"
        icon="calendar"
        iconColour={colors.accent.lilac}
        detail={`${doneCount}/${total} done`}
      />
      {listed.length === 0 ? (
        <AppText tone="secondary">No other tasks today.</AppText>
      ) : (
        listed.map((o) => (
          <OccurrenceRow
            key={keyOf(o)}
            occ={o}
            timeZone={data.tz}
            xp={xpOn ? XP_RULES.task : null}
          />
        ))
      )}
    </Card>
  );

  const reminderNudge =
    remindersOn === false && on['today.reminder_hint'] ? (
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

  const hero = !on['today.progress'] ? null : (
    <TodayHero
      done={doneCount}
      total={total}
      left={left}
      allDone={allDone}
      xp={xp}
      reduceMotion={reduceMotion}
      compact={width < 360}
    />
  );

  return (
    <View style={styles.root}>
      <Screen testID="today-screen">
        <TabHeader
          title="Today"
          subtitle={`${greetingFor(now.getHours())}${username ? `, ${username}` : ''}.`}
        />
        <SyncPill />
        {hero}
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
              {on['today.running_low'] ? alertsCard : null}
              {prepCard}
            </View>
          </View>
        ) : (
          <>
            {nextCard}
            {airingCard}
            {prepCard}
            {on['today.running_low'] ? alertsCard : null}
            {todayList}
          </>
        )}
        <AppText variant="caption" tone="secondary" center>
          {`Times in ${data.tz}. Pocket Home shows only what you record.${data.prefs.delivery === 'push' ? ' Reminders are sent by the server.' : ''}${xpOn ? ' XP comes only from things you finished.' : ''}`}
        </AppText>
      </Screen>
      {greeting ? (
        <DailyGreeting
          greeting={greetingFor(now.getHours())}
          username={username}
          xp={xp}
          left={left}
          nextTitles={open.slice(0, 3).map((o) => o.title)}
          yesterday={greeting.yesterday}
          reduceMotion={reduceMotion}
          onDone={() => setShownGreeting(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg.base },
  next: { gap: space.sm },
  nextCard: { overflow: 'hidden' },
  nextTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  when: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  flash: {
    ...FILL,
    borderRadius: radius.card,
    borderWidth: 3,
    borderColor: colors.accent.mint,
    backgroundColor: 'rgba(111, 227, 196, 0.12)',
    pointerEvents: 'none',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1, flexBasis: 120 },
  struck: { textDecorationLine: 'line-through', opacity: 0.7 },
  flex: { flex: 1 },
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
