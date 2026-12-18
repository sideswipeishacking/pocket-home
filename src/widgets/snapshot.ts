/**
 * What the widgets show, built from the local SQLite cache only (never the network), so widgets
 * work offline and render even when the app isn't running (Android widget task).
 */
import { openAlerts } from '@/features/alerts/repo';
import { querySchedule } from '@/features/chores/repo';
import { localTime } from '@/features/chores/rules';
import { readScheduleContext } from '@/features/household/context';
import {
  productTotals,
  queryItems,
  queryLocations,
  summariseRooms,
} from '@/features/inventory/repo';
import { readMeta } from '@/db/sync';
import { featureOn } from '@/features/modules/useFeatures';
import { resolveSprite } from '@/sprites/product-sprite';
import { spriteSvg } from '@/sprites/png';

export type WidgetSnapshot = {
  signedIn: boolean;
  /** Local time the cache was read, HH:mm. */
  updated: string;
  nextTask: { title: string; time: string; reason: string } | null;
  airing: { time: string; until: string; reason: string } | null;
  alerts: {
    productId: string;
    name: string;
    level: 'low' | 'out' | 'forecast';
    text: string;
    svg: string;
  }[];
  counts: { items: number; low: number; out: number };
  rooms: { id: string; name: string; kind: string; items: number; low: number; out: number }[];
};

export const emptySnapshot = (updated: string): WidgetSnapshot => ({
  signedIn: false,
  updated,
  nextTask: null,
  airing: null,
  alerts: [],
  counts: { items: 0, low: 0, out: 0 },
  rooms: [],
});

export function buildSnapshot(now = new Date()): WidgetSnapshot {
  const userId = readMeta('signed_in') === '0' ? null : readMeta('user_id');
  const ctx = userId ? readScheduleContext(userId) : null;
  const tz = ctx?.timeZone ?? 'Europe/Vienna';
  const updated = localTime(now, tz);
  if (!userId || !ctx) return emptySnapshot(updated);

  const upcoming = querySchedule(
    new Date(now.getTime() - 30 * 60_000),
    new Date(now.getTime() + 2 * 86_400_000),
  ).filter(
    (o) => o.status === 'open' && o.dueAt.getTime() + o.windowMinutes * 60_000 > now.getTime(),
  );
  const next = upcoming.find((o) => !o.kind.startsWith('airing')) ?? upcoming[0] ?? null;
  const airing = upcoming.find((o) => o.kind.startsWith('airing'));

  const items = queryItems();
  const totals = productTotals(items);
  const alerts = openAlerts();
  const alertRows = alerts
    .map((a) => {
      const total = totals.find((t) => t.product.id === a.product_id);
      if (!total) return null;
      const sprite = resolveSprite(total.product);
      return {
        productId: a.product_id,
        name: total.product.name,
        level: (a.level === 'out' ? 'out' : a.level === 'low' ? 'low' : 'forecast') as
          'low' | 'out' | 'forecast',
        text: a.message,
        svg: sprite ? spriteSvg(sprite.sprite, 48, sprite.runs) : '',
      };
    })
    .filter((a): a is NonNullable<typeof a> => !!a)
    .sort(
      (a, b) =>
        ({ out: 0, low: 1, forecast: 2 })[a.level] - { out: 0, low: 1, forecast: 2 }[b.level],
    );
  const unique = alertRows.filter(
    (a, i) => alertRows.findIndex((b) => b.productId === a.productId) === i,
  );

  return {
    signedIn: true,
    updated,
    nextTask: next
      ? { title: next.title, time: localTime(next.dueAt, tz), reason: next.reason }
      : null,
    airing: airing
      ? {
          time: localTime(airing.dueAt, tz),
          until: localTime(new Date(airing.dueAt.getTime() + airing.windowMinutes * 60_000), tz),
          reason: airing.reason,
        }
      : null,
    alerts: featureOn('today.running_low') ? unique.slice(0, 6) : [],
    counts: {
      items: totals.length,
      low: totals.filter((t) => t.state === 'low').length,
      out: totals.filter((t) => t.state === 'out').length,
    },
    rooms: summariseRooms(queryLocations(), items).map((r) => ({
      id: r.room.id,
      name: r.room.room,
      kind: r.room.kind ?? 'storage',
      items: r.itemCount,
      low: r.lowCount,
      out: r.outCount,
    })),
  };
}

export function safeSnapshot(now = new Date()): WidgetSnapshot {
  try {
    return buildSnapshot(now);
  } catch {
    return emptySnapshot(now.toTimeString().slice(0, 5));
  }
}
