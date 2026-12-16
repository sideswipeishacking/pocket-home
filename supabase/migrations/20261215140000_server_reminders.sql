-- Server push fallback for reminders (milestone 7/8).
--
-- Local notifications on the device are the default. When a household switches
-- notification_prefs.delivery to 'push', the device stops scheduling local reminders and the
-- send-reminders edge function delivers them through the Expo Push API instead. pg_cron calls
-- that function every five minutes; sent_notifications makes each reminder go out once.

create table public.sent_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- chore occurrence id, "collection:<id>:evening|morning", or "digest:<yyyy-mm-dd>"
  occurrence_key text not null,
  channel text not null,
  sent_at timestamptz not null default now(),
  unique (user_id, occurrence_key)
);

alter table public.sent_notifications enable row level security;
create policy "sent_notifications: owner can read" on public.sent_notifications
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.sent_notifications from anon;
revoke insert, update, delete on public.sent_notifications from authenticated;
grant select on public.sent_notifications to authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- The function URL and a shared secret live in Vault (see README, "Hosted project setup"):
--   select vault.create_secret('https://<ref>.supabase.co', 'pocket_home_project_url');
--   select vault.create_secret('<random>', 'pocket_home_cron_secret');
-- Until both exist the job does nothing.
select cron.schedule(
  'pocket-home-send-reminders',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'pocket_home_project_url')
        || '/functions/v1/send-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'pocket_home_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    )
    where exists (select 1 from vault.decrypted_secrets where name = 'pocket_home_project_url')
      and exists (select 1 from vault.decrypted_secrets where name = 'pocket_home_cron_secret');
  $job$
);
