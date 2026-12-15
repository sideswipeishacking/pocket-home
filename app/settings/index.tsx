import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, InlineMessage, PixelIcon, Screen } from '@/components';
import { signOut } from '@/features/auth/api';
import { isSyntheticEmail, maskEmail } from '@/features/auth/credentials';
import { useSession, useUsername } from '@/features/auth/session-store';
import { confirmAction } from '@/lib/confirm';
import { colors, space } from '@/theme';

export default function Settings() {
  const session = useSession();
  const username = useUsername();
  const [busy, setBusy] = useState(false);
  const email = session?.user.email;
  const pending = session?.user.new_email;
  const hasRecovery = !isSyntheticEmail(email);

  const confirmSignOut = async () => {
    const confirmed = await confirmAction({
      title: 'Sign out?',
      message: 'You can sign in again with your username and password.',
      confirmLabel: 'Sign out',
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(true);
    signOut().catch(() => setBusy(false));
  };

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="settings-screen">
      <Card>
        <View style={styles.row}>
          <PixelIcon name="user" size={24} color={colors.accent.lilac} />
          <View style={styles.flex}>
            <AppText variant="caption" tone="secondary">
              Signed in as
            </AppText>
            <AppText variant="heading">{username ?? 'Unknown user'}</AppText>
          </View>
        </View>
      </Card>

      <Card>
        <AppText variant="heading">Recovery email</AppText>
        {hasRecovery && email ? (
          <InlineMessage
            tone="success"
            title="Confirmed"
            message={`Reset codes go to ${maskEmail(email)}.`}
          />
        ) : (
          <InlineMessage
            tone="warning"
            title="None set"
            message="If you forget your password, it can't be reset. Add an email you can receive codes at."
          />
        )}
        {pending ? (
          <InlineMessage
            tone="info"
            title="Waiting for a code"
            message={`A confirmation code was sent to ${maskEmail(pending)}.`}
          />
        ) : null}
        <Button
          label={
            pending
              ? 'Enter the code'
              : hasRecovery
                ? 'Change recovery email'
                : 'Add recovery email'
          }
          variant="secondary"
          icon="mail"
          onPress={() => router.push('/settings/recovery-email')}
        />
      </Card>

      <Button
        label="Sign out"
        variant="danger"
        icon="signOut"
        onPress={confirmSignOut}
        loading={busy}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
});
