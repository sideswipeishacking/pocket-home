/** Runs the alert engine over current stock and records transitions in stock_alerts. */
import { isNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId, nowIso } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import { stockAlerts, stockEvents, type StockAlert } from '@/db/schema';
import { readPrefs } from '@/features/household/context';
import { forecast } from '@/features/inventory/forecast';
import { productTotals, queryItems } from '@/features/inventory/repo';
import { currentUserId } from '@/lib/user';

import { decideAlerts, type AlertLevel } from './engine';

export type AlertToSend = {
  productId: string;
  kind: string;
  level: AlertLevel;
  title: string;
  body: string;
};

export function openAlerts(): StockAlert[] {
  return getDb().select().from(stockAlerts).where(isNull(stockAlerts.resolved_at)).all();
}

export function forecastsByProduct(now = new Date()) {
  const items = queryItems();
  const events = getDb().select().from(stockEvents).all();
  const itemToProduct = new Map(items.map((r) => [r.item.id, r.product.id]));
  const byProduct = new Map<string, typeof events>();
  for (const e of events) {
    const productId = itemToProduct.get(e.stock_item_id);
    if (!productId) continue;
    const list = byProduct.get(productId) ?? [];
    list.push(e);
    byProduct.set(productId, list);
  }
  return productTotals(items).map((t) => ({
    ...t,
    forecast: forecast(byProduct.get(t.product.id) ?? [], t.unopened + t.open, now),
  }));
}

/** Evaluate every product; returns the alerts that should notify now. */
export function evaluateAlerts(now = new Date()): AlertToSend[] {
  const userId = currentUserId();
  const prefs = readPrefs(userId);
  const open = openAlerts();
  const changes: Change[] = [];
  const toSend: AlertToSend[] = [];
  const at = now.toISOString();
  const pushMode = prefs.delivery === 'push';

  for (const t of forecastsByProduct(now)) {
    const decisions = decideAlerts(
      {
        productId: t.product.id,
        name: t.product.name,
        isImportant: t.product.is_important,
        min: t.product.min_unopened,
        minUnit: t.product.min_unit,
        unopened: t.unopened,
        open: t.open,
        state: t.state,
        daysLeft: t.forecast.kind === 'estimate' ? t.forecast.daysLeft : null,
      },
      open.filter((a) => a.product_id === t.product.id),
      {
        belowMinimum: prefs.below_minimum_enabled,
        important: prefs.important_enabled,
        forecast: prefs.forecast_enabled,
      },
    );
    for (const d of decisions) {
      if (d.type === 'open' || d.type === 'escalate') {
        // In push mode the server sends it and stamps notified_at; locally we send it ourselves.
        const notifiedAt = d.notify && pushMode ? null : at;
        if (d.type === 'open') {
          changes.push({
            entity: 'stock_alerts',
            op: 'put',
            row: {
              id: newId(),
              user_id: userId,
              product_id: t.product.id,
              kind: d.kind,
              level: d.level,
              message: d.message,
              opened_at: at,
              resolved_at: null,
              notified_at: notifiedAt,
            },
          });
        } else {
          changes.push({
            entity: 'stock_alerts',
            op: 'patch',
            key: { id: d.id },
            values: { level: d.level, message: d.message, notified_at: notifiedAt },
          });
        }
        if (d.notify && !pushMode) {
          toSend.push({
            productId: t.product.id,
            kind: d.kind,
            level: d.level,
            title:
              d.level === 'out'
                ? `Out: ${t.product.name}`
                : d.level === 'low'
                  ? `Low: ${t.product.name}`
                  : `Running low soon: ${t.product.name}`,
            body: d.message,
          });
        }
      } else if (d.type === 'update') {
        changes.push({
          entity: 'stock_alerts',
          op: 'patch',
          key: { id: d.id },
          values: { level: d.level, message: d.message },
        });
      } else {
        changes.push({
          entity: 'stock_alerts',
          op: 'patch',
          key: { id: d.id },
          values: { resolved_at: nowIso() },
        });
      }
    }
  }
  commit(changes, 'refresh');
  return toSend;
}
