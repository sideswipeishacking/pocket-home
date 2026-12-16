import { useState } from 'react';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  ListRow,
  Screen,
  SectionHeader,
  SyncPill,
} from '@/components';
import { discardFailed, listFailed, syncNow, useSyncStatus } from '@/db/sync';
import { useDbQuery } from '@/db/useDbQuery';
import { exportLocalData } from '@/features/app/export';
import { confirmAction } from '@/lib/confirm';
import { colors } from '@/theme';

export default function DataSettings() {
  const status = useSyncStatus();
  const failed = useDbQuery(listFailed, ['outbox'], []);
  const [note, setNote] = useState<string | null>(null);

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="data-settings">
      <Card>
        <SectionHeader title="Sync" icon="refresh" iconColour={colors.accent.cyan} />
        <SyncPill />
        <AppText>
          {status.online ? 'Online' : 'Offline: changes are saved on this device and sent later.'}
        </AppText>
        <AppText tone="secondary">{`Waiting to send: ${status.pending}. Last synced: ${status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString() : 'not yet'}.`}</AppText>
        {status.lastError ? <InlineMessage tone="warning" message={status.lastError} /> : null}
        <Button
          label="Sync now"
          variant="secondary"
          icon="refresh"
          onPress={() => void syncNow()}
          loading={status.syncing}
          disabled={!status.online}
        />
      </Card>

      {failed.length > 0 ? (
        <Card>
          <SectionHeader title="Changes the server refused" icon="warning" />
          <AppText tone="secondary">
            These were kept on this device but not saved to your account, usually because the item
            was removed elsewhere.
          </AppText>
          {failed.map((f) => (
            <ListRow
              key={f.seq}
              title={`${f.entity.replace(/_/g, ' ')} · ${f.op}`}
              subtitle={f.last_error ?? 'Rejected'}
              chevron={false}
            />
          ))}
          <Button
            label="Discard these changes"
            variant="danger"
            onPress={async () => {
              const ok = await confirmAction({
                title: 'Discard refused changes?',
                message:
                  'They are removed from the queue. The server copy is kept and comes back at the next sync.',
                confirmLabel: 'Discard',
                destructive: true,
              });
              if (ok) discardFailed();
            }}
          />
        </Card>
      ) : null}

      <Card>
        <SectionHeader title="Export" icon="download" iconColour={colors.accent.mint} />
        <AppText tone="secondary">
          Save a copy of everything on this device (items, lists, receipts, tasks, settings) as a
          JSON file. Photos are not included.
        </AppText>
        <Button
          label="Export data"
          icon="download"
          onPress={() =>
            void exportLocalData()
              .then((r) =>
                setNote(r === 'shared' ? null : 'Sharing isn’t available on this device.'),
              )
              .catch(() => setNote('Export failed. Try again.'))
          }
          testID="export-data"
        />
        {note ? <InlineMessage tone="warning" message={note} /> : null}
        <AppText variant="caption" tone="secondary">
          Without a recovery email a forgotten password can’t be reset. Exporting keeps your data
          safe either way.
        </AppText>
      </Card>
    </Screen>
  );
}
