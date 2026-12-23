-- When each task was added, so "how often" counts a task's planned dates only from then on.
-- Existing tasks date from their owner's sign-up, when the default tasks were seeded; older app
-- versions that do not send the column get the default.
alter table public.chores add column if not exists created_at timestamptz;

update public.chores c
set created_at = p.created_at
from public.profiles p
where p.id = c.user_id and c.created_at is null;

update public.chores set created_at = now() where created_at is null;

alter table public.chores
  alter column created_at set default now(),
  alter column created_at set not null;
