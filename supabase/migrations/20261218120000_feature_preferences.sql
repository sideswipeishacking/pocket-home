-- What each person chose to see: feature switches, the nutrients in their overview and an
-- optional daily calorie limit. One JSON object; anything missing means its default, so new
-- switches need no migration. The existing row policies on household_settings cover it.
alter table public.household_settings add column if not exists preferences jsonb;
