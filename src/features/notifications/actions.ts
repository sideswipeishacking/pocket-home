/**
 * Notification buttons. Done / Snooze / Add to list / Bins are out change data without opening
 * the app (Android runs this in a background task even when the app is closed; iOS delivers the
 * tap when the app is running or on its next start). View and plain taps open the right screen.
 */
import * as Notifications from 'expo-notifications';

import { readMeta, writeMeta } from '@/db/sync';
import { completeOccurrence, markCollectionsReady, snoozeOccurrence } from '@/features/chores/repo';
import { addProductToDefaultList } from '@/features/shopping/repo';

import { snoozeNotification } from './schedule';
import { ACTIONS } from './setup';

type Data = {
  kind?: string;
  choreId?: string;
  dueAt?: string;
  productId?: string;
  collectionIds?: string[];
  path?: string;
};

function alreadyHandled(key: string): boolean {
  const seen = JSON.parse(readMeta('handled_responses') ?? '[]') as string[];
  if (seen.includes(key)) return true;
  writeMeta('handled_responses', JSON.stringify([...seen.slice(-49), key]));
  return false;
}

/** Applies a button tap. Returns the path to open for View / plain taps, otherwise null. */
export async function handleNotificationResponse(
  response: Notifications.NotificationResponse,
): Promise<string | null> {
  const { notification, actionIdentifier } = response;
  const data = (notification.request.content.data ?? {}) as Data;
  const opening =
    actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ||
    actionIdentifier === ACTIONS.view;
  if (opening) return data.path ?? '/today';
  if (alreadyHandled(`${notification.request.identifier}:${notification.date}:${actionIdentifier}`))
    return null;

  if (actionIdentifier === ACTIONS.done && data.choreId && data.dueAt) {
    await completeOccurrence({ choreId: data.choreId, dueAt: new Date(data.dueAt) });
  } else if (actionIdentifier === ACTIONS.snooze) {
    if (data.choreId && data.dueAt && data.kind === 'chore')
      await snoozeOccurrence({ choreId: data.choreId, dueAt: new Date(data.dueAt) }, 15);
    await snoozeNotification(notification.request.content, 15);
  } else if (actionIdentifier === ACTIONS.ready && data.collectionIds) {
    markCollectionsReady(data.collectionIds);
  } else if (actionIdentifier === ACTIONS.addToList && data.productId) {
    addProductToDefaultList(data.productId);
  }
  await Notifications.dismissNotificationAsync(notification.request.identifier).catch(
    () => undefined,
  );
  return null;
}
