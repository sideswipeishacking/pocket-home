# 0002: Additions to the specified data model

Date: 2026-12-15. Status: accepted.

## Context

The product spec lists the tables and columns of the data model. Building the screens showed
values the spec's model has nowhere to store. Each addition is marked `extension` in
`supabase/migrations/20261215130000_household_schema.sql`; this record says why.

## Decision

### Columns added to specified tables

| Table                 | Addition                                                                  | Why                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_state` enum     | `substituted`                                                             | The trip shows "planned, picked, substituted"; the enum had no value for it.                                                                                  |
| `locations`           | `kind`                                                                    | Which pixel room tile represents a room or cabinet (kitchen, pantry, fridge, ...).                                                                            |
| `products`            | `needs_review`, `label_image_path`                                        | The "unidentified, review later" path and label photos when there is no barcode.                                                                              |
| `shopping_lists`      | `finished_at`                                                             | When a trip ended, so the money view can place it in a month.                                                                                                 |
| `shopping_list_items` | `substitute_text`                                                         | What was bought instead, for the substituted state.                                                                                                           |
| `receipts`            | `list_id`, `raw_text`                                                     | The trip a receipt belongs to (budget vs spent), and the lines the user typed or pasted.                                                                      |
| `receipt_lines`       | `sort_order`, `location_id`                                               | Keep the receipt's order, and where confirmed stock goes.                                                                                                     |
| `chores`              | `rule`, `kind`, `checklist`                                               | An editable schedule rule (see `src/features/chores/rules.ts`), a stable kind for the seeded defaults, and checklist items such as the weekly cleaning block. |
| `chore_occurrences`   | `checklist_done`, `snoozed_until`                                         | Checklist progress and snoozing from Today or a notification.                                                                                                 |
| `waste_collections`   | `ready_at`                                                                | "Bins out" marks the collection ready and cancels the morning reminder.                                                                                       |
| `notification_prefs`  | `important_enabled`, `wake_time_weekday`, `wake_time_weekend`, `delivery` | Important-item alerts, morning airing tied to wake times, and local vs server delivery.                                                                       |

### Tables added

| Table                | Why                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `household_settings` | Travel time after school (drives airing times), XP display and reduced motion; the time zone is added by a later migration. |
| `school_timetable`   | School finish time per weekday; after-school airing is finish time plus travel time.                                        |
| `school_exceptions`  | Holidays (no after-school airing) and one-off finish times.                                                                 |
| `budgets`            | Monthly budgets for the money view; per-trip budgets stay on `shopping_lists`.                                              |
| `stock_alerts`       | Open and resolved alerts with when they were notified, so each is raised once and the digest can read them.                 |

## Consequences

- Every added table has row level security scoped to `auth.uid()`, like the specified ones.
- The app's local SQLite schema (`src/db/schema.ts`) mirrors these columns so they work offline.
- Later migrations add `sent_notifications` (server push, sent once) and the household time
  zone; they say so in their own header comments.
