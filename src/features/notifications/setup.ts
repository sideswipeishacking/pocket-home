/**
 * Notification channels (Android) and action categories (iOS and Android). Created at start-up;
 * permission is asked for separately, only after the user switches a reminder on.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import { colors } from '@/theme/tokens';

export const CHANNELS = {
  chores: {
    id: 'chores',
    name: 'Chores and airing',
    description: 'Household tasks at the times you set.',
  },
  stock: {
    id: 'stock',
    name: 'Stock alerts',
    description: 'When recorded stock drops below a minimum or runs out.',
  },
  collections: {
    id: 'collections',
    name: 'Waste collection',
    description: 'The evening before and the morning of a collection.',
  },
  car: {
    id: 'car',
    name: 'Car',
    description: 'Pickerl, service, insurance, vignette and tyre dates.',
  },
  digest: {
    id: 'digest',
    name: 'Daily digest',
    description: 'Once a day: estimates and open stock alerts.',
  },
} as const;

export type ChannelId = keyof typeof CHANNELS;

export const CATEGORIES = { chore: 'chore', stock: 'stock', collection: 'collection' } as const;

export const ACTIONS = {
  done: 'done',
  snooze: 'snooze',
  addToList: 'add_to_list',
  view: 'view',
  ready: 'ready',
} as const;

let ready: Promise<void> | null = null;

export function setupNotifications(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      for (const channel of Object.values(CHANNELS)) {
        await Notifications.setNotificationChannelAsync(channel.id, {
          name: channel.name,
          description: channel.description,
          importance: channel.id === 'digest' ? AndroidImportance.LOW : AndroidImportance.DEFAULT,
          lightColor: colors.accent.cyan,
        });
      }
    }
    if (Platform.OS === 'web') return;
    await Notifications.setNotificationCategoryAsync(CATEGORIES.chore, [
      { identifier: ACTIONS.done, buttonTitle: 'Done', options: { opensAppToForeground: false } },
      {
        identifier: ACTIONS.snooze,
        buttonTitle: 'Snooze 15 min',
        options: { opensAppToForeground: false },
      },
      { identifier: ACTIONS.view, buttonTitle: 'View', options: { opensAppToForeground: true } },
    ]);
    await Notifications.setNotificationCategoryAsync(CATEGORIES.stock, [
      {
        identifier: ACTIONS.addToList,
        buttonTitle: 'Add to list',
        options: { opensAppToForeground: false },
      },
      { identifier: ACTIONS.view, buttonTitle: 'View', options: { opensAppToForeground: true } },
    ]);
    await Notifications.setNotificationCategoryAsync(CATEGORIES.collection, [
      {
        identifier: ACTIONS.ready,
        buttonTitle: 'Bins are out',
        options: { opensAppToForeground: false },
      },
      {
        identifier: ACTIONS.snooze,
        buttonTitle: 'Snooze 15 min',
        options: { opensAppToForeground: false },
      },
      { identifier: ACTIONS.view, buttonTitle: 'View', options: { opensAppToForeground: true } },
    ]);
  })();
  return ready;
}

export async function permissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  const status = await Notifications.getPermissionsAsync();
  if (status.granted || status.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return status.canAskAgain ? 'undetermined' : 'denied';
}

/**
 * Android 12+ only fires reminders on time when the app may use exact alarms ("Alarms &
 * reminders"); Android 14+ denies that by default, and reminders then arrive up to about an
 * hour late. Always true on iOS and web.
 */
export async function exactAlarmsAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return true;
  }
}

/** Opens the system screen for exact alarms; resolves with the answer when the user is back. */
export async function requestExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export async function requestPermission(): Promise<boolean> {
  await setupNotifications();
  const result = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  return result.granted;
}
