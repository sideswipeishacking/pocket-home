/**
 * Server push (the fallback delivery mode). Registers this device's Expo push token so the
 * send-reminders function can reach it. Needs the EAS project id (set by `eas init`) and a
 * connection; it is retried on every refresh until it succeeds.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { readMeta, writeMeta } from '@/db/sync';
import { supabase } from '@/lib/supabase';
import { currentUserId } from '@/lib/user';

export type PushRegistration = 'registered' | 'no_project' | 'not_device' | 'offline' | 'error';

export async function registerPushToken(): Promise<PushRegistration> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'not_device';
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return 'no_project';
  if (!supabase) return 'offline';
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (readMeta('push_token') === token) return 'registered';
    const { error } = await supabase.from('push_tokens').upsert(
      {
        user_id: currentUserId(),
        token,
        platform: Platform.OS,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'token' },
    );
    if (error) return 'error';
    writeMeta('push_token', token);
    return 'registered';
  } catch {
    return 'error';
  }
}
