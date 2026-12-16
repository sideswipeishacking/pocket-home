-- The household's IANA time zone, written by the app from the device (and updated when it
-- changes), so the send-reminders function can apply quiet hours, digest times and the
-- collection evening/morning rule in local time. Null until the app has run once.
alter table public.household_settings
  add column time_zone text check (time_zone is null or (length(time_zone) between 1 and 64));
