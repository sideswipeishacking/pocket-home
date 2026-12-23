/**
 * Local schema migrations, applied in order and tracked with PRAGMA user_version.
 * Keep in step with schema.ts. Never edit a shipped migration: add a new one.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

const v1 = `
create table locations (
  id text primary key, user_id text not null, room text not null, cabinet text, shelf text,
  sort_order integer not null default 0, kind text
);
create table products (
  id text primary key, user_id text not null, name text not null, brand text,
  category text not null, pack_size text, barcode text, sprite_seed integer not null,
  sprite_template text not null, is_important integer not null default 0, min_unopened real,
  min_unit text, created_at text not null, needs_review integer not null default 0,
  label_image_path text, unit text
);
create index products_barcode_idx on products (barcode);
create table stock_items (
  id text primary key, user_id text not null, product_id text not null, location_id text,
  unopened real not null default 0, open_fraction real not null default 0,
  state text not null default 'unknown', updated_at text not null
);
create index stock_items_product_idx on stock_items (product_id);
create index stock_items_location_idx on stock_items (location_id);
create index stock_items_state_idx on stock_items (state);
create table stock_events (
  id text primary key, user_id text not null, stock_item_id text not null,
  delta_unopened real not null default 0, delta_open real not null default 0,
  reason text not null, occurred_at text not null, client_id text unique
);
create index stock_events_item_idx on stock_events (stock_item_id, occurred_at);
create table shopping_lists (
  id text primary key, user_id text not null, title text not null, retailer text,
  budget_cents integer, state text not null default 'open', created_at text not null,
  finished_at text
);
create table shopping_list_items (
  id text primary key, user_id text not null, list_id text not null, product_id text,
  free_text text, quantity real not null default 1, unit text,
  exact_brand integer not null default 0, state text not null default 'planned',
  est_price_cents integer, actual_price_cents integer, sort_order integer not null default 0,
  substitute_text text
);
create index shopping_list_items_list_idx on shopping_list_items (list_id);
create table receipts (
  id text primary key, user_id text not null, retailer text, purchased_at text,
  total_cents integer, deposit_cents integer default 0, discount_cents integer default 0,
  image_path text, parse_state text not null default 'pending', confirmed_at text,
  list_id text, raw_text text, created_at text not null
);
create table receipt_lines (
  id text primary key, user_id text not null, receipt_id text not null, raw_text text not null,
  product_id text, quantity real default 1, unit_price_cents integer, line_total_cents integer,
  confidence real, needs_review integer not null default 1, sort_order integer not null default 0,
  location_id text
);
create index receipt_lines_receipt_idx on receipt_lines (receipt_id, needs_review);
create table chores (
  id text primary key, user_id text not null, title text not null, cadence text not null,
  interval_days integer, anchor_date text, preferred_time text,
  window_minutes integer not null default 30, is_active integer not null default 1,
  kind text not null default 'custom', rule text not null default '{}',
  checklist text not null default '[]', sort_order integer not null default 0
);
create table chore_occurrences (
  id text primary key, user_id text not null, chore_id text not null, due_at text not null,
  completed_at text, skipped_at text, checklist_done text not null default '[]',
  snoozed_until text, unique (chore_id, due_at)
);
create index chore_occurrences_due_idx on chore_occurrences (due_at);
create table waste_types (
  id text primary key, user_id text not null, name text not null, colour text
);
create table waste_collections (
  id text primary key, user_id text not null, waste_type_id text not null,
  collection_date text not null, source text not null default 'manual',
  verified integer not null default 0, ready_at text
);
create index waste_collections_date_idx on waste_collections (collection_date);
create table notification_prefs (
  user_id text primary key, quiet_hours_start text not null, quiet_hours_end text not null,
  digest_time text not null, weekend_digest_time text not null,
  forecast_enabled integer not null, below_minimum_enabled integer not null,
  collection_reminder_enabled integer not null, important_enabled integer not null,
  wake_time_weekday text not null, wake_time_weekend text not null, delivery text not null,
  chores_enabled integer not null
);
create table household_settings (
  user_id text primary key, travel_offset_minutes integer not null, xp_enabled integer not null,
  reduce_motion text not null, updated_at text not null
);
create table school_timetable (
  user_id text not null, weekday integer not null, finish_time text not null,
  primary key (user_id, weekday)
);
create table school_exceptions (
  id text primary key, user_id text not null, starts_on text not null, ends_on text not null,
  kind text not null, finish_time text, note text
);
create table budgets (
  id text primary key, user_id text not null, month text not null, amount_cents integer not null
);
create table stock_alerts (
  id text primary key, user_id text not null, product_id text not null, kind text not null,
  level text not null, message text not null, opened_at text not null, resolved_at text,
  notified_at text
);
create index stock_alerts_open_idx on stock_alerts (product_id, kind, resolved_at);
create table outbox (
  seq integer primary key autoincrement, client_id text not null unique, entity text not null,
  entity_id text not null, op text not null, payload text not null, created_at text not null,
  attempts integer not null default 0, failed integer not null default 0, last_error text
);
create table meta (key text primary key, value text not null);
`;

/** v2: household time zone (server migration 20261215150000). */
const v2 = `alter table household_settings add column time_zone text;`;

/** v3: product details and nutrition, meals and food log, room art, work start times (server 20261217120000). */
const v3 = `
alter table products add column full_name text;
alter table products add column receipt_names text not null default '[]';
alter table products add column net_quantity real;
alter table products add column net_unit text;
alter table products add column nutrition text;
alter table products add column ingredients text;
alter table products add column allergens text not null default '[]';
alter table products add column nutri_score text;
alter table products add column front_image_path text;
alter table products add column back_image_path text;
alter table products add column info_source text;
alter table products add column serving_size real;
alter table household_settings add column nutrition_targets text;
alter table school_timetable add column start_time text;
alter table school_exceptions add column start_time text;
create table meals (
  id text primary key, user_id text not null, title text not null, meal_type text not null,
  eaten_at text not null, note text, created_at text not null
);
create index meals_eaten_idx on meals (eaten_at);
create table food_logs (
  id text primary key, user_id text not null, product_id text, meal_id text, stock_item_id text,
  title text not null, amount real not null, unit text not null, grams real, nutrition text,
  eaten_at text not null, created_at text not null
);
create index food_logs_eaten_idx on food_logs (eaten_at);
create index food_logs_meal_idx on food_logs (meal_id);
create table location_art (
  id text primary key, user_id text not null, location_id text not null unique, art text not null,
  updated_at text not null
);
`;

/** v4: what each person chose to see (server 20261218120000). */
const v4 = `alter table household_settings add column preferences text;`;

/** v5: task reminders, remind until done, items a task uses, removed default tasks (server 20261220120000). */
const v5 = `
alter table chores add column reminders text;
alter table chores add column nag_minutes integer;
alter table chores add column supplies text not null default '[]';
alter table chores add column removed_at text;
alter table chore_occurrences add column supplies_used text;
`;

/** v6: cars, their documents, costs and deadlines (server 20261220130000). */
const v6 = `
create table cars (
  id text primary key, user_id text not null, name text not null, plate text, make text,
  model text, vin text, first_registration text, category text, fuel text, engine_cc integer,
  power_kw integer, look text, odometer_km integer, odometer_on text, pickerl_due text,
  service_due_on text, service_due_km integer, service_every_months integer,
  service_every_km integer, insurer text, policy_no text, insurance_renews_on text,
  premium_cents integer, premium_period text, vignette_kind text, vignette_until text,
  plate_kind text not null default 'normal', wunsch_until text, plates_deposited_on text,
  tyres text not null default '{}', kit text not null default '{}',
  warranties text not null default '[]', notes text, sort_order integer not null default 0,
  archived_at text, created_at text not null, updated_at text not null
);
create table car_documents (
  id text primary key, user_id text not null, car_id text not null, kind text not null,
  title text, image_path text, doc_date text, fields text not null default '{}',
  amount_cents integer, odometer_km integer, quote_id text, created_at text not null,
  updated_at text not null
);
create index car_documents_car_idx on car_documents (car_id);
create table car_costs (
  id text primary key, user_id text not null, car_id text not null, kind text not null,
  spent_on text not null, amount_cents integer not null, odometer_km integer, litres real,
  kwh real, note text, document_id text, created_at text not null
);
create index car_costs_car_idx on car_costs (car_id, spent_on);
create table car_deadlines (
  id text primary key, user_id text not null, car_id text, kind text not null,
  title text not null, detail text, due_on text not null, window_from text, due_km integer,
  remind_days text not null default '[30,7,0]', auto integer not null default 0, done_at text,
  created_at text not null, updated_at text not null
);
create index car_deadlines_due_idx on car_deadlines (due_on);
`;

/** v7: when each task was added (server 20261220140000). */
const v7 = `alter table chores add column created_at text;`;

const migrations: string[] = [v1, v2, v3, v4, v5, v6, v7];

export function migrate(db: SQLiteDatabase): void {
  const row = db.getFirstSync<{ user_version: number }>('pragma user_version');
  const current = row?.user_version ?? 0;
  for (let version = current; version < migrations.length; version += 1) {
    db.withTransactionSync(() => {
      db.execSync(migrations[version] ?? '');
      db.execSync(`pragma user_version = ${version + 1}`);
    });
  }
}

export const LOCAL_SCHEMA_VERSION = migrations.length;
