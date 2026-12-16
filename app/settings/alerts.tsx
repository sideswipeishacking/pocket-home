import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  ListRow,
  Screen,
  SectionHeader,
  Segmented,
  TimeInput,
  ToggleRow,
} from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { readPrefs } from '@/features/household/context';
import { updatePrefs } from '@/features/household/repo';
import { planNotifications } from '@/features/notifications/schedule';
import { ExactAlarmNotice } from '@/features/notifications/ui/ExactAlarmNotice';
import { permissionStatus } from '@/features/notifications/setup';
import { useNow } from '@/lib/useNow';
import { currentUserId } from '@/lib/user';
import { colors, space } from '@/theme';

type Status = 'granted' | 'denied' | 'undetermined' | null;

export default function AlertsSettings() {
  const now = useNow(30_000);
  const [status, setStatus] = useState<Status>(null);
  useEffect(() => {
    void permissionStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [now]);
  const prefs = useDbQuery(() => readPrefs(currentUserId()), ['notification_prefs'], []);
  const upcoming = useDbQuery(
    () => planNotifications(now).slice(0, 12),
    [
      'notification_prefs',
      'chores',
      'chore_occurrences',
      'school_timetable',
      'school_exceptions',
      'waste_collections',
      'stock_alerts',
      'household_settings',
    ],
    [now],
  );

  /** Switching a reminder on asks for permission first (explained on its own screen). */
  const enable = (
    key:
      | 'chores_enabled'
      | 'collection_reminder_enabled'
      | 'below_minimum_enabled'
      | 'important_enabled'
      | 'forecast_enabled',
    value: boolean,
  ) => {
    if (value && status !== 'granted') {
      router.push(`/permission?enable=${key}`);
      return;
    }
    updatePrefs({ [key]: value });
  };

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="alerts-settings">
      <Card>
        <SectionHeader title="Notifications" icon="bell" />
        {status === 'granted' ? (
          <>
            <InlineMessage
              tone="success"
              message="Pocket Home can send notifications on this device."
            />
            {prefs.delivery === 'local' ? <ExactAlarmNotice recheck={now} /> : null}
          </>
        ) : status === 'denied' ? (
          <>
            <InlineMessage
              tone="warning"
              message="Notifications are blocked for Pocket Home in the system settings."
            />
            <Button
              label="Open system settings"
              variant="secondary"
              onPress={() => void Linking.openSettings()}
            />
          </>
        ) : (
          <InlineMessage
            tone="info"
            message="Notifications are off. Switch on a reminder below to turn them on."
          />
        )}
        <AppText variant="bodyStrong">Delivery</AppText>
        <Segmented
          label="Delivery"
          options={[
            { value: 'local', label: 'On this device' },
            { value: 'push', label: 'From the server' },
          ]}
          value={prefs.delivery}
          onChange={(delivery) => updatePrefs({ delivery })}
        />
        <AppText variant="caption" tone="secondary">
          {prefs.delivery === 'local'
            ? 'Scheduled on the phone, so they work offline. Changes on another device arrive after the next sync.'
            : 'Sent by the Pocket Home server every 5 minutes, the same on every signed-in device. Needs a connection and a build with push set up.'}
        </AppText>
      </Card>

      <Card>
        <SectionHeader title="Reminders" icon="clock" iconColour={colors.accent.cyan} />
        <ToggleRow
          label="Chores and airing"
          description="Airing, bins, weekend prep, cleaning, sheets, monthly clean, windows."
          value={prefs.chores_enabled}
          onChange={(v) => enable('chores_enabled', v)}
          testID="pref-chores"
        />
        <ToggleRow
          label="Waste collection"
          description="The evening before, and once in the morning if the bins aren’t marked out."
          value={prefs.collection_reminder_enabled}
          onChange={(v) => enable('collection_reminder_enabled', v)}
        />
      </Card>

      <Card>
        <SectionHeader title="Stock alerts" icon="warning" />
        <ToggleRow
          label="Below minimum"
          description="When recorded unopened stock drops under the minimum you set."
          value={prefs.below_minimum_enabled}
          onChange={(v) => enable('below_minimum_enabled', v)}
        />
        <ToggleRow
          label="Important items"
          description="When an important item is low or out, or estimated to run out within 7 days."
          value={prefs.important_enabled}
          onChange={(v) => enable('important_enabled', v)}
        />
        <ToggleRow
          label="Daily digest"
          description="Once a day: open alerts and run-out estimates (always labelled as estimates)."
          value={prefs.forecast_enabled}
          onChange={(v) => enable('forecast_enabled', v)}
        />
        <AppText variant="caption" tone="secondary">
          Alerts fire when a state changes, not every time you look. Adding to a shopping list never
          changes stock.
        </AppText>
      </Card>

      <Card>
        <SectionHeader title="Times" icon="calendar" iconColour={colors.accent.lilac} />
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TimeInput
              label="Quiet from"
              value={prefs.quiet_hours_start}
              onCommit={(t) => updatePrefs({ quiet_hours_start: `${t}:00` })}
            />
          </View>
          <View style={styles.flex}>
            <TimeInput
              label="Quiet until"
              value={prefs.quiet_hours_end}
              onCommit={(t) => updatePrefs({ quiet_hours_end: `${t}:00` })}
            />
          </View>
        </View>
        <AppText variant="caption" tone="secondary">
          Anything due in quiet hours waits until they end.
        </AppText>
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TimeInput
              label="Digest, weekdays"
              value={prefs.digest_time}
              onCommit={(t) => updatePrefs({ digest_time: `${t}:00` })}
            />
          </View>
          <View style={styles.flex}>
            <TimeInput
              label="Digest, weekends"
              value={prefs.weekend_digest_time}
              onCommit={(t) => updatePrefs({ weekend_digest_time: `${t}:00` })}
            />
          </View>
        </View>
        <ListRow
          title="Wake times and school timetable"
          subtitle="Morning airing never fires before your wake time"
          onPress={() => router.push('/settings/schedule')}
        />
      </Card>

      <Card>
        <SectionHeader
          title="Coming up"
          icon="info"
          iconColour={colors.accent.cyan}
          detail={status === 'granted' && prefs.delivery === 'local' ? 'scheduled' : 'preview'}
        />
        {upcoming.length === 0 ? (
          <AppText tone="secondary">
            Nothing to send in the next two weeks with these settings.
          </AppText>
        ) : (
          upcoming.map((n) => (
            <View key={n.identifier} style={styles.note}>
              <AppText variant="caption" tone="secondary">
                {n.at.toLocaleString(undefined, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </AppText>
              <AppText variant="bodyStrong">{n.title}</AppText>
              <AppText variant="caption" tone="secondary">
                {n.body}
              </AppText>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  note: {
    gap: 2,
    paddingVertical: space.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
});
