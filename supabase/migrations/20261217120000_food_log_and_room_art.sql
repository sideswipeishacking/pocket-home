-- Pocket Home: product details and nutrition, meals and a food log, custom room art,
-- and work start times (the schedule's "school times" became work times).
-- See docs/decisions/0005-food-log-work-times-room-art.md.

-- ---------------------------------------------------------------------------------------------
-- Products: what the pack says. "name" stays the short name; full_name keeps brand and variant.
-- ---------------------------------------------------------------------------------------------

alter table public.products
  add column full_name text check (full_name is null or length(full_name) <= 300),
  -- Receipt spellings learned for this product, so later receipts match it.
  add column receipt_names jsonb not null default '[]'::jsonb
    check (jsonb_typeof(receipt_names) = 'array'),
  add column net_quantity numeric check (net_quantity is null or net_quantity > 0),
  add column net_unit text check (net_unit is null or net_unit in ('g', 'ml', 'pcs')),
  -- Per 100 g / 100 ml, as printed: energy_kcal, energy_kj, fat, saturated_fat, carbs, sugars,
  -- fiber, protein, salt.
  add column nutrition jsonb check (nutrition is null or jsonb_typeof(nutrition) = 'object'),
  add column ingredients text check (ingredients is null or length(ingredients) <= 4000),
  add column allergens jsonb not null default '[]'::jsonb check (jsonb_typeof(allergens) = 'array'),
  add column nutri_score text check (nutri_score is null or nutri_score ~ '^[a-e]$'),
  add column front_image_path text,
  add column back_image_path text,
  add column info_source text check (info_source is null or info_source in ('off', 'photo', 'manual', 'demo')),
  add column serving_size numeric check (serving_size is null or serving_size > 0);

-- ---------------------------------------------------------------------------------------------
-- Settings: nutrition targets; XP and levels are on by default now (Today page rewards).
-- ---------------------------------------------------------------------------------------------

alter table public.household_settings
  add column nutrition_targets jsonb check (nutrition_targets is null or jsonb_typeof(nutrition_targets) = 'object');
alter table public.household_settings alter column xp_enabled set default true;
update public.household_settings set xp_enabled = true where xp_enabled = false;

-- Work times: a start as well as a finish, so nothing is scheduled or sent during work.
alter table public.school_timetable add column start_time time;
alter table public.school_exceptions add column start_time time;
update public.chores set title = 'Air the rooms after work'
 where kind = 'airing_school' and title = 'Air the rooms after school';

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

  -- Work times (they began as school times; the finish times are the originally specified ones).
  -- After-work airing = finish + 60 min travel offset. Starts are editable in Settings › Schedule.
  insert into public.school_timetable (user_id, weekday, start_time, finish_time) values
    (p_user, 1, '08:00', '15:35'), (p_user, 2, '08:00', '16:20'), (p_user, 3, '08:00', '13:15'),
    (p_user, 4, '08:00', '16:20'), (p_user, 5, '08:00', '13:15')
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
      (p_user, 'airing_school', 'Air the rooms after work', 'custom',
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

-- ---------------------------------------------------------------------------------------------
-- Meals and the food log (one person: the account owner)
-- ---------------------------------------------------------------------------------------------

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'other')),
  eaten_at timestamptz not null default now(),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now()
);

create table public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  meal_id uuid references public.meals (id) on delete cascade,
  stock_item_id uuid references public.stock_items (id) on delete set null,
  title text not null check (length(title) between 1 and 160),
  amount numeric not null check (amount > 0),
  unit text not null check (unit in ('g', 'ml', 'pcs', 'pack')),
  grams numeric check (grams is null or grams >= 0),
  -- Nutrition of this amount, fixed when it was logged.
  nutrition jsonb check (nutrition is null or jsonb_typeof(nutrition) = 'object'),
  eaten_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index meals_user_eaten_idx on public.meals (user_id, eaten_at);
create index food_logs_user_eaten_idx on public.food_logs (user_id, eaten_at);
create index food_logs_meal_idx on public.food_logs (meal_id);
create index food_logs_product_idx on public.food_logs (product_id);
create index food_logs_stock_item_idx on public.food_logs (stock_item_id);

-- ---------------------------------------------------------------------------------------------
-- Custom pixel art for a room or cupboard
-- ---------------------------------------------------------------------------------------------

create table public.location_art (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  location_id uuid not null unique references public.locations (id) on delete cascade,
  -- { v, w, h, palette, pixels, stamps }: see src/features/pixelart/art.ts. Capped at 64 KB.
  art jsonb not null check (jsonb_typeof(art) = 'object' and pg_column_size(art) <= 65536),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Row level security, same rule as every other household table
-- ---------------------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['meals', 'food_logs', 'location_art'] loop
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

-- ---------------------------------------------------------------------------------------------
-- Sync: the same RPC, with the new tables on its allow-list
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
    'meals', 'food_logs', 'location_art', 'profiles'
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
