-- Pocket Home: household data model (milestone 2).
--
-- Follows the data model in the product spec. Additions beyond it are marked "extension" and
-- explained in docs/decisions/0002-data-model-extensions.md. Every table has RLS, and every
-- policy is scoped to auth.uid().

-- ---------------------------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------------------------

create type public.stock_state as enum ('in_stock', 'low', 'out', 'unknown');
-- extension: 'substituted' for the shopping trip ("planned, picked, substituted").
create type public.list_state as enum ('planned', 'picked', 'purchased', 'skipped', 'substituted');
create type public.chore_cadence as enum ('daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'custom');
create type public.alert_kind as enum ('below_minimum', 'forecast_7d', 'important_low', 'collection');

-- ---------------------------------------------------------------------------------------------
-- Reference data: product categories (shared, read-only for users)
-- ---------------------------------------------------------------------------------------------

create table public.categories (
  key text primary key check (key ~ '^[a-z_]{2,24}$'),
  label text not null,
  accent text not null check (accent ~ '^#[0-9A-F]{6}$'),
  -- Sprite silhouettes this category may use; the generator picks one per product from its seed.
  templates text[] not null,
  sort_order int not null default 0
);

insert into public.categories (key, label, accent, templates, sort_order) values
  ('food',      'Food',          '#6FE3C4', array['box', 'bag', 'jar', 'can'], 10),
  ('drinks',    'Drinks',        '#57C8F2', array['bottle', 'carton', 'can'], 20),
  ('dairy',     'Dairy',         '#FFF3E2', array['carton', 'jar', 'bottle'], 30),
  ('produce',   'Fruit and veg', '#FFB27A', array['punnet', 'bag'], 40),
  ('frozen',    'Frozen',        '#8FD3FF', array['bag', 'box'], 50),
  ('cleaning',  'Cleaning',      '#57C8F2', array['bottle', 'tube', 'box'], 60),
  ('household', 'Household',     '#B79CFF', array['roll', 'box', 'bag'], 70),
  ('personal',  'Personal care', '#B79CFF', array['tube', 'bar', 'bottle'], 80);

-- ---------------------------------------------------------------------------------------------
-- Tables from the spec (with marked extensions)
-- ---------------------------------------------------------------------------------------------

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  room text not null check (length(room) between 1 and 60),
  cabinet text check (length(cabinet) between 1 and 60),
  shelf text check (length(shelf) between 1 and 60),
  sort_order int not null default 0,
  -- extension: which room tile represents this room or cabinet (kitchen, pantry, fridge, ...).
  kind text,
  -- NULLS NOT DISTINCT so a room (cabinet and shelf null) is unique too.
  unique nulls not distinct (user_id, room, cabinet, shelf),
  check (shelf is null or cabinet is not null)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  brand text,
  category text not null references public.categories (key),
  pack_size text,
  barcode text,
  sprite_seed bigint not null,
  sprite_template text not null,
  is_important boolean not null default false,
  min_unopened numeric check (min_unopened is null or min_unopened >= 0),
  min_unit text,
  created_at timestamptz not null default now(),
  -- extensions: the "unidentified, review later" path and label photos.
  needs_review boolean not null default false,
  label_image_path text,
  unit text
);

create table public.stock_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  location_id uuid references public.locations (id) on delete set null,
  unopened numeric not null default 0 check (unopened >= 0),
  open_fraction numeric not null default 0 check (open_fraction between 0 and 1),
  state public.stock_state not null default 'unknown',
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, product_id, location_id)
);

create table public.stock_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  stock_item_id uuid not null references public.stock_items (id) on delete cascade,
  delta_unopened numeric not null default 0,
  delta_open numeric not null default 0,
  reason text not null,
  occurred_at timestamptz not null default now(),
  client_id text unique
);

create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  retailer text,
  budget_cents int check (budget_cents is null or budget_cents >= 0),
  state text not null default 'open' check (state in ('open', 'shopping', 'done')),
  created_at timestamptz not null default now(),
  -- extension: when the trip was finished, for the money view.
  finished_at timestamptz
);

create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  list_id uuid not null references public.shopping_lists (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  free_text text,
  quantity numeric not null default 1 check (quantity > 0),
  unit text,
  exact_brand boolean not null default false,
  state public.list_state not null default 'planned',
  est_price_cents int check (est_price_cents is null or est_price_cents >= 0),
  actual_price_cents int check (actual_price_cents is null or actual_price_cents >= 0),
  sort_order int not null default 0,
  -- extension: what was bought instead, for the "substituted" state.
  substitute_text text,
  check (product_id is not null or free_text is not null)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  retailer text,
  purchased_at timestamptz,
  total_cents int,
  deposit_cents int default 0,
  discount_cents int default 0,
  image_path text,
  parse_state text not null default 'pending' check (parse_state in ('pending', 'parsed', 'manual', 'confirmed')),
  confirmed_at timestamptz,
  -- extensions: the trip this receipt belongs to, and the text the user pasted or typed.
  list_id uuid references public.shopping_lists (id) on delete set null,
  raw_text text,
  created_at timestamptz not null default now()
);

create table public.receipt_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  raw_text text not null,
  product_id uuid references public.products (id) on delete set null,
  quantity numeric default 1,
  unit_price_cents int,
  line_total_cents int,
  confidence numeric check (confidence is null or confidence between 0 and 1),
  needs_review boolean not null default true,
  -- extensions: line order, and where the bought stock goes when the receipt is confirmed.
  sort_order int not null default 0,
  location_id uuid references public.locations (id) on delete set null
);

create table public.chores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  cadence public.chore_cadence not null,
  interval_days int,
  anchor_date date,
  preferred_time time,
  window_minutes int not null default 30,
  is_active boolean not null default true,
  -- extensions: the editable schedule rule (see src/features/chores/rules.ts), a stable kind for
  -- the seeded defaults, and checklist items (for example the weekly cleaning block).
  kind text not null default 'custom',
  rule jsonb not null default '{}'::jsonb,
  checklist text[] not null default '{}',
  sort_order int not null default 0
);

create table public.chore_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  chore_id uuid not null references public.chores (id) on delete cascade,
  due_at timestamptz not null,
  completed_at timestamptz,
  skipped_at timestamptz,
  -- extensions: checklist progress and snoozing.
  checklist_done text[] not null default '{}',
  snoozed_until timestamptz,
  unique (chore_id, due_at)
);

create table public.waste_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  colour text
);

create table public.waste_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  waste_type_id uuid not null references public.waste_types (id) on delete cascade,
  collection_date date not null,
  source text not null default 'manual',
  verified boolean not null default false,
  -- extension: "marked ready" (bins out), which cancels the morning reminder.
  ready_at timestamptz,
  unique (user_id, waste_type_id, collection_date)
);

create table public.notification_prefs (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  quiet_hours_start time not null default '21:30',
  quiet_hours_end time not null default '06:00',
  digest_time time not null default '15:00',
  weekend_digest_time time not null default '09:00',
  forecast_enabled boolean not null default true,
  below_minimum_enabled boolean not null default true,
  collection_reminder_enabled boolean not null default true,
  -- extensions: important-item alerts, wake times for morning airing, and delivery mode.
  important_enabled boolean not null default true,
  wake_time_weekday time not null default '06:00',
  wake_time_weekend time not null default '08:00',
  delivery text not null default 'local' check (delivery in ('local', 'push')),
  chores_enabled boolean not null default false
);

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);

create table public.sync_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  entity text not null,
  entity_id uuid not null,
  op text not null check (op in ('upsert', 'delete')),
  payload jsonb not null,
  client_id text not null unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Extension tables (see docs/decisions/0002-data-model-extensions.md)
-- ---------------------------------------------------------------------------------------------

-- Household settings that drive the schedule engine.
create table public.household_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  travel_offset_minutes int not null default 60 check (travel_offset_minutes between 0 and 240),
  xp_enabled boolean not null default false,
  reduce_motion text not null default 'system' check (reduce_motion in ('system', 'always', 'never')),
  updated_at timestamptz not null default now()
);

-- School finish time per ISO weekday (1 = Monday). After-school airing = finish + travel offset.
create table public.school_timetable (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  finish_time time not null,
  primary key (user_id, weekday)
);

-- Holidays (no after-school airing) and one-off finish-time overrides.
create table public.school_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  kind text not null check (kind in ('holiday', 'override')),
  finish_time time,
  note text,
  check (ends_on >= starts_on),
  check (kind = 'holiday' or finish_time is not null)
);

-- Monthly budgets for the money view (per-trip budgets live on shopping_lists.budget_cents).
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents int not null check (amount_cents >= 0),
  unique (user_id, month)
);

-- Open and resolved stock alerts. The app records transitions here; the digest reads them.
create table public.stock_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  kind public.alert_kind not null,
  level text not null,
  message text not null,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  notified_at timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- Indexes (spec) and foreign-key helpers
-- ---------------------------------------------------------------------------------------------

create index stock_items_user_state_idx on public.stock_items (user_id, state);
create index chore_occurrences_user_due_idx on public.chore_occurrences (user_id, due_at);
create index receipt_lines_receipt_review_idx on public.receipt_lines (receipt_id, needs_review);
create index waste_collections_user_date_idx on public.waste_collections (user_id, collection_date);
create index products_user_barcode_idx on public.products (user_id, barcode);

create index stock_items_product_idx on public.stock_items (product_id);
create index stock_items_location_idx on public.stock_items (location_id);
create index stock_events_item_idx on public.stock_events (stock_item_id, occurred_at);
create index shopping_list_items_list_idx on public.shopping_list_items (list_id);
create index receipt_lines_receipt_idx on public.receipt_lines (receipt_id);
create index chore_occurrences_chore_idx on public.chore_occurrences (chore_id);
create index stock_alerts_open_idx on public.stock_alerts (user_id, product_id, kind) where resolved_at is null;

-- ---------------------------------------------------------------------------------------------
-- Stock state: recomputed from unopened, open_fraction and products.min_unopened.
-- Mirrored in src/features/inventory/stock-state.ts (unit-tested against the same cases).
-- ---------------------------------------------------------------------------------------------

create or replace function public.compute_stock_state(p_unopened numeric, p_open numeric, p_min numeric)
returns public.stock_state
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_unopened, 0) <= 0 and coalesce(p_open, 0) <= 0 then 'out'::public.stock_state
    when p_min is not null and coalesce(p_unopened, 0) < p_min then 'low'::public.stock_state
    else 'in_stock'::public.stock_state
  end;
$$;

create or replace function public.stock_items_set_state()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_min numeric;
  v_quantities_changed boolean;
begin
  v_quantities_changed := tg_op = 'INSERT'
    or new.unopened is distinct from old.unopened
    or new.open_fraction is distinct from old.open_fraction;

  -- "unknown" means not counted yet: keep it until a quantity is recorded.
  if tg_op = 'INSERT' and new.state = 'unknown' and new.unopened = 0 and new.open_fraction = 0 then
    return new;
  end if;
  if tg_op = 'UPDATE' and not v_quantities_changed and old.state = 'unknown' and new.state = 'unknown' then
    return new;
  end if;

  select p.min_unopened into v_min from public.products p where p.id = new.product_id;
  new.state := public.compute_stock_state(new.unopened, new.open_fraction, v_min);
  if v_quantities_changed then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger stock_items_set_state
before insert or update on public.stock_items
for each row execute function public.stock_items_set_state();

-- A changed minimum re-evaluates that product's counted stock.
create or replace function public.products_min_changed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.stock_items s
     set state = public.compute_stock_state(s.unopened, s.open_fraction, new.min_unopened)
   where s.product_id = new.id
     and s.state <> 'unknown';
  return null;
end;
$$;

create trigger products_min_changed
after update of min_unopened on public.products
for each row
when (old.min_unopened is distinct from new.min_unopened)
execute function public.products_min_changed();

-- ---------------------------------------------------------------------------------------------
-- Stock events: apply each delta to its stock item exactly once.
-- client_id is unique, so a replayed event (same client_id) is rejected before this runs, and
-- apply_sync_ops inserts with ON CONFLICT (client_id) DO NOTHING.
-- ---------------------------------------------------------------------------------------------

create or replace function public.stock_events_apply()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.stock_items s
     set unopened = greatest(0, s.unopened + new.delta_unopened),
         open_fraction = least(1, greatest(0, s.open_fraction + new.delta_open))
   where s.id = new.stock_item_id
     and s.user_id = new.user_id;
  return null;
end;
$$;

create trigger stock_events_apply
after insert on public.stock_events
for each row execute function public.stock_events_apply();

-- Events are an append-only ledger.
create or replace function public.stock_events_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'stock events cannot be changed' using errcode = '42501';
end;
$$;

create trigger stock_events_immutable
before update on public.stock_events
for each row execute function public.stock_events_immutable();

-- ---------------------------------------------------------------------------------------------
-- Row level security: every table, every policy scoped to auth.uid().
-- ---------------------------------------------------------------------------------------------

alter table public.categories enable row level security;
create policy "categories: signed-in users can read" on public.categories
  for select to authenticated using ((select auth.uid()) is not null);

do $$
declare
  t text;
begin
  foreach t in array array[
    'locations', 'products', 'stock_items', 'stock_events', 'shopping_lists',
    'shopping_list_items', 'receipts', 'receipt_lines', 'chores', 'chore_occurrences',
    'waste_types', 'waste_collections', 'notification_prefs', 'push_tokens', 'sync_queue',
    'household_settings', 'school_timetable', 'school_exceptions', 'budgets', 'stock_alerts'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "%1$s: owner only" on public.%1$I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

revoke all on public.categories from anon;
revoke insert, update, delete on public.categories from authenticated;
grant select on public.categories to authenticated;

-- The ledger tables are append-only for users.
revoke update, delete on public.stock_events from authenticated;
revoke update, delete on public.sync_queue from authenticated;

revoke all on function public.compute_stock_state(numeric, numeric, numeric) from public, anon;
grant execute on function public.compute_stock_state(numeric, numeric, numeric) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Defaults for a new household: seeded rows the user can edit, not hard-coded logic.
-- ---------------------------------------------------------------------------------------------

create or replace function public.seed_household_defaults(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saturday date;
begin
  insert into public.notification_prefs (user_id) values (p_user) on conflict do nothing;
  insert into public.household_settings (user_id) values (p_user) on conflict do nothing;

  -- School finish times. After-school airing = finish + 60 min travel offset:
  -- 16:35 Mon, 17:20 Tue, 14:15 Wed, 17:20 Thu, 14:15 Fri (as specified).
  insert into public.school_timetable (user_id, weekday, finish_time) values
    (p_user, 1, '15:35'), (p_user, 2, '16:20'), (p_user, 3, '13:15'),
    (p_user, 4, '16:20'), (p_user, 5, '13:15')
  on conflict do nothing;

  if not exists (select 1 from public.chores c where c.user_id = p_user) then
    -- Bed sheets: every second Saturday from the first Saturday on or after today (editable).
    v_saturday := current_date + ((6 - extract(isodow from current_date)::int + 7) % 7);

    insert into public.chores
      (user_id, kind, title, cadence, rule, preferred_time, window_minutes, anchor_date, checklist, sort_order)
    values
      (p_user, 'airing_morning', 'Air the rooms', 'custom',
        '{"type":"weekdays","days":[1,2,3,4,5],"time":"06:00","respectWake":true}', '06:00', 30, null, '{}', 10),
      (p_user, 'airing_morning', 'Air the rooms (weekend)', 'custom',
        '{"type":"weekdays","days":[6,7],"time":"08:30","respectWake":true}', '08:30', 30, null, '{}', 20),
      (p_user, 'airing_school', 'Air the rooms after school', 'custom',
        '{"type":"school"}', null, 30, null, '{}', 30),
      (p_user, 'bins', 'Rubbish and small bins', 'custom',
        '{"type":"weekdays","days":[3,7],"time":"18:00"}', '18:00', 30, null, '{}', 40),
      (p_user, 'weekend_prep_preview', 'Weekend prep preview', 'weekly',
        '{"type":"weekdays","days":[4],"time":"18:00"}', '18:00', 30, null, '{}', 50),
      (p_user, 'weekend_prep_followup', 'Weekend prep follow-up', 'weekly',
        '{"type":"weekdays","days":[5],"time":"15:00"}', '15:00', 30, null, '{}', 60),
      (p_user, 'cleaning_block', 'Weekly cleaning', 'weekly',
        '{"type":"weekdays","days":[6],"time":"10:00"}', '10:00', 120, null,
        array['Vacuum', 'Bathroom', 'Towels', 'Shopping'], 70),
      (p_user, 'bed_sheets', 'Change bed sheets', 'biweekly',
        '{"type":"every_n_weeks","weeks":2,"weekday":6,"time":"11:00"}', '11:00', 60, v_saturday, '{}', 80),
      (p_user, 'monthly_clean', 'Monthly clean and mop', 'monthly',
        '{"type":"nth_weekday","nth":1,"weekday":7,"time":"10:00","everyMonths":1,"startMonth":1}', '10:00', 120, null, '{}', 90),
      (p_user, 'windows', 'Clean the windows', 'quarterly',
        '{"type":"nth_weekday","nth":2,"weekday":7,"time":"10:00","everyMonths":3,"startMonth":1}', '10:00', 120, null, '{}', 100),
      (p_user, 'collection', 'Collection reminder', 'custom',
        '{"type":"collection","eveningTime":"18:00","morningTime":"06:15"}', '18:00', 30, null, '{}', 110);
  end if;

  if not exists (select 1 from public.locations l where l.user_id = p_user) then
    insert into public.locations (user_id, room, cabinet, shelf, sort_order, kind) values
      (p_user, 'Kitchen', null, null, 10, 'kitchen'),
      (p_user, 'Kitchen', 'Pantry', null, 11, 'pantry'),
      (p_user, 'Kitchen', 'Pantry', 'Shelf 1', 12, 'pantry'),
      (p_user, 'Kitchen', 'Pantry', 'Shelf 2', 13, 'pantry'),
      (p_user, 'Kitchen', 'Pantry', 'Shelf 3', 14, 'pantry'),
      (p_user, 'Kitchen', 'Fridge', null, 15, 'fridge'),
      (p_user, 'Kitchen', 'Freezer', null, 16, 'freezer'),
      (p_user, 'Bathroom', null, null, 20, 'bathroom'),
      (p_user, 'Living room', null, null, 30, 'living'),
      (p_user, 'Bedroom', null, null, 40, 'bedroom'),
      (p_user, 'Utility', null, null, 50, 'utility'),
      (p_user, 'Utility', 'Cleaning cupboard', null, 51, 'cleaning'),
      (p_user, 'Hallway', null, null, 60, 'hallway'),
      (p_user, 'Storage', null, null, 70, 'storage');
  end if;
end;
$$;

revoke all on function public.seed_household_defaults(uuid) from public, anon, authenticated;

-- New accounts get their defaults right after the profile row exists.
create or replace function public.profiles_seed_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_household_defaults(new.id);
  return null;
end;
$$;

revoke all on function public.profiles_seed_defaults() from public, anon, authenticated;

create trigger profiles_seed_defaults
after insert on public.profiles
for each row execute function public.profiles_seed_defaults();

-- Existing accounts (created before this migration) get them too.
select public.seed_household_defaults(p.id) from public.profiles p;

-- ---------------------------------------------------------------------------------------------
-- Offline sync: the app sends its queued changes in batches. Each op is recorded in sync_queue
-- under its client_id first, so a batch that is sent twice (lost response, retry after
-- reconnect) is applied once. Runs as the caller: RLS applies to every statement.
-- ---------------------------------------------------------------------------------------------

create or replace function public.apply_sync_ops(p_ops jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_op jsonb;
  v_entity text;
  v_kind text;
  v_client text;
  v_entity_id uuid;
  v_payload jsonb;
  v_queued uuid;
  v_cols text;
  v_updates text;
  v_key_cond text;
  v_key_cols text[];
  v_rows bigint;
  v_results jsonb := '[]'::jsonb;
  v_allowed constant text[] := array[
    'locations', 'products', 'stock_items', 'stock_events', 'shopping_lists',
    'shopping_list_items', 'receipts', 'receipt_lines', 'chores', 'chore_occurrences',
    'waste_types', 'waste_collections', 'notification_prefs', 'push_tokens',
    'household_settings', 'school_timetable', 'school_exceptions', 'budgets', 'stock_alerts',
    'profiles'
  ];
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) > 200 then
    raise exception 'send an array of at most 200 ops' using errcode = '22023';
  end if;

  for v_op in select value from jsonb_array_elements(p_ops) loop
    v_client := v_op ->> 'client_id';
    v_entity := v_op ->> 'entity';
    v_kind := v_op ->> 'op';
    begin
      if v_client is null or length(v_client) > 100 then
        raise exception 'missing client_id' using errcode = '22023';
      end if;
      if not (v_entity = any (v_allowed)) then
        raise exception 'unknown entity %', v_entity using errcode = '22023';
      end if;
      if v_kind not in ('upsert', 'delete') then
        raise exception 'unknown op %', v_kind using errcode = '22023';
      end if;
      v_entity_id := (v_op ->> 'entity_id')::uuid;
      v_payload := coalesce(v_op -> 'payload', '{}'::jsonb) - 'user_id';
      if v_entity = 'profiles' then
        v_payload := v_payload - 'id';
      else
        v_payload := v_payload || jsonb_build_object('user_id', v_uid);
      end if;

      insert into public.sync_queue (user_id, entity, entity_id, op, payload, client_id)
      values (v_uid, v_entity, v_entity_id, v_kind, v_payload, v_client)
      on conflict (client_id) do nothing
      returning id into v_queued;

      if v_queued is null then
        v_results := v_results || jsonb_build_object('client_id', v_client, 'status', 'duplicate');
        continue;
      end if;

      if v_entity = 'profiles' then
        -- Only these profile fields are editable; the username never changes.
        update public.profiles p
           set display_name = coalesce(v_payload ->> 'display_name', p.display_name),
               timezone = coalesce(v_payload ->> 'timezone', p.timezone),
               locale = coalesce(v_payload ->> 'locale', p.locale)
         where p.id = v_uid;
      elsif v_kind = 'delete' then
        if v_entity = 'school_timetable' then
          delete from public.school_timetable t
           where t.user_id = v_uid and t.weekday = (v_payload ->> 'weekday')::smallint;
        elsif v_entity in ('notification_prefs', 'household_settings') then
          raise exception '% cannot be deleted', v_entity using errcode = '22023';
        else
          execute format('delete from public.%I where id = $1', v_entity) using v_entity_id;
        end if;
      elsif v_entity = 'stock_events' then
        insert into public.stock_events
          (id, user_id, stock_item_id, delta_unopened, delta_open, reason, occurred_at, client_id)
        select r.id, v_uid, r.stock_item_id, r.delta_unopened, r.delta_open, r.reason,
               coalesce(r.occurred_at, now()), coalesce(r.client_id, v_client)
          from jsonb_populate_record(null::public.stock_events, v_payload) r
        on conflict (client_id) do nothing;
      else
        -- Update the columns the op carries when the row exists (and is visible under RLS);
        -- otherwise insert it. A row that belongs to someone else is invisible, so the insert
        -- then fails on its primary key instead of overwriting it.
        v_key_cond := case v_entity
          when 'notification_prefs' then 't.user_id = r.user_id'
          when 'household_settings' then 't.user_id = r.user_id'
          when 'school_timetable' then 't.user_id = r.user_id and t.weekday = r.weekday'
          else 't.id = r.id'
        end;
        v_key_cols := case v_entity
          when 'notification_prefs' then array['user_id']
          when 'household_settings' then array['user_id']
          when 'school_timetable' then array['user_id', 'weekday']
          else array['id', 'user_id']
        end;
        if v_key_cond = 't.id = r.id' and not (v_payload ? 'id') then
          v_payload := v_payload || jsonb_build_object('id', v_entity_id);
        end if;

        select string_agg(format('%I', a.attname), ', ' order by a.attnum),
               string_agg(format('%1$I = r.%1$I', a.attname), ', ' order by a.attnum)
                 filter (where a.attname <> all (v_key_cols))
          into v_cols, v_updates
          from pg_catalog.pg_attribute a
         where a.attrelid = format('public.%I', v_entity)::regclass
           and a.attnum > 0
           and not a.attisdropped
           and v_payload ? a.attname;
        if v_cols is null then
          raise exception 'empty payload' using errcode = '22023';
        end if;

        v_rows := 0;
        if v_updates is not null then
          execute format(
            'update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $1) r where %3$s',
            v_entity, v_updates, v_key_cond
          ) using v_payload;
          get diagnostics v_rows = row_count;
        end if;
        if v_rows = 0 then
          execute format(
            'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)',
            v_entity, v_cols
          ) using v_payload;
        end if;
      end if;

      v_results := v_results || jsonb_build_object('client_id', v_client, 'status', 'ok');
    exception when others then
      -- The sub-transaction (including the sync_queue row) rolls back, so the op can be retried.
      v_results := v_results || jsonb_build_object(
        'client_id', v_client, 'status', 'error', 'code', sqlstate, 'message', sqlerrm
      );
    end;
  end loop;

  return v_results;
end;
$$;

revoke all on function public.apply_sync_ops(jsonb) from public, anon;
grant execute on function public.apply_sync_ops(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Storage: private buckets for receipt photos and label photos, one folder per user.
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/webp']),
  ('labels', 'labels', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
on conflict (id) do nothing;

create policy "receipt and label photos: owner folder only" on storage.objects
  for all to authenticated
  using (bucket_id in ('receipts', 'labels') and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('receipts', 'labels') and (storage.foldername(name))[1] = (select auth.uid())::text);
