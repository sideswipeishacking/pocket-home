import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, InlineMessage, PixelIcon, Screen } from '@/components';
import { updatePrefs } from '@/features/household/repo';
import { refreshNow } from '@/features/refresh';
import { exactAlarmsAllowed, requestPermission } from '@/features/notifications/setup';
import { allowExactAlarms } from '@/features/notifications/ui/ExactAlarmNotice';
import { colors, space } from '@/theme';

type PrefKey =
  | 'chores_enabled'
  | 'collection_reminder_enabled'
  | 'below_minimum_enabled'
  | 'important_enabled'
  | 'forecast_enabled';
const KEYS: PrefKey[] = [
  'chores_enabled',
  'collection_reminder_enabled',
  'below_minimum_enabled',
  'important_enabled',
  'forecast_enabled',
];

const points = [
  {
    icon: 'wind',
    text: 'Airing and chores at the times in your schedule, never before your wake time.',
  },
  {
    icon: 'warning',
    text: 'Stock alerts when something you recorded drops below your minimum, with the count it is based on.',
  },
  {
    icon: 'clock',
    text: 'Nothing during quiet hours. Each notification says what it is about and why now.',
  },
] as const;

/** Explains reminders before the system permission prompt. Shown only after a reminder is switched on. */
export default function Permission() {
  const { enable } = useLocalSearchParams<{ enable?: string }>();
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  // Android 14+: notifications are allowed, but reminders still need exact alarms to be on time.
  const [askExact, setAskExact] = useState(false);
  const key = KEYS.find((k) => k === enable) ?? 'chores_enabled';

  const allow = async () => {
    setBusy(true);
    const granted = await requestPermission().catch(() => false);
    setBusy(false);
    if (!granted) {
      setDenied(true);
      return;
    }
    updatePrefs({ [key]: true });
    void refreshNow();
    if (!(await exactAlarmsAllowed())) {
      setAskExact(true);
      return;
    }
    router.back();
  };

  if (askExact) {
    return (
      <Screen narrow center edges={['left', 'right', 'bottom']} testID="permission-exact">
        <AppText variant="title">One more step</AppText>
        <Card>
          <View style={styles.row}>
            <PixelIcon name="clock" size={22} color={colors.accent.mint} />
            <AppText style={styles.flex}>
              Notifications are on. Android still delivers reminders up to about an hour late unless
              Pocket Home may set exact alarms. Allow it on the next screen.
            </AppText>
          </View>
        </Card>
        <Button
          label="Allow exact times"
          icon="clock"
          onPress={() => void allowExactAlarms().then(() => router.back())}
          testID="permission-exact-allow"
        />
        <Button label="Not now" variant="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen narrow center edges={['left', 'right', 'bottom']} testID="permission-screen">
      <AppText variant="title">Turn on reminders?</AppText>
      <Card>
        {points.map((p) => (
          <View key={p.text} style={styles.row}>
            <PixelIcon name={p.icon} size={22} color={colors.accent.mint} />
            <AppText style={styles.flex}>{p.text}</AppText>
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="secondary">
        You can switch each kind off in Settings › Reminders & alerts at any time.
      </AppText>
      {denied ? (
        <>
          <InlineMessage
            tone="warning"
            message="Notifications weren’t allowed. You can allow them for Pocket Home in the system settings."
            assertive
          />
          <Button
            label="Open system settings"
            variant="secondary"
            onPress={() => void Linking.openSettings()}
          />
        </>
      ) : (
        <Button
          label="Allow notifications"
          icon="bell"
          onPress={() => void allow()}
          loading={busy}
          testID="permission-allow"
        />
      )}
      <Button label="Not now" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  flex: { flex: 1 },
});
