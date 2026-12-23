-- Car management: the household's cars, their documents (photos read on the phone), running
-- costs and deadlines (Pickerl, service, insurance, vignette, tyres, plates, licences, own ones).
-- Deadlines worked out from a car's details are written by the phone (auto = true) with stable
-- ids, the same way chore occurrences are, so the push sender only has to read them.

-- ---------------------------------------------------------------------------------------------
-- Cars
-- ---------------------------------------------------------------------------------------------

create table public.cars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  plate text check (plate is null or char_length(plate) <= 16),
  make text check (make is null or char_length(make) <= 60),
  model text check (model is null or char_length(model) <= 60),
  vin text check (vin is null or char_length(vin) <= 17),
  first_registration date,
  -- EU vehicle class from the registration (field J): M1 car, N1 van, L3e motorbike, ...
  category text check (category is null or char_length(category) <= 8),
  fuel text check (fuel is null or fuel in (
    'petrol', 'diesel', 'electric', 'hybrid', 'plugin_hybrid', 'lpg', 'cng', 'hydrogen', 'other'
  )),
  engine_cc integer check (engine_cc is null or engine_cc between 0 and 20000),
  power_kw integer check (power_kw is null or power_kw between 0 and 2000),
  -- The pixel-art car: { v, body, colour, roof, wheels, rim, extras, facing }.
  look jsonb check (look is null or (jsonb_typeof(look) = 'object' and pg_column_size(look) <= 4096)),
  odometer_km integer check (odometer_km is null or odometer_km between 0 and 3000000),
  odometer_on date,
  -- The month punched on the current §57a sticker, 'YYYY-MM'.
  pickerl_due text check (pickerl_due is null or pickerl_due ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  service_due_on date,
  service_due_km integer check (service_due_km is null or service_due_km between 0 and 3000000),
  service_every_months integer check (service_every_months is null or service_every_months between 1 and 60),
  service_every_km integer check (service_every_km is null or service_every_km between 1000 and 200000),
  insurer text check (insurer is null or char_length(insurer) <= 60),
  policy_no text check (policy_no is null or char_length(policy_no) <= 40),
  -- Hauptfälligkeit: the policy's yearly renewal date.
  insurance_renews_on date,
  premium_cents integer check (premium_cents is null or premium_cents between 0 and 100000000),
  premium_period text check (premium_period is null or premium_period in ('year', 'half', 'quarter', 'month')),
  vignette_kind text check (vignette_kind is null or vignette_kind in ('annual', '2month', '10day', '1day', 'none')),
  vignette_until date,
  plate_kind text not null default 'normal' check (plate_kind in ('normal', 'wunsch', 'wechsel')),
  wunsch_until date,
  plates_deposited_on date,
  -- { on_car, winter: { dot, tread_mm, measured_on, stored_at }, summer: {...} }
  tyres jsonb not null default '{}' check (jsonb_typeof(tyres) = 'object' and pg_column_size(tyres) <= 4096),
  -- { vest, triangle, first_aid, first_aid_until, papers }
  kit jsonb not null default '{}' check (jsonb_typeof(kit) = 'object' and pg_column_size(kit) <= 2048),
  -- [{ id, label, until_on, until_km }]
  warranties jsonb not null default '[]' check (
    jsonb_typeof(warranties) = 'array' and jsonb_array_length(warranties) <= 10
  ),
  notes text check (notes is null or char_length(notes) <= 2000),
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index cars_user_idx on public.cars (user_id);

-- ---------------------------------------------------------------------------------------------
-- Documents and photos (the image itself is in the private car-docs bucket)
-- ---------------------------------------------------------------------------------------------

create table public.car_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  car_id uuid not null references public.cars (id) on delete cascade,
  kind text not null check (kind in (
    'photo', 'registration', 'inspection', 'service', 'quote', 'insurance', 'other'
  )),
  title text check (title is null or char_length(title) <= 120),
  -- <user id>/<document id>.jpg in the car-docs bucket.
  image_path text check (image_path is null or char_length(image_path) <= 200),
  doc_date date,
  -- The values the person confirmed (never names or addresses from the registration).
  fields jsonb not null default '{}' check (jsonb_typeof(fields) = 'object' and pg_column_size(fields) <= 8192),
  amount_cents integer check (amount_cents is null or amount_cents between 0 and 100000000),
  odometer_km integer check (odometer_km is null or odometer_km between 0 and 3000000),
  -- An invoice can point at the quote it followed, to compare the two.
  quote_id uuid references public.car_documents (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index car_documents_car_idx on public.car_documents (car_id);
create index car_documents_user_idx on public.car_documents (user_id);
create index car_documents_quote_idx on public.car_documents (quote_id);

-- ---------------------------------------------------------------------------------------------
-- Running costs
-- ---------------------------------------------------------------------------------------------

create table public.car_costs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  car_id uuid not null references public.cars (id) on delete cascade,
  kind text not null check (kind in (
    'fuel', 'charging', 'service', 'repair', 'tyres', 'insurance', 'tax', 'vignette', 'pickerl',
    'parking', 'toll', 'wash', 'other'
  )),
  spent_on date not null,
  amount_cents integer not null check (amount_cents between 0 and 100000000),
  odometer_km integer check (odometer_km is null or odometer_km between 0 and 3000000),
  litres numeric(7, 2) check (litres is null or litres between 0 and 10000),
  kwh numeric(7, 2) check (kwh is null or kwh between 0 and 10000),
  note text check (note is null or char_length(note) <= 200),
  document_id uuid references public.car_documents (id) on delete set null,
  created_at timestamptz not null default now()
);

create index car_costs_car_idx on public.car_costs (car_id, spent_on);
create index car_costs_user_idx on public.car_costs (user_id);
create index car_costs_document_idx on public.car_costs (document_id);

-- ---------------------------------------------------------------------------------------------
-- Deadlines (car_id is null for a person's driving licence)
-- ---------------------------------------------------------------------------------------------

create table public.car_deadlines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  car_id uuid references public.cars (id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 30),
  title text not null check (char_length(title) between 1 and 120),
  detail text check (detail is null or char_length(detail) <= 400),
  due_on date not null,
  -- The first day it can be done (Pickerl window, Wunschkennzeichen renewal).
  window_from date,
  due_km integer check (due_km is null or due_km between 0 and 3000000),
  -- Days before due_on to remind, e.g. [30, 7, 0].
  remind_days jsonb not null default '[30, 7, 0]' check (
    jsonb_typeof(remind_days) = 'array' and jsonb_array_length(remind_days) <= 6
  ),
  -- Worked out by the phone from the car's details (replaced when they change).
  auto boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index car_deadlines_user_due_idx on public.car_deadlines (user_id, due_on);
create index car_deadlines_car_idx on public.car_deadlines (car_id);

-- ---------------------------------------------------------------------------------------------
-- Row level security, same rule as every other household table
-- ---------------------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['cars', 'car_documents', 'car_costs', 'car_deadlines'] loop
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
-- Storage: document and car photos, private, one folder per household account
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-docs', 'car-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
on conflict (id) do nothing;

create policy "car photos: owner folder only" on storage.objects
  for all to authenticated
  using (bucket_id = 'car-docs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'car-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------------------------
-- Sync: the same RPC, with the car tables on its allow-list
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
    'meals', 'food_logs', 'location_art', 'cars', 'car_documents', 'car_costs', 'car_deadlines',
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
