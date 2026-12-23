/**
 * Cars, their documents, costs and deadlines: reads and writes through commit() (local first,
 * synced to the household). A car's own deadlines are worked out again after every change and
 * once a day (seasonal ones move on with the date).
 */
import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId, nowIso, stableId } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import {
  carCosts,
  carDeadlines,
  carDocuments,
  cars,
  type Car,
  type CarCost,
  type CarCostKind,
  type CarDeadline,
  type CarDocKind,
  type CarDocument,
} from '@/db/schema';
import { localDate } from '@/features/chores/rules';
import { readScheduleContext } from '@/features/household/context';
import { currentUserId } from '@/lib/user';

import { autoDeadlines } from './deadlines';
import { licenceDue, type OdometerReading } from './rules';

export const CAR_TABLES = ['cars', 'car_documents', 'car_costs', 'car_deadlines'] as const;

export function carToday(now = new Date()): string {
  return localDate(now, readScheduleContext(currentUserId()).timeZone);
}

// Reads -----------------------------------------------------------------------------------------

export function queryCars(): Car[] {
  return getDb()
    .select()
    .from(cars)
    .where(isNull(cars.archived_at))
    .orderBy(asc(cars.sort_order), asc(cars.created_at))
    .all();
}

export function queryCar(id: string): Car | null {
  return getDb().select().from(cars).where(eq(cars.id, id)).get() ?? null;
}

export function queryDocuments(carId: string): CarDocument[] {
  return getDb()
    .select()
    .from(carDocuments)
    .where(eq(carDocuments.car_id, carId))
    .orderBy(desc(carDocuments.doc_date), desc(carDocuments.created_at))
    .all();
}

export function queryDocument(id: string): CarDocument | null {
  return getDb().select().from(carDocuments).where(eq(carDocuments.id, id)).get() ?? null;
}

export function queryCosts(carId: string): CarCost[] {
  return getDb()
    .select()
    .from(carCosts)
    .where(eq(carCosts.car_id, carId))
    .orderBy(desc(carCosts.spent_on), desc(carCosts.created_at))
    .all();
}

/** Open deadlines, soonest first: one car's, or every car's and the licences. */
export function queryDeadlines(carId?: string): CarDeadline[] {
  const open = isNull(carDeadlines.done_at);
  const rows = getDb()
    .select()
    .from(carDeadlines)
    .where(carId ? and(open, eq(carDeadlines.car_id, carId)) : open)
    .orderBy(asc(carDeadlines.due_on))
    .all();
  if (carId) return rows;
  // Deadlines of cars taken off the list stay in the table until they are worked out again.
  const live = new Set(queryCars().map((c) => c.id));
  return rows.filter((d) => d.car_id === null || live.has(d.car_id));
}

export function queryLicences(): CarDeadline[] {
  return getDb()
    .select()
    .from(carDeadlines)
    .where(and(isNull(carDeadlines.car_id), eq(carDeadlines.kind, 'licence')))
    .orderBy(asc(carDeadlines.due_on))
    .all();
}

/** Every odometer reading known for a car: its own, its documents' and its costs'. */
export function readingsFor(car: Car): OdometerReading[] {
  const out: OdometerReading[] = [];
  if (car.odometer_km != null && car.odometer_on)
    out.push({ on: car.odometer_on, km: car.odometer_km });
  for (const d of queryDocuments(car.id)) {
    if (d.odometer_km != null && d.doc_date) out.push({ on: d.doc_date, km: d.odometer_km });
  }
  for (const c of queryCosts(car.id)) {
    if (c.odometer_km != null) out.push({ on: c.spent_on, km: c.odometer_km });
  }
  return out;
}

// Deadlines worked out from a car ----------------------------------------------------------------

const deadlineKey = (carId: string, key: string) => `car_deadline:${carId}:${key}`;

const sameList = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** The changes that bring a car's auto deadlines in line with its details. */
async function deadlineChanges(car: Car, today: string): Promise<Change[]> {
  const wanted = autoDeadlines(car, readingsFor(car), today);
  const existing = getDb()
    .select()
    .from(carDeadlines)
    .where(and(eq(carDeadlines.car_id, car.id), eq(carDeadlines.auto, true)))
    .all();
  const byId = new Map(existing.map((d) => [d.id, d]));
  const keep = new Set<string>();
  const changes: Change[] = [];
  const now = nowIso();
  for (const d of wanted) {
    const id = await stableId(deadlineKey(car.id, d.key));
    keep.add(id);
    const old = byId.get(id);
    const values = {
      kind: d.kind,
      title: d.title,
      detail: d.detail,
      due_on: d.due_on,
      window_from: d.window_from,
      due_km: d.due_km,
      remind_days: d.remind_days,
    };
    if (!old) {
      changes.push({
        entity: 'car_deadlines',
        op: 'put',
        row: {
          id,
          user_id: currentUserId(),
          car_id: car.id,
          ...values,
          auto: true,
          done_at: null,
          created_at: now,
          updated_at: now,
        },
      });
      continue;
    }
    const moved = old.due_on !== d.due_on;
    const same =
      !moved &&
      old.kind === d.kind &&
      old.title === d.title &&
      old.detail === d.detail &&
      old.window_from === d.window_from &&
      old.due_km === d.due_km &&
      sameList(old.remind_days ?? [], d.remind_days);
    if (same) continue;
    changes.push({
      entity: 'car_deadlines',
      op: 'patch',
      key: { id },
      // A new date is a new deadline: "done" was for the old one.
      values: { ...values, ...(moved ? { done_at: null } : {}), updated_at: now },
    });
  }
  for (const old of existing) {
    if (!keep.has(old.id))
      changes.push({ entity: 'car_deadlines', op: 'delete', key: { id: old.id } });
  }
  return changes;
}

/** Work every car's deadlines out again (after a sync, and as the date moves on). */
export async function refreshCarDeadlines(now = new Date()): Promise<void> {
  const today = carToday(now);
  const changes: Change[] = [];
  for (const car of getDb().select().from(cars).all()) {
    changes.push(...(await deadlineChanges(car, today)));
  }
  if (changes.length > 0) commit(changes, 'refresh');
}

async function commitWithDeadlines(changes: Change[], carId: string): Promise<void> {
  commit(changes);
  const car = queryCar(carId);
  if (!car) return;
  const follow = await deadlineChanges(car, carToday());
  if (follow.length > 0) commit(follow);
}

// Cars -------------------------------------------------------------------------------------------

export type CarValues = Partial<Omit<Car, 'id' | 'user_id' | 'created_at' | 'updated_at'>>;

export async function addCar(values: CarValues & { name: string }): Promise<string> {
  const id = newId();
  const now = nowIso();
  await commitWithDeadlines(
    [
      {
        entity: 'cars',
        op: 'put',
        row: {
          plate: null,
          make: null,
          model: null,
          vin: null,
          first_registration: null,
          category: 'M1',
          fuel: null,
          engine_cc: null,
          power_kw: null,
          look: null,
          odometer_km: null,
          odometer_on: null,
          pickerl_due: null,
          service_due_on: null,
          service_due_km: null,
          service_every_months: null,
          service_every_km: null,
          insurer: null,
          policy_no: null,
          insurance_renews_on: null,
          premium_cents: null,
          premium_period: null,
          vignette_kind: null,
          vignette_until: null,
          plate_kind: 'normal',
          wunsch_until: null,
          plates_deposited_on: null,
          tyres: {},
          kit: {},
          warranties: [],
          notes: null,
          sort_order: queryCars().length,
          archived_at: null,
          ...values,
          id,
          user_id: currentUserId(),
          created_at: now,
          updated_at: now,
        },
      },
    ],
    id,
  );
  return id;
}

export async function updateCar(id: string, values: CarValues): Promise<void> {
  await commitWithDeadlines(
    [{ entity: 'cars', op: 'patch', key: { id }, values: { ...values, updated_at: nowIso() } }],
    id,
  );
}

/** Off the list (sold, scrapped): history and documents stay, reminders stop. */
export async function archiveCar(id: string): Promise<void> {
  await updateCar(id, { archived_at: nowIso() });
}

/** Gone for good, with its documents, costs and deadlines (the server cascades the same way). */
export function deleteCar(id: string): void {
  const db = getDb();
  const changes: Change[] = [
    ...db
      .select({ id: carCosts.id })
      .from(carCosts)
      .where(eq(carCosts.car_id, id))
      .all()
      .map((r): Change => ({ entity: 'car_costs', op: 'delete', key: { id: r.id } })),
    ...db
      .select({ id: carDeadlines.id })
      .from(carDeadlines)
      .where(eq(carDeadlines.car_id, id))
      .all()
      .map((r): Change => ({ entity: 'car_deadlines', op: 'delete', key: { id: r.id } })),
    ...db
      .select({ id: carDocuments.id })
      .from(carDocuments)
      .where(eq(carDocuments.car_id, id))
      .all()
      .map((r): Change => ({ entity: 'car_documents', op: 'delete', key: { id: r.id } })),
    { entity: 'cars', op: 'delete', key: { id } },
  ];
  commit(changes);
}

// Documents -------------------------------------------------------------------------------------

export type NewDocument = {
  id?: string;
  carId: string;
  kind: CarDocKind;
  title?: string | null;
  imagePath?: string | null;
  docDate?: string | null;
  fields?: Record<string, unknown>;
  amountCents?: number | null;
  odometerKm?: number | null;
  quoteId?: string | null;
};

/**
 * Save a document with what the person confirmed. `carValues` updates the car in the same step
 * (a new sticker month, the next service, the renewal date), so the deadlines follow at once.
 * `cost` adds a running-cost entry for an invoice or premium.
 */
export async function saveDocument(
  doc: NewDocument,
  carValues: CarValues = {},
  cost?: { kind: CarCostKind; amountCents: number; spentOn: string } | null,
): Promise<string> {
  const id = doc.id ?? newId();
  const now = nowIso();
  const existing = doc.id ? queryDocument(doc.id) : null;
  const row = {
    car_id: doc.carId,
    kind: doc.kind,
    title: doc.title ?? null,
    image_path: doc.imagePath ?? null,
    doc_date: doc.docDate ?? null,
    fields: doc.fields ?? {},
    amount_cents: doc.amountCents ?? null,
    odometer_km: doc.odometerKm ?? null,
    quote_id: doc.quoteId ?? null,
  };
  const changes: Change[] = [
    existing
      ? { entity: 'car_documents', op: 'patch', key: { id }, values: { ...row, updated_at: now } }
      : {
          entity: 'car_documents',
          op: 'put',
          row: { ...row, id, user_id: currentUserId(), created_at: now, updated_at: now },
        },
  ];
  if (Object.keys(carValues).length > 0) {
    changes.push({
      entity: 'cars',
      op: 'patch',
      key: { id: doc.carId },
      values: { ...carValues, updated_at: now },
    });
  }
  if (cost && cost.amountCents > 0) {
    changes.push(
      costChange({ carId: doc.carId, ...cost, odometerKm: doc.odometerKm, documentId: id }),
    );
  }
  await commitWithDeadlines(changes, doc.carId);
  return id;
}

export function deleteDocument(id: string): void {
  const changes: Change[] = getDb()
    .select({ id: carCosts.id })
    .from(carCosts)
    .where(eq(carCosts.document_id, id))
    .all()
    .map((r) => ({
      entity: 'car_costs',
      op: 'patch',
      key: { id: r.id },
      values: { document_id: null },
    }));
  for (const d of getDb()
    .select({ id: carDocuments.id })
    .from(carDocuments)
    .where(eq(carDocuments.quote_id, id))
    .all()) {
    changes.push({
      entity: 'car_documents',
      op: 'patch',
      key: { id: d.id },
      values: { quote_id: null },
    });
  }
  changes.push({ entity: 'car_documents', op: 'delete', key: { id } });
  commit(changes);
}

// Costs -----------------------------------------------------------------------------------------

type NewCost = {
  carId: string;
  kind: CarCostKind;
  amountCents: number;
  spentOn: string;
  odometerKm?: number | null;
  litres?: number | null;
  kwh?: number | null;
  note?: string | null;
  documentId?: string | null;
};

function costChange(cost: NewCost): Change {
  return {
    entity: 'car_costs',
    op: 'put',
    row: {
      id: newId(),
      user_id: currentUserId(),
      car_id: cost.carId,
      kind: cost.kind,
      spent_on: cost.spentOn,
      amount_cents: Math.round(cost.amountCents),
      odometer_km: cost.odometerKm ?? null,
      litres: cost.litres ?? null,
      kwh: cost.kwh ?? null,
      note: cost.note?.trim() || null,
      document_id: cost.documentId ?? null,
      created_at: nowIso(),
    },
  };
}

export async function addCost(cost: NewCost): Promise<void> {
  await commitWithDeadlines([costChange(cost)], cost.carId);
}

export function deleteCost(id: string): void {
  commit([{ entity: 'car_costs', op: 'delete', key: { id } }]);
}

// Own deadlines and licences --------------------------------------------------------------------

export function addOwnDeadline(input: {
  carId: string | null;
  kind: string;
  title: string;
  detail?: string | null;
  dueOn: string;
  remindDays?: number[];
}): string {
  const id = newId();
  const now = nowIso();
  commit([
    {
      entity: 'car_deadlines',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        car_id: input.carId,
        kind: input.kind,
        title: input.title.trim().slice(0, 120),
        detail: input.detail?.trim() || null,
        due_on: input.dueOn,
        window_from: null,
        due_km: null,
        remind_days: input.remindDays ?? [30, 7, 0],
        auto: false,
        done_at: null,
        created_at: now,
        updated_at: now,
      },
    },
  ]);
  return id;
}

/** A person's driving licence: renewal 15 years after issue, old ones by 19 January 2033. */
export function addLicence(name: string, issuedOn: string | null): string {
  const due = licenceDue(issuedOn);
  return addOwnDeadline({
    carId: null,
    kind: 'licence',
    title: `Driving licence: ${name.trim() || 'licence'}`,
    detail:
      issuedOn && due !== '2033-01-19'
        ? `Issued ${issuedOn}. Licence cards are valid for 15 years: renew it at the licence office (Führerscheinbehörde).`
        : 'Paper licences and cards issued before 19 January 2013 must be exchanged for a new card by 19 January 2033.',
    dueOn: due,
    remindDays: [180, 60, 14],
  });
}

export function markDeadlineDone(id: string, done = true): void {
  commit([
    {
      entity: 'car_deadlines',
      op: 'patch',
      key: { id },
      values: { done_at: done ? nowIso() : null, updated_at: nowIso() },
    },
  ]);
}

export function deleteDeadline(id: string): void {
  commit([{ entity: 'car_deadlines', op: 'delete', key: { id } }]);
}
