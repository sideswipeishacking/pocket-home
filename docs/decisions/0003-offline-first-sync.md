# 0003: Offline-first data with a client-id outbox

Date: 2026-12-16. Status: accepted.

## Context

The spec requires the app to open, show cached inventory, lists and chores, and record stock
changes with no network, then reconnect without creating duplicates. Stock counts must never be
invented: "unknown" (never counted) is a different state from zero.

Two ways a change can be applied twice: the device resends a batch whose response was lost, and
the user taps twice while offline. Two ways data can be lost: a pull replaces local rows while a
change is still queued, and a rejected change blocks everything queued behind it.

## Decision

- **Local SQLite is what the screens read** (`expo-sqlite` + Drizzle, `src/db/`). Every write goes
  to SQLite first and to an outbox row in the same transaction.
- **Stock changes are events, never overwrites.** `stock_events` holds deltas with a reason
  (`used`, `opened`, `adjust_open`, `purchase`, `stocktake`, `correction`). A stock item's
  quantity is derived from its events. A stocktake or correction records a count, so "counted at
  zero" is distinct from "not counted". Moving an item changes its location, not its events.
- **Each outbox op has a `client_id`** created on the device. The server's `apply_sync_ops` RPC
  records the client id before applying the op (unique constraint), so a resent op is reported as
  "duplicate" and applied once. Receipt purchases use `receipt:<receipt id>:<line id>` as their
  client id, so confirming the same receipt twice cannot add stock twice.
- **Push before pull.** Ops go up in order, 100 at a time. A pull only happens when the outbox is
  empty and replaces the household's local rows in one transaction, so the screen never shows a
  state that drops a queued change.
- **Rejected ops do not block.** An op the server refuses for good (constraint, permission) is
  marked failed and listed in Settings > Data & sync, where it can be discarded.
- **Local data is bound to one account.** Signing in as someone else clears the local copy first.

## Consequences

- The server stays the source of truth; the device is a cache plus a queue.
- Conflicts resolve as "last op wins" per row, except stock, where events from both sides add up.
  For a one-household app this was judged good enough; there is no merge UI.
- Verified on an Android emulator on 2026-12-16: with airplane mode on, "Opened" and "Used" were
  recorded and shown locally while the server was unchanged; after reconnecting the server held
  exactly one event of each, with no duplicates. `src/db/sync.offline.test.ts` covers the resend
  path in unit tests and `supabase/tests/household.integration.test.ts` covers `apply_sync_ops`.
