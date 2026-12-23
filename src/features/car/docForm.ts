/**
 * The review form for a car document: which fields each kind has, filling them from what the
 * phone read, and turning the confirmed values into the car's details (pure).
 */
import type { Car, CarCostKind, CarDocKind, CarFuel } from '@/db/schema';

import { isDate, isMonth, lastDay, nextPickerlDue } from './rules';

export type FieldType =
  'text' | 'plate' | 'date' | 'month' | 'km' | 'euro' | 'whole' | 'fuel' | 'period' | 'bool';

export type FieldDef = { key: string; label: string; type: FieldType; hint?: string };

export type FormValue = string | number | boolean | null;
export type FormValues = Record<string, FormValue>;
/** For each field read from the photo: the line of text it came from. */
export type FormSources = Record<string, string>;

export const DOC_FIELDS: Record<CarDocKind, FieldDef[]> = {
  registration: [
    { key: 'plate', label: 'Number plate (A)', type: 'plate' },
    { key: 'firstRegistration', label: 'First registration (B)', type: 'date' },
    { key: 'make', label: 'Make (D.1)', type: 'text' },
    { key: 'model', label: 'Model (D.3)', type: 'text' },
    { key: 'vin', label: 'VIN (E)', type: 'text' },
    { key: 'category', label: 'Vehicle class (J)', type: 'text' },
    { key: 'fuel', label: 'Fuel (P.3)', type: 'fuel' },
    { key: 'powerKw', label: 'Power in kW (P.2)', type: 'whole' },
    { key: 'engineCc', label: 'Engine in cm³ (P.1)', type: 'whole' },
    { key: 'colour', label: 'Colour (R)', type: 'text' },
  ],
  inspection: [
    { key: 'inspectedOn', label: 'Inspected on', type: 'date' },
    {
      key: 'nextDueMonth',
      label: 'New sticker: month punched',
      type: 'month',
      hint: 'The month and year on the new Begutachtungsplakette.',
    },
    { key: 'odometerKm', label: 'Odometer', type: 'km' },
    { key: 'passed', label: 'Passed (no serious defects)', type: 'bool' },
    { key: 'amountCents', label: 'Price paid', type: 'euro' },
  ],
  service: [
    { key: 'workshop', label: 'Workshop', type: 'text' },
    { key: 'date', label: 'Invoice date', type: 'date' },
    { key: 'totalCents', label: 'Total with VAT', type: 'euro' },
    { key: 'odometerKm', label: 'Odometer', type: 'km' },
    { key: 'nextServiceDate', label: 'Next service on', type: 'date' },
    { key: 'nextServiceKm', label: 'Next service at', type: 'km' },
  ],
  quote: [
    { key: 'workshop', label: 'Workshop', type: 'text' },
    { key: 'date', label: 'Quote date', type: 'date' },
    { key: 'totalCents', label: 'Quoted total with VAT', type: 'euro' },
  ],
  insurance: [
    { key: 'insurer', label: 'Insurer', type: 'text' },
    { key: 'policyNo', label: 'Policy number', type: 'text' },
    { key: 'startDate', label: 'Insured from', type: 'date' },
    {
      key: 'mainDueDate',
      label: 'Renews on (Hauptfälligkeit)',
      type: 'date',
      hint: 'Often the policy start date, every year.',
    },
    { key: 'premiumCents', label: 'Premium', type: 'euro' },
    { key: 'premiumPeriod', label: 'Paid', type: 'period' },
    { key: 'hasKasko', label: 'Includes Kasko (own damage)', type: 'bool' },
  ],
  photo: [],
  other: [
    { key: 'title', label: 'What it is', type: 'text' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'totalCents', label: 'Amount', type: 'euro' },
  ],
};

/** Found<T> fields (from the readers) → form values and where each came from. */
export function fromFound(found: Record<string, unknown>): {
  values: FormValues;
  sources: FormSources;
} {
  const values: FormValues = {};
  const sources: FormSources = {};
  for (const [key, hit] of Object.entries(found)) {
    if (!hit || typeof hit !== 'object' || !('value' in hit)) continue;
    const { value, line } = hit as { value: unknown; line?: unknown };
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      values[key] = value;
      if (typeof line === 'string') sources[key] = line;
    }
  }
  // The service reader may give a month only ("Nächstes Service 03/2028").
  if (typeof values.nextServiceDate === 'string' && isMonth(values.nextServiceDate)) {
    values.nextServiceDate = lastDay(values.nextServiceDate);
  }
  return { values, sources };
}

const str = (v: FormValue | undefined) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v: FormValue | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const date = (v: FormValue | undefined) => (isDate(v) ? v : null);

const FUELS: readonly CarFuel[] = [
  'petrol',
  'diesel',
  'electric',
  'hybrid',
  'plugin_hybrid',
  'lpg',
  'cng',
  'hydrogen',
  'other',
];

export type DocResult = {
  docDate: string | null;
  amountCents: number | null;
  odometerKm: number | null;
  title: string | null;
  carValues: Partial<Car>;
  cost: { kind: CarCostKind; amountCents: number; spentOn: string } | null;
};

/**
 * What a confirmed document means for the car. `update` false keeps the car as it is (an old
 * invoice, a previous policy); the document and its cost are still saved.
 */
export function applyDocument(
  kind: CarDocKind,
  v: FormValues,
  car: Pick<Car, 'first_registration' | 'category' | 'odometer_km' | 'odometer_on'>,
  today: string,
  update: boolean,
): DocResult {
  const carValues: Partial<Car> = {};
  const odometerKm = num(v.odometerKm);
  let docDate: string | null = null;
  let amountCents: number | null = null;
  let cost: DocResult['cost'] = null;
  let title: string | null = null;

  switch (kind) {
    case 'registration': {
      docDate = date(v.firstRegistration);
      if (update) {
        const plate = str(v.plate);
        if (plate) carValues.plate = plate.toUpperCase();
        if (date(v.firstRegistration)) carValues.first_registration = date(v.firstRegistration);
        if (str(v.make)) carValues.make = str(v.make);
        if (str(v.model)) carValues.model = str(v.model);
        if (str(v.vin)) carValues.vin = str(v.vin)!.toUpperCase().slice(0, 17);
        if (str(v.category)) carValues.category = str(v.category)!.slice(0, 8);
        if (typeof v.fuel === 'string' && FUELS.includes(v.fuel as CarFuel)) {
          carValues.fuel = v.fuel as CarFuel;
        }
        if (num(v.powerKw) != null) carValues.power_kw = Math.round(num(v.powerKw)!);
        if (num(v.engineCc) != null) carValues.engine_cc = Math.round(num(v.engineCc)!);
      }
      break;
    }
    case 'inspection': {
      docDate = date(v.inspectedOn) ?? today;
      amountCents = num(v.amountCents);
      if (amountCents) cost = { kind: 'pickerl', amountCents, spentOn: docDate };
      if (update) {
        const next =
          (isMonth(v.nextDueMonth) ? v.nextDueMonth : null) ??
          (v.passed !== false && isMonth(docDate.slice(0, 7))
            ? nextPickerlDue(car.first_registration, docDate.slice(0, 7), car.category)
            : null);
        if (next) carValues.pickerl_due = next;
      }
      break;
    }
    case 'service':
    case 'quote':
    case 'other': {
      docDate = date(v.date) ?? (kind === 'quote' ? null : today);
      amountCents = num(v.totalCents);
      title = str(v.workshop) ?? str(v.title);
      if (kind === 'service' && amountCents && docDate) {
        cost = { kind: 'service', amountCents, spentOn: docDate };
      }
      if (kind === 'service' && update) {
        if (date(v.nextServiceDate)) carValues.service_due_on = date(v.nextServiceDate);
        if (num(v.nextServiceKm) != null) carValues.service_due_km = num(v.nextServiceKm);
      }
      break;
    }
    case 'insurance': {
      docDate = date(v.startDate);
      title = str(v.insurer);
      if (update) {
        if (str(v.insurer)) carValues.insurer = str(v.insurer);
        if (str(v.policyNo)) carValues.policy_no = str(v.policyNo)!.slice(0, 40);
        const renews = date(v.mainDueDate) ?? date(v.startDate);
        if (renews) carValues.insurance_renews_on = renews;
        if (num(v.premiumCents) != null) carValues.premium_cents = num(v.premiumCents);
        const period = str(v.premiumPeriod);
        if (period === 'year' || period === 'half' || period === 'quarter' || period === 'month') {
          carValues.premium_period = period;
        }
      }
      break;
    }
    case 'photo':
      docDate = today;
      break;
  }

  // A newer odometer reading moves the car's own one on.
  if (update && odometerKm != null && docDate) {
    const newer = !car.odometer_on || docDate >= car.odometer_on;
    if (newer && (car.odometer_km == null || odometerKm >= car.odometer_km)) {
      carValues.odometer_km = odometerKm;
      carValues.odometer_on = docDate;
    }
  }
  return { docDate, amountCents, odometerKm, title, carValues, cost };
}
