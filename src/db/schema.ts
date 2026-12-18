/**
 * Local SQLite mirror of the server tables (see supabase/migrations). Column names match the
 * server, so a row can be sent to apply_sync_ops as it is. The DDL lives in migrations.ts.
 */
import { integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const bool = (name: string) => integer(name, { mode: 'boolean' });
const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>();

export const locations = sqliteTable('locations', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  room: text('room').notNull(),
  cabinet: text('cabinet'),
  shelf: text('shelf'),
  sort_order: integer('sort_order').notNull().default(0),
  kind: text('kind'),
});

export const products = sqliteTable('products', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  name: text('name').notNull(),
  brand: text('brand'),
  category: text('category').notNull(),
  pack_size: text('pack_size'),
  barcode: text('barcode'),
  sprite_seed: integer('sprite_seed').notNull(),
  sprite_template: text('sprite_template').notNull(),
  is_important: bool('is_important').notNull().default(false),
  min_unopened: real('min_unopened'),
  min_unit: text('min_unit'),
  created_at: text('created_at').notNull(),
  needs_review: bool('needs_review').notNull().default(false),
  label_image_path: text('label_image_path'),
  unit: text('unit'),
  /** Full name as printed on the pack, with brand and variant ("name" is the short name). */
  full_name: text('full_name'),
  /** Receipt spellings learned for this product ("MILS.VOLLM.3,5% 1L"), normalised upper case. */
  receipt_names: json<string[]>('receipt_names').notNull().default([]),
  /** Net quantity of one pack, e.g. 500 with net_unit 'g'. */
  net_quantity: real('net_quantity'),
  net_unit: text('net_unit').$type<NetUnit>(),
  /** Nutrition per 100 g (or 100 ml for liquids), as printed on the pack. */
  nutrition: json<Nutrition>('nutrition'),
  ingredients: text('ingredients'),
  allergens: json<string[]>('allergens').notNull().default([]),
  nutri_score: text('nutri_score'),
  front_image_path: text('front_image_path'),
  back_image_path: text('back_image_path'),
  /** Where the details came from: 'off' (Open Food Facts), 'photo', 'manual', 'demo'. */
  info_source: text('info_source'),
  /** One serving in net_unit, when the pack states it. */
  serving_size: real('serving_size'),
});

export type NetUnit = 'g' | 'ml' | 'pcs';

/** EU nutrition declaration, per 100 g or 100 ml. Missing values are left out, never guessed. */
export type Nutrition = {
  energy_kcal?: number;
  energy_kj?: number;
  fat?: number;
  saturated_fat?: number;
  carbs?: number;
  sugars?: number;
  fiber?: number;
  protein?: number;
  salt?: number;
};

export type StockState = 'in_stock' | 'low' | 'out' | 'unknown';

export const stockItems = sqliteTable('stock_items', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  product_id: text('product_id').notNull(),
  location_id: text('location_id'),
  unopened: real('unopened').notNull().default(0),
  open_fraction: real('open_fraction').notNull().default(0),
  state: text('state').$type<StockState>().notNull().default('unknown'),
  updated_at: text('updated_at').notNull(),
});

export const stockEvents = sqliteTable('stock_events', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  stock_item_id: text('stock_item_id').notNull(),
  delta_unopened: real('delta_unopened').notNull().default(0),
  delta_open: real('delta_open').notNull().default(0),
  reason: text('reason').notNull(),
  occurred_at: text('occurred_at').notNull(),
  client_id: text('client_id'),
});

export type ListItemState = 'planned' | 'picked' | 'purchased' | 'skipped' | 'substituted';

export const shoppingLists = sqliteTable('shopping_lists', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  title: text('title').notNull(),
  retailer: text('retailer'),
  budget_cents: integer('budget_cents'),
  state: text('state').$type<'open' | 'shopping' | 'done'>().notNull().default('open'),
  created_at: text('created_at').notNull(),
  finished_at: text('finished_at'),
});

export const shoppingListItems = sqliteTable('shopping_list_items', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  list_id: text('list_id').notNull(),
  product_id: text('product_id'),
  free_text: text('free_text'),
  quantity: real('quantity').notNull().default(1),
  unit: text('unit'),
  exact_brand: bool('exact_brand').notNull().default(false),
  state: text('state').$type<ListItemState>().notNull().default('planned'),
  est_price_cents: integer('est_price_cents'),
  actual_price_cents: integer('actual_price_cents'),
  sort_order: integer('sort_order').notNull().default(0),
  substitute_text: text('substitute_text'),
});

export const receipts = sqliteTable('receipts', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  retailer: text('retailer'),
  purchased_at: text('purchased_at'),
  total_cents: integer('total_cents'),
  deposit_cents: integer('deposit_cents').default(0),
  discount_cents: integer('discount_cents').default(0),
  image_path: text('image_path'),
  parse_state: text('parse_state')
    .$type<'pending' | 'parsed' | 'manual' | 'confirmed'>()
    .notNull()
    .default('pending'),
  confirmed_at: text('confirmed_at'),
  list_id: text('list_id'),
  raw_text: text('raw_text'),
  created_at: text('created_at').notNull(),
});

export const receiptLines = sqliteTable('receipt_lines', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  receipt_id: text('receipt_id').notNull(),
  raw_text: text('raw_text').notNull(),
  product_id: text('product_id'),
  quantity: real('quantity').default(1),
  unit_price_cents: integer('unit_price_cents'),
  line_total_cents: integer('line_total_cents'),
  confidence: real('confidence'),
  needs_review: bool('needs_review').notNull().default(true),
  sort_order: integer('sort_order').notNull().default(0),
  location_id: text('location_id'),
});

export const chores = sqliteTable('chores', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  title: text('title').notNull(),
  cadence: text('cadence').notNull(),
  interval_days: integer('interval_days'),
  anchor_date: text('anchor_date'),
  preferred_time: text('preferred_time'),
  window_minutes: integer('window_minutes').notNull().default(30),
  is_active: bool('is_active').notNull().default(true),
  kind: text('kind').notNull().default('custom'),
  rule: json<Record<string, unknown>>('rule').notNull(),
  checklist: json<string[]>('checklist').notNull(),
  sort_order: integer('sort_order').notNull().default(0),
});

export const choreOccurrences = sqliteTable('chore_occurrences', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  chore_id: text('chore_id').notNull(),
  due_at: text('due_at').notNull(),
  completed_at: text('completed_at'),
  skipped_at: text('skipped_at'),
  checklist_done: json<string[]>('checklist_done').notNull(),
  snoozed_until: text('snoozed_until'),
});

export const wasteTypes = sqliteTable('waste_types', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  name: text('name').notNull(),
  colour: text('colour'),
});

export const wasteCollections = sqliteTable('waste_collections', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  waste_type_id: text('waste_type_id').notNull(),
  collection_date: text('collection_date').notNull(),
  source: text('source').notNull().default('manual'),
  verified: bool('verified').notNull().default(false),
  ready_at: text('ready_at'),
});

export const notificationPrefs = sqliteTable('notification_prefs', {
  user_id: text('user_id').primaryKey(),
  quiet_hours_start: text('quiet_hours_start').notNull(),
  quiet_hours_end: text('quiet_hours_end').notNull(),
  digest_time: text('digest_time').notNull(),
  weekend_digest_time: text('weekend_digest_time').notNull(),
  forecast_enabled: bool('forecast_enabled').notNull(),
  below_minimum_enabled: bool('below_minimum_enabled').notNull(),
  collection_reminder_enabled: bool('collection_reminder_enabled').notNull(),
  important_enabled: bool('important_enabled').notNull(),
  wake_time_weekday: text('wake_time_weekday').notNull(),
  wake_time_weekend: text('wake_time_weekend').notNull(),
  delivery: text('delivery').$type<'local' | 'push'>().notNull(),
  chores_enabled: bool('chores_enabled').notNull(),
});

export const householdSettings = sqliteTable('household_settings', {
  user_id: text('user_id').primaryKey(),
  travel_offset_minutes: integer('travel_offset_minutes').notNull(),
  xp_enabled: bool('xp_enabled').notNull(),
  reduce_motion: text('reduce_motion').$type<'system' | 'always' | 'never'>().notNull(),
  updated_at: text('updated_at').notNull(),
  time_zone: text('time_zone'),
  /** Optional daily nutrition targets for the overview rings. */
  nutrition_targets: json<Nutrition>('nutrition_targets'),
  /** What the person chose to see: feature switches, overview nutrients, calorie limit. */
  preferences: json<Preferences>('preferences'),
});

/**
 * Stored choices about what the app shows (see src/features/modules/features.ts, which reads
 * them). Everything missing means its default, so older rows and new features need no migration.
 */
export type Preferences = {
  features?: Record<string, boolean>;
  nutrients?: string[];
  kcal_limit?: number | null;
};

export const schoolTimetable = sqliteTable(
  'school_timetable',
  {
    user_id: text('user_id').notNull(),
    weekday: integer('weekday').notNull(),
    finish_time: text('finish_time').notNull(),
    /** Work start; null on rows saved before work times had a start. */
    start_time: text('start_time'),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.weekday] })],
);

export const schoolExceptions = sqliteTable('school_exceptions', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  starts_on: text('starts_on').notNull(),
  ends_on: text('ends_on').notNull(),
  kind: text('kind').$type<'holiday' | 'override'>().notNull(),
  finish_time: text('finish_time'),
  note: text('note'),
  start_time: text('start_time'),
});

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'other';

/** A meal: a group of food log entries eaten together. */
export const meals = sqliteTable('meals', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  title: text('title').notNull(),
  meal_type: text('meal_type').$type<MealType>().notNull(),
  eaten_at: text('eaten_at').notNull(),
  note: text('note'),
  created_at: text('created_at').notNull(),
});

/**
 * Something eaten or used up, with the nutrition of that amount fixed at the time it was logged
 * (so later edits to the product don't rewrite history).
 */
export const foodLogs = sqliteTable('food_logs', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  product_id: text('product_id'),
  meal_id: text('meal_id'),
  stock_item_id: text('stock_item_id'),
  title: text('title').notNull(),
  amount: real('amount').notNull(),
  /** 'g' | 'ml' | 'pcs' | 'pack' */
  unit: text('unit').notNull(),
  /** The amount in grams or millilitres, when known; nutrition is per 100 of these. */
  grams: real('grams'),
  nutrition: json<Nutrition>('nutrition'),
  eaten_at: text('eaten_at').notNull(),
  created_at: text('created_at').notNull(),
});

/** Custom pixel art for a room or cupboard (photo pixelation and/or furniture stamps). */
export const locationArt = sqliteTable('location_art', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  location_id: text('location_id').notNull(),
  art: json<Record<string, unknown>>('art').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const budgets = sqliteTable('budgets', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  month: text('month').notNull(),
  amount_cents: integer('amount_cents').notNull(),
});

export type AlertKind = 'below_minimum' | 'forecast_7d' | 'important_low' | 'collection';

export const stockAlerts = sqliteTable('stock_alerts', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  product_id: text('product_id').notNull(),
  kind: text('kind').$type<AlertKind>().notNull(),
  level: text('level').notNull(),
  message: text('message').notNull(),
  opened_at: text('opened_at').notNull(),
  resolved_at: text('resolved_at'),
  notified_at: text('notified_at'),
});

/** Changes waiting to be sent to the server, oldest first. */
export const outbox = sqliteTable('outbox', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  client_id: text('client_id').notNull().unique(),
  entity: text('entity').notNull(),
  entity_id: text('entity_id').notNull(),
  op: text('op').$type<'upsert' | 'delete'>().notNull(),
  payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  created_at: text('created_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  failed: bool('failed').notNull().default(false),
  last_error: text('last_error'),
});

export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Tables mirrored from the server, in dependency order (parents first). */
export const syncedTables = {
  locations,
  products,
  stock_items: stockItems,
  stock_events: stockEvents,
  shopping_lists: shoppingLists,
  shopping_list_items: shoppingListItems,
  receipts,
  receipt_lines: receiptLines,
  chores,
  chore_occurrences: choreOccurrences,
  waste_types: wasteTypes,
  waste_collections: wasteCollections,
  notification_prefs: notificationPrefs,
  household_settings: householdSettings,
  school_timetable: schoolTimetable,
  school_exceptions: schoolExceptions,
  budgets,
  stock_alerts: stockAlerts,
  meals,
  food_logs: foodLogs,
  location_art: locationArt,
} as const;

export type SyncedEntity = keyof typeof syncedTables;

export type Location = typeof locations.$inferSelect;
export type Product = typeof products.$inferSelect;
export type StockItem = typeof stockItems.$inferSelect;
export type StockEvent = typeof stockEvents.$inferSelect;
export type ShoppingList = typeof shoppingLists.$inferSelect;
export type ShoppingListItem = typeof shoppingListItems.$inferSelect;
export type Receipt = typeof receipts.$inferSelect;
export type ReceiptLine = typeof receiptLines.$inferSelect;
export type Chore = typeof chores.$inferSelect;
export type ChoreOccurrence = typeof choreOccurrences.$inferSelect;
export type WasteType = typeof wasteTypes.$inferSelect;
export type WasteCollection = typeof wasteCollections.$inferSelect;
export type NotificationPrefs = typeof notificationPrefs.$inferSelect;
export type HouseholdSettings = typeof householdSettings.$inferSelect;
export type SchoolTimetableRow = typeof schoolTimetable.$inferSelect;
export type SchoolException = typeof schoolExceptions.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type StockAlert = typeof stockAlerts.$inferSelect;
export type Meal = typeof meals.$inferSelect;
export type FoodLog = typeof foodLogs.$inferSelect;
export type LocationArt = typeof locationArt.$inferSelect;
