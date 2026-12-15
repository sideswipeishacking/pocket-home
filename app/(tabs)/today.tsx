import { router } from 'expo-router';

import { AppText, Button, Card, EmptyState, InlineMessage, Screen } from '@/components';
import { TabHeader } from '@/components/TabHeader';
import { isSyntheticEmail } from '@/features/auth/credentials';
import { useSession, useUsername } from '@/features/auth/session-store';

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  if (hour >= 18 && hour < 23) return 'Good evening';
  return 'Hello';
}

export default function Today() {
  const session = useSession();
  const username = useUsername();
  const user = session?.user;
  const needsRecoveryEmail = isSyntheticEmail(user?.email) && !user?.new_email;

  return (
    <Screen testID="today-screen">
      <TabHeader
        title="Today"
        subtitle={`${greeting(new Date().getHours())}${username ? `, ${username}` : ''}.`}
      />

      {needsRecoveryEmail ? (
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
      ) : null}

      <EmptyState
        illustration="nothing-due"
        title="Nothing due"
        body="Chores, airing reminders and stock alerts will show up here once your schedule and inventory are set up."
      />
      <AppText variant="caption" tone="secondary" center>
        Pocket Home shows only what you record. Nothing here is sample data.
      </AppText>
    </Screen>
  );
}
