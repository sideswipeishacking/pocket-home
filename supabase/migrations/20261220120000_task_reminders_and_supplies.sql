-- Tasks: own reminders, "remind until done", the inventory items a task uses, and default tasks
-- that can be removed and brought back. The existing row policies on chores and
-- chore_occurrences cover the new columns; apply_sync_ops writes any column that exists.
alter table public.chores
  add column if not exists reminders jsonb
    check (reminders is null or (jsonb_typeof(reminders) = 'array' and jsonb_array_length(reminders) <= 8)),
  add column if not exists nag_minutes integer
    check (nag_minutes is null or nag_minutes between 5 and 1440),
  add column if not exists supplies jsonb not null default '[]'::jsonb
    check (jsonb_typeof(supplies) = 'array' and jsonb_array_length(supplies) <= 30),
  add column if not exists removed_at timestamptz;

alter table public.chore_occurrences
  add column if not exists supplies_used jsonb
    check (supplies_used is null or jsonb_typeof(supplies_used) = 'array');
