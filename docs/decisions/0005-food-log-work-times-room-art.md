# 0005: Product details, food log, work times and room art

Date: 2026-12-17. Status: accepted (the owner asked for barcode-first identification with photos as
the fallback, quick checkout with meals and a nutrition overview, "Work times" instead of "School
times" with no notifications during work, and their own pixel art for rooms).

## Context

Until now a product was a name, brand, pack size and barcode, and a barcode was only recognised if
it had been typed into this household before. Stock could only go down by whole packs ("Used
one"). Nothing recorded what was eaten.

The owner does not want a cloud AI provider. Barcode lookups online are acceptable; reading photos
must happen on the phone (see 0004).

## Decision

**Identification order.** Barcode → the household's own products → Open Food Facts (online, only
the number is sent, no account) → photos of the front and back read on the phone → typing. Every
automatically filled value is shown for the user to confirm before it is saved, and the product
records where its details came from (`info_source`: `off`, `photo`, `manual`, `demo`).

**Product details.** `name` stays the short name ("Vollmilch"); `full_name` keeps brand, variant and
size for receipts. New columns: net quantity and unit (`g`, `ml`, `pcs`), serving size, nutrition
per 100 g/ml (EU declaration fields), ingredients, allergens (EU-14 labels), Nutri-Score, front and
back photo paths. Photos are stored like label photos (on the phone first, then the private
`labels` bucket); Open Food Facts pictures are stored as links.

**Receipt names.** Confirming a receipt adds each matched line's spelling (upper-cased) to the
product's `receipt_names` (last 12 kept). Matching checks these before fuzzy similarity, so a
product bought once is recognised on the next receipt from any device.

**Using things.** One "use" is one `stock_events` row with reason `used` (taken from the open pack
first, then opening packs; never below zero, the shortfall is reported) plus, for food and drinks,
one `food_logs` row whose nutrition is fixed at that moment. Changing a product's values later does
not rewrite history. Undo writes a reverse `undo_use` event and deletes the log row.

**Meals.** `meals` group food log rows. The active meal is a device-local setting (`meta`), so each
phone can have its own open meal; finishing an empty meal deletes it.

**Nutrition overview.** Day, week (Monday first), month or any range of days, in local time. Totals
count entries without nutrition separately and say so, instead of treating them as zero. Ranges
show an average per logged day. Targets are the user's own; the EU Reference Intakes (Regulation
(EU) 1169/2011, Annex XIII) are offered as a labelled starting point, never applied silently.

**Work times.** The `school_timetable` tables keep their names (no data migration) but gain a start
time (assumed 08:00 until set). Scheduled chores never land inside work hours: an occurrence that
would is moved to the end of work plus travel time and says why. Local and push notifications that
fall inside work hours are held until work ends, then quiet hours apply as before.

**Room art.** `location_art` holds one picture per location (JSON: palette, pixels, furniture
stamps, wall and floor), capped at 64 KB by a check constraint. Owner-only RLS like every table.

## Consequences

- Open Food Facts data is volunteer-written: values can be missing or wrong. The app says where
  values came from and warns when numbers can't be right (sugars above carbohydrate, kJ and kcal
  disagreeing, macros above 100 g).
- Without a network, unknown barcodes fall through to photos. A barcode the household already has
  always works offline.
- Food logs are per account. Sharing nutrition between household members was not asked for.
