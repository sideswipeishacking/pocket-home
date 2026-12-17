// POST (from pg_cron every 5 minutes, header x-cron-secret) -> { sent, skipped }
//
// Server-push fallback for households that chose delivery = 'push'. Sends, through the Expo Push
// API, what the device would otherwise schedule itself:
//   - chore occurrences the app materialised for the next 8 days (and snoozes),
//   - waste collection reminders (evening before; morning only if not marked ready),
//   - stock alerts the app opened with notified_at = null (state transitions only),
//   - one daily digest at the household's digest time when alerts are open.
// Quiet hours and work hours (household time zone) hold everything back until they end; a digest
// due during work goes out at finish + travel time. Each reminder is recorded in
// sent_notifications first, so it goes out at most once even if two runs overlap.
// Never logs tokens or message contents.

import { adminClient } from '../_shared/supabase.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const FRESH_MS = 15 * 60_000;
const DEFERRED_MS = 12 * 60 * 60_000;

type Prefs = {
  user_id: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
  digest_time: string;
  weekend_digest_time: string;
  forecast_enabled: boolean;
  below_minimum_enabled: boolean;
  important_enabled: boolean;
  collection_reminder_enabled: boolean;
  chores_enabled: boolean;
};

type Message = {
  key: string;
  channelId: 'chores' | 'stock' | 'collections' | 'digest';
  categoryId?: 'chore' | 'stock' | 'collection';
  title: string;
  body: string;
  data: Record<string, unknown>;
  alertId?: string;
};

function timingSafeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function parts(at: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(at);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? '';
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
    weekday,
    weekend: weekday >= 6,
  };
}

/** Work times (school_timetable + school_exceptions), as in src/features/chores/rules.ts. */
type Work = {
  timetable: { weekday: number; start_time: string | null; finish_time: string }[];
  exceptions: {
    starts_on: string;
    ends_on: string;
    kind: string;
    start_time: string | null;
    finish_time: string | null;
  }[];
  travel: number;
};

const DEFAULT_WORK_START = '08:00';

function workHours(at: Date, work: Work, tz: string): { start: number; finish: number } | null {
  const local = parts(at, tz);
  const covering = work.exceptions.filter(
    (e) => e.starts_on <= local.date && e.ends_on >= local.date,
  );
  if (covering.some((e) => e.kind === 'holiday')) return null;
  const row = work.timetable.find((t) => t.weekday === local.weekday);
  const override = covering.find((e) => e.kind === 'override' && e.finish_time);
  const finish = override?.finish_time ?? row?.finish_time;
  if (!finish) return null;
  const start = minutes(override?.start_time ?? row?.start_time ?? DEFAULT_WORK_START);
  return start < minutes(finish) ? { start, finish: minutes(finish) } : null;
}

function inWork(at: Date, work: Work, tz: string): boolean {
  const hours = workHours(at, work, tz);
  if (!hours) return false;
  const m = minutes(parts(at, tz).time);
  return m >= hours.start && m < hours.finish;
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

function inQuiet(at: Date, start: string, end: string, tz: string): boolean {
  const s = minutes(start);
  const e = minutes(end);
  if (s === e) return false;
  const m = minutes(parts(at, tz).time);
  return s < e ? m >= s && m < e : m >= s || m < e;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Due now, or held back by quiet hours or work hours that have just ended. */
function isDue(at: Date, now: Date, prefs: Prefs, tz: string, work: Work): boolean {
  const age = now.getTime() - at.getTime();
  if (age < 0) return false;
  if (age <= FRESH_MS) return true;
  return (
    age <= DEFERRED_MS &&
    (inQuiet(at, prefs.quiet_hours_start, prefs.quiet_hours_end, tz) || inWork(at, work, tz))
  );
}

async function sendExpo(tokens: string[], messages: Message[]) {
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  const payload = messages.flatMap((m) =>
    tokens.map((to) => ({
      to,
      title: m.title,
      body: m.body,
      data: m.data,
      channelId: m.channelId,
      categoryId: m.categoryId,
      sound: 'default',
      priority: 'high',
    })),
  );
  const tickets: { status: string; details?: { error?: string } }[] = [];
  for (let i = 0; i < payload.length; i += 100) {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(payload.slice(i, i + 100)),
    });
    if (!res.ok) throw new Error(`expo push ${res.status}`);
    const json = (await res.json()) as { data?: typeof tickets };
    tickets.push(...(json.data ?? []));
  }
  // Tokens Expo says are gone (app uninstalled, token rotated).
  const dead = new Set<string>();
  tickets.forEach((t, i) => {
    if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered')
      dead.add(payload[i]!.to);
  });
  return [...dead];
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  const given = req.headers.get('x-cron-secret') ?? '';
  if (req.method !== 'POST' || !secret || !timingSafeEqual(given, secret)) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const dryRun = Deno.env.get('EXPO_PUSH_DRY_RUN') === '1';
  const now = new Date();
  const admin = adminClient();
  let sent = 0;
  let skipped = 0;
  const preview: { user: string; key: string; title: string; body: string }[] = [];

  const { data: prefsRows, error } = await admin
    .from('notification_prefs')
    .select('*')
    .eq('delivery', 'push');
  if (error) {
    console.error('send-reminders: prefs query failed', error.code);
    return new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 });
  }

  for (const prefs of (prefsRows ?? []) as Prefs[]) {
    const userId = prefs.user_id;
    const { data: tokenRows } = await admin
      .from('push_tokens')
      .select('token')
      .eq('user_id', userId);
    const tokens = (tokenRows ?? []).map((t: { token: string }) => t.token);
    if (tokens.length === 0 && !dryRun) continue;
    const { data: settings } = await admin
      .from('household_settings')
      .select('time_zone, travel_offset_minutes')
      .eq('user_id', userId)
      .maybeSingle();
    const tz = (settings?.time_zone as string | null) ?? 'Europe/Vienna';
    if (inQuiet(now, prefs.quiet_hours_start, prefs.quiet_hours_end, tz)) continue;
    const [{ data: timetable }, { data: exceptions }] = await Promise.all([
      admin
        .from('school_timetable')
        .select('weekday, start_time, finish_time')
        .eq('user_id', userId),
      admin
        .from('school_exceptions')
        .select('starts_on, ends_on, kind, start_time, finish_time')
        .eq('user_id', userId),
    ]);
    const work: Work = {
      timetable: (timetable ?? []) as Work['timetable'],
      exceptions: (exceptions ?? []) as Work['exceptions'],
      travel: (settings?.travel_offset_minutes as number | null) ?? 60,
    };
    // Nothing is sent during work; held reminders go out on the first run after it.
    if (inWork(now, work, tz)) continue;

    const messages: Message[] = [];

    // Chores and collections -----------------------------------------------------------------
    if (prefs.chores_enabled || prefs.collection_reminder_enabled) {
      const since = new Date(now.getTime() - DEFERRED_MS).toISOString();
      const { data: occs } = await admin
        .from('chore_occurrences')
        .select(
          'id, chore_id, due_at, snoozed_until, completed_at, skipped_at, chores!inner(title, kind, is_active, checklist, window_minutes)',
        )
        .eq('user_id', userId)
        .is('completed_at', null)
        .is('skipped_at', null)
        .or(`due_at.gte.${since},snoozed_until.gte.${since}`)
        .lte('due_at', now.toISOString());
      for (const occ of occs ?? []) {
        const chore = (Array.isArray(occ.chores) ? occ.chores[0] : occ.chores) as {
          title: string;
          kind: string;
          is_active: boolean;
          checklist: string[];
          window_minutes: number;
        };
        if (!chore?.is_active) continue;
        const at = new Date(occ.snoozed_until ?? occ.due_at);
        if (!isDue(at, now, prefs, tz, work)) continue;
        const local = parts(new Date(occ.due_at), tz);
        const key = occ.snoozed_until ? `${occ.id}:snooze:${occ.snoozed_until}` : occ.id;
        if (chore.kind === 'collection') {
          if (!prefs.collection_reminder_enabled) continue;
          const evening = minutes(local.time) >= 12 * 60;
          const date = evening ? addDays(local.date, 1) : local.date;
          const { data: cols } = await admin
            .from('waste_collections')
            .select('id, ready_at, waste_types(name)')
            .eq('user_id', userId)
            .eq('collection_date', date);
          const pending = (cols ?? []).filter((c) => evening || !c.ready_at);
          if (pending.length === 0) continue;
          const names = pending.map((c) => {
            const t = Array.isArray(c.waste_types) ? c.waste_types[0] : c.waste_types;
            return (t as { name?: string } | null)?.name ?? 'Collection';
          });
          messages.push({
            key,
            channelId: 'collections',
            categoryId: 'collection',
            title: evening
              ? `Bins out tonight: ${names.join(', ')}`
              : `Collection today: ${names.join(', ')}`,
            body: evening
              ? `Collection tomorrow (${date}). Mark the bins as out when done.`
              : 'Not marked as out yet. This is the only morning reminder.',
            data: {
              kind: 'collection',
              choreId: occ.chore_id,
              dueAt: occ.due_at,
              collectionIds: pending.map((c) => c.id),
              path: '/tasks',
            },
          });
          continue;
        }
        if (!prefs.chores_enabled) continue;
        const end = parts(
          new Date(new Date(occ.due_at).getTime() + chore.window_minutes * 60_000),
          tz,
        ).time;
        messages.push({
          key,
          channelId: 'chores',
          categoryId: 'chore',
          title: chore.title,
          body: `${local.time}–${end}${chore.checklist?.length ? `. ${chore.checklist.join(', ')}.` : '. Scheduled in your Pocket Home tasks.'}`,
          data: { kind: 'chore', choreId: occ.chore_id, dueAt: occ.due_at, path: '/today' },
        });
      }
    }

    // Stock alerts (opened by the app on a state change, waiting for the server to send) ------
    const { data: alerts } = await admin
      .from('stock_alerts')
      .select('id, kind, level, message, product_id, products(name)')
      .eq('user_id', userId)
      .is('resolved_at', null)
      .is('notified_at', null)
      .in('level', ['low', 'out']);
    for (const a of alerts ?? []) {
      const enabled =
        a.kind === 'important_low' ? prefs.important_enabled : prefs.below_minimum_enabled;
      if (!enabled) continue;
      const p = (Array.isArray(a.products) ? a.products[0] : a.products) as {
        name?: string;
      } | null;
      messages.push({
        key: `stock:${a.id}:${a.level}`,
        channelId: 'stock',
        categoryId: 'stock',
        title: `${a.level === 'out' ? 'Out' : 'Low'}: ${p?.name ?? 'an item'}`,
        body: a.message,
        data: { kind: 'stock', productId: a.product_id, path: '/home' },
        alertId: a.id,
      });
    }

    // Daily digest ------------------------------------------------------------------------------
    if (prefs.forecast_enabled) {
      const local = parts(now, tz);
      let at = minutes((local.weekend ? prefs.weekend_digest_time : prefs.digest_time).slice(0, 5));
      // A digest time inside work hours moves to finish + travel time.
      const hours = workHours(now, work, tz);
      if (hours && at >= hours.start && at < hours.finish) at = hours.finish + work.travel;
      const m = minutes(local.time);
      if (m >= at && m < at + 15) {
        const { count } = await admin
          .from('stock_alerts')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .is('resolved_at', null);
        if ((count ?? 0) > 0) {
          messages.push({
            key: `digest:${local.date}`,
            channelId: 'digest',
            title: `Stock: ${count} open ${count === 1 ? 'alert' : 'alerts'}`,
            body: 'Open Pocket Home to see what is low and the run-out estimates.',
            data: { kind: 'digest', path: '/home' },
          });
        }
      }
    }

    if (messages.length === 0) continue;

    // Claim each reminder before sending: a key that already exists was sent by an earlier run.
    const { data: claimed } = await admin
      .from('sent_notifications')
      .upsert(
        messages.map((m) => ({ user_id: userId, occurrence_key: m.key, channel: m.channelId })),
        { onConflict: 'user_id,occurrence_key', ignoreDuplicates: true },
      )
      .select('occurrence_key');
    const fresh = new Set((claimed ?? []).map((c: { occurrence_key: string }) => c.occurrence_key));
    const toSend = messages.filter((m) => fresh.has(m.key));
    skipped += messages.length - toSend.length;
    if (toSend.length === 0) continue;

    try {
      if (dryRun) {
        preview.push(
          ...toSend.map((m) => ({ user: userId, key: m.key, title: m.title, body: m.body })),
        );
      } else {
        const dead = await sendExpo(tokens, toSend);
        if (dead.length > 0) await admin.from('push_tokens').delete().in('token', dead);
      }
      sent += toSend.length;
      const alertIds = toSend.map((m) => m.alertId).filter((id): id is string => !!id);
      if (alertIds.length > 0)
        await admin
          .from('stock_alerts')
          .update({ notified_at: now.toISOString() })
          .in('id', alertIds);
    } catch (e) {
      // Not delivered: release the claims so the next run tries again.
      console.error('send-reminders: delivery failed', e instanceof Error ? e.message : 'unknown');
      await admin
        .from('sent_notifications')
        .delete()
        .eq('user_id', userId)
        .in(
          'occurrence_key',
          toSend.map((m) => m.key),
        );
    }
  }

  console.log(`send-reminders: sent ${sent}, skipped ${skipped}`);
  return new Response(JSON.stringify(dryRun ? { sent, skipped, preview } : { sent, skipped }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
