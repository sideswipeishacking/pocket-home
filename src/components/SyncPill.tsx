import { StyleSheet, View } from 'react-native';

import { useSyncStatus } from '@/db/sync';
import { colors, radius, space } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';

/** Shown when it matters: offline, changes waiting, or changes the server refused. */
export function SyncPill() {
  const { online, pending, failed, syncing } = useSyncStatus();
  if (online && pending === 0 && failed === 0) return null;
  const text =
    failed > 0
      ? `${failed} change${failed === 1 ? '' : 's'} not saved`
      : !online
        ? pending > 0
          ? `Offline · ${pending} to sync`
          : 'Offline · saved on this device'
        : syncing
          ? 'Syncing…'
          : `${pending} to sync`;
  const colour =
    failed > 0 ? colors.accent.danger : !online ? colors.accent.peach : colors.accent.cyan;
  return (
    <View
      style={[styles.pill, { borderColor: colour }]}
      accessible
      accessibilityLabel={text}
      accessibilityLiveRegion="polite">
      <PixelIcon
        name={failed > 0 ? 'warning' : !online ? 'offline' : 'refresh'}
        size={14}
        color={colour}
      />
      <AppText variant="caption" style={{ color: colour }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
});
