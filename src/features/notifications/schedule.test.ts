import * as Notifications from 'expo-notifications';

import { cancelPlannedReminders } from './schedule';

jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
}));

const scheduled = (identifier: string) =>
  ({ identifier, content: {}, trigger: null }) as unknown as Notifications.NotificationRequest;

describe('cancelPlannedReminders', () => {
  it('cancels planned reminders but keeps stock alerts waiting for quiet hours to end', async () => {
    jest
      .mocked(Notifications.getAllScheduledNotificationsAsync)
      .mockResolvedValue([
        scheduled('chore:abc:2026-12-16T05:00:00.000Z'),
        scheduled('stock:p1:below_minimum'),
        scheduled('digest:2026-12-16'),
      ]);

    await cancelPlannedReminders();

    const cancelled = jest
      .mocked(Notifications.cancelScheduledNotificationAsync)
      .mock.calls.map(([id]) => id);
    expect(cancelled).toEqual(['chore:abc:2026-12-16T05:00:00.000Z', 'digest:2026-12-16']);
  });
});
