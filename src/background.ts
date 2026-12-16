/**
 * Work that must be registered at start-up, before any screen: the Android widget task and the
 * notification task (Android runs it for button taps even when the app is closed).
 */
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { handleNotificationResponse } from '@/features/notifications/actions';

export const NOTIFICATION_TASK = 'pocket-home-notification-actions';

if (Platform.OS !== 'web') {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(
    NOTIFICATION_TASK,
    async ({ data, error }) => {
      if (error || !data) return;
      if ('actionIdentifier' in data) {
        try {
          await handleNotificationResponse(data);
        } catch {
          // The tap is retried from the notification itself if anything failed.
        }
      }
    },
  );
  void Notifications.registerTaskAsync(NOTIFICATION_TASK).catch(() => undefined);
}

if (Platform.OS === 'android') {
  // Loaded only on Android so iOS and web never touch the Android widget module.
  /* eslint-disable @typescript-eslint/no-require-imports -- platform-gated native module */
  const { registerWidgetTaskHandler } =
    require('react-native-android-widget') as typeof import('react-native-android-widget');
  const { widgetTaskHandler } =
    require('./widgets/android/task') as typeof import('./widgets/android/task');
  /* eslint-enable @typescript-eslint/no-require-imports */
  registerWidgetTaskHandler(widgetTaskHandler);
}
