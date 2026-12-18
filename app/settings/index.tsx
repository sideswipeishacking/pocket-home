import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, InlineMessage, ListRow, PixelIcon, Screen } from '@/components';
import type { PixelIconName } from '@/components/pixelIcons';
import { signOut } from '@/features/auth/api';
import { isSyntheticEmail, maskEmail } from '@/features/auth/credentials';
import { useSession, useUsername } from '@/features/auth/session-store';
import { confirmAction } from '@/lib/confirm';
import { colors, space } from '@/theme';

const pages: {
  href:
    | '/settings/schedule'
    | '/settings/alerts'
    | '/settings/locations'
    | '/settings/appearance'
    | '/settings/features'
    | '/settings/data'
    | '/settings/reading'
    | '/tasks';
  title: string;
  subtitle: string;
  icon: PixelIconName;
  colour: string;
}[] = [
  {
    href: '/settings/features',
    title: 'Customize',
    subtitle: 'Choose the pages, sections and numbers you see',
    icon: 'eye',
    colour: colors.accent.mint,
  },
  {
    href: '/settings/alerts',
    title: 'Reminders & alerts',
    subtitle: 'Notifications, quiet hours, stock alert rules',
    icon: 'bell',
    colour: colors.accent.peach,
  },
  {
    href: '/settings/schedule',
    title: 'Schedule',
    subtitle: 'Wake times, work times, days off, bins',
    icon: 'calendar',
    colour: colors.accent.lilac,
  },
  {
    href: '/tasks',
    title: 'Tasks',
    subtitle: 'Edit chores and their times',
    icon: 'list',
    colour: colors.accent.mint,
  },
  {
    href: '/settings/locations',
    title: 'Places',
    subtitle: 'Rooms, cupboards and shelves',
    icon: 'map',
    colour: colors.accent.cyan,
  },
  {
    href: '/settings/reading',
    title: 'Photo reading',
    subtitle: 'Text reader and optional on-device AI',
    icon: 'scan',
    colour: colors.accent.lilac,
  },
  {
    href: '/settings/appearance',
    title: 'Appearance',
    subtitle: 'Reduced motion, text size',
    icon: 'star',
    colour: colors.accent.mint,
  },
  {
    href: '/settings/data',
    title: 'Data & sync',
    subtitle: 'Sync status, export your data',
    icon: 'download',
    colour: colors.accent.cyan,
  },
];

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
        {pages.map((p) => (
          <ListRow
            key={p.href}
            title={p.title}
            subtitle={p.subtitle}
            leading={<PixelIcon name={p.icon} size={22} color={p.colour} />}
            onPress={() => router.push(p.href)}
            testID={`settings-${p.title}`}
          />
        ))}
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
