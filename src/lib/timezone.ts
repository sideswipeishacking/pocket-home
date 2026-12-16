import { getCalendars } from 'expo-localization';

/** The device's IANA time zone; reminders follow it, so travel and DST are handled. */
export function deviceTimeZone(): string {
  try {
    return (
      getCalendars()[0]?.timeZone ??
      Intl.DateTimeFormat().resolvedOptions().timeZone ??
      'Europe/Vienna'
    );
  } catch {
    return 'Europe/Vienna';
  }
}
