-- Milestone 1: profiles, username rules, username -> email resolution and auth rate limits.
-- The rest of the data model follows in later migrations.

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- profiles (as specified) + canonical-form constraints
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username extensions.citext unique not null check (username ~ '^[a-z0-9_.]{3,24}$'),
  display_name text,
  timezone text not null default 'Europe/Vienna',
  locale text not null default 'de-AT',
  created_at timestamptz not null default now(),
  -- citext makes `~` case-insensitive, so also require the stored text to be lowercase, and
  -- forbid leading/trailing/double dots: the username is the local part of the sign-in address.
  constraint profiles_username_canonical check (
    username::text ~ '^[a-z0-9_.]{3,24}$'
    and username::text !~ '(^\.|\.$|\.\.)'
  )
);

comment on table public.profiles is 'One row per account. Created by handle_new_user() when the auth user is inserted.';

-- Names nobody may register. Kept in sync with supabase/functions/_shared/username-rules.json
-- (checked by src/features/auth/username.test.ts).
create table public.reserved_usernames (
  username text primary key
);

insert into public.reserved_usernames (username) values
  ('admin'), ('administrator'), ('anonymous'), ('api'), ('app'), ('auth'), ('help'), ('info'),
  ('login'), ('me'), ('mod'), ('moderator'), ('noreply'), ('no_reply'), ('null'), ('owner'),
  ('pocket_home'), ('pocket.home'), ('pockethome'), ('postmaster'), ('root'), ('security'),
  ('service'), ('settings'), ('signin'), ('signup'), ('staff'), ('support'), ('system'),
  ('undefined'), ('user'), ('webmaster');

-- ---------------------------------------------------------------------------
-- Create the profile when the auth user is created (by the auth-sign-up function).
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(new.raw_user_meta_data ->> 'username');
begin
  if v_username is null then
    raise exception 'Pocket Home accounts need a username' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.reserved_usernames r where r.username = v_username) then
    raise exception 'This username is reserved' using errcode = 'check_violation';
  end if;
  insert into public.profiles (id, username) values (new.id, v_username);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.reserved_usernames enable row level security;

create policy "profiles: owner can read"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: owner can update"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Column privileges: the username is fixed; rows are created and deleted only by the system.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, timezone, locale) on public.profiles to authenticated;

revoke all on public.reserved_usernames from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Username -> sign-in email. Server only: the auth-* edge functions call it with the service
-- role, so the address (possibly a real recovery email) never reaches the device.
-- ---------------------------------------------------------------------------
create or replace function public.resolve_login_email(p_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.username = p_username::extensions.citext
  limit 1;
$$;

revoke execute on function public.resolve_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email(text) to service_role;

-- ---------------------------------------------------------------------------
-- Fixed-window rate limiting for the auth edge functions. Buckets are SHA-256 hashes of
-- "<action>:<ip|username>" so no usernames or IP addresses are stored.
-- ---------------------------------------------------------------------------
create table public.auth_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

alter table public.auth_rate_limits enable row level security;
revoke all on public.auth_rate_limits from anon, authenticated;

create or replace function public.hit_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );
  v_hits integer;
begin
  insert into public.auth_rate_limits as r (bucket, window_start, hits)
  values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;

  -- Housekeeping: windows older than a day are never read again.
  delete from public.auth_rate_limits where window_start < now() - interval '1 day';

  return query select
    v_hits <= p_limit,
    case
      when v_hits <= p_limit then 0
      else greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - now())))::integer)
    end;
end;
$$;

revoke execute on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- handle_new_user runs as a trigger only.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
