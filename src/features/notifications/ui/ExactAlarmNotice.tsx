import { useEffect, useState } from 'react';

import { Button, InlineMessage } from '@/components';
import { forgetSchedule } from '@/features/notifications/schedule';
import { exactAlarmsAllowed, requestExactAlarms } from '@/features/notifications/setup';
import { refreshNow } from '@/features/refresh';

/** Ask Android for exact alarms, then write every reminder again so they use them. */
export async function allowExactAlarms(): Promise<boolean> {
  const allowed = await requestExactAlarms();
  if (allowed) {
    forgetSchedule();
    void refreshNow();
  }
  return allowed;
}

/**
 * Android only: shown while reminders can't use exact alarms and may arrive late. Hidden on iOS
 * and once exact alarms are allowed. `recheck` re-reads the setting (e.g. after a return to the app).
 */
export function ExactAlarmNotice({ recheck }: { recheck?: unknown }) {
  const [allowed, setAllowed] = useState(true);
  useEffect(() => {
    let live = true;
    void exactAlarmsAllowed().then((ok) => {
      if (live) setAllowed(ok);
    });
    return () => {
      live = false;
    };
  }, [recheck]);

  if (allowed) return null;
  return (
    <>
      <InlineMessage
        tone="warning"
        message="Android may deliver reminders up to about an hour late. Allow exact times so airing and chores arrive when they are due."
      />
      <Button
        label="Allow exact times"
        icon="clock"
        variant="secondary"
        onPress={() => void allowExactAlarms().then(setAllowed)}
        testID="exact-alarms-allow"
      />
    </>
  );
}
