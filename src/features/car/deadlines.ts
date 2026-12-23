/**
 * The deadlines that follow from a car's details (pure). The repo writes them as car_deadlines
 * rows with auto = true and stable ids, so the push sender and other phones see the same list.
 */
import type { Car } from '@/db/schema';

import {
  addDays,
  annualVignette,
  austauschHint,
  dateForKm,
  daysBetween,
  depositEnds,
  inWinterPeriod,
  insuranceCancelBy,
  isDate,
  isMonth,
  lastDay,
  nextRenewal,
  nextSummerFrom,
  nextWinterStart,
  pickerlWindow,
  vignetteBuyOnlineBy,
  wunschRenewFrom,
  type OdometerReading,
} from './rules';

export type CarFacts = Pick<
  Car,
  | 'id'
  | 'name'
  | 'plate'
  | 'category'
  | 'first_registration'
  | 'pickerl_due'
  | 'service_due_on'
  | 'service_due_km'
  | 'insurer'
  | 'insurance_renews_on'
  | 'vignette_kind'
  | 'vignette_until'
  | 'plate_kind'
  | 'wunsch_until'
  | 'plates_deposited_on'
  | 'tyres'
  | 'kit'
  | 'warranties'
  | 'archived_at'
>;

export type AutoDeadline = {
  /** Unique per car: the row id is derived from car id + key. */
  key: string;
  kind: string;
  title: string;
  detail: string | null;
  due_on: string;
  window_from: string | null;
  due_km: number | null;
  /** Days before due_on to remind; negative = after it. */
  remind_days: number[];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "1 Feb 2027" */
export function dayText(date: string): string {
  return `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

/** "March 2027" */
export function monthText(month: string): string {
  const long = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${long[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

export const kmText = (km: number) => `${Math.round(km).toLocaleString('de-AT')} km`;

const uniqueDays = (days: number[]) => [...new Set(days.map((d) => Math.round(d)))].slice(0, 6);

export function autoDeadlines(
  car: CarFacts,
  readings: readonly OdometerReading[],
  today: string,
): AutoDeadline[] {
  if (car.archived_at) return [];
  const name = car.name;
  const out: AutoDeadline[] = [];

  // Pickerl ------------------------------------------------------------------------------------
  if (isMonth(car.pickerl_due)) {
    const w = pickerlWindow(car.pickerl_due);
    const overrun = daysBetween(w.dueEnd, w.latest);
    const parts = [`Can be done from ${dayText(w.earliest)}.`];
    if (overrun > 0) {
      parts.push(
        `You may still drive until ${dayText(w.latest)}, but other countries don't accept that overrun.`,
      );
    } else {
      parts.push('No overrun under the rules from 19 May 2027: get it done within the month.');
    }
    if (austauschHint(car.first_registration, car.pickerl_due, car.category)) {
      parts.push(
        'Under the new schedule this car may get a later date: ask for the free replacement sticker (Austauschplakette).',
      );
    }
    out.push({
      key: 'pickerl',
      kind: 'pickerl',
      title: `Pickerl for ${name}`,
      detail: parts.join(' '),
      due_on: w.dueEnd,
      window_from: w.earliest,
      due_km: null,
      remind_days: uniqueDays([
        daysBetween(w.earliest, w.dueEnd),
        30,
        7,
        0,
        ...(overrun > 14 ? [-(overrun - 14)] : []),
      ]),
    });
  }

  // Service ------------------------------------------------------------------------------------
  const byKm = car.service_due_km != null ? dateForKm(car.service_due_km, readings) : null;
  const serviceDates = [car.service_due_on, byKm].filter(isDate).sort();
  if (serviceDates.length > 0) {
    const due = serviceDates[0]!;
    const what = [
      car.service_due_on ? dayText(car.service_due_on) : null,
      car.service_due_km != null ? `at ${kmText(car.service_due_km)}` : null,
    ].filter(Boolean);
    out.push({
      key: 'service',
      kind: 'service',
      title: `Service for ${name}`,
      detail:
        what.length > 1
          ? `${what.join(' or ')}, whichever comes first.${byKm && byKm === due ? ' The date is estimated from your usual driving.' : ''}`
          : byKm === due
            ? `Due ${what[0]}; the date is estimated from your usual driving.`
            : null,
      due_on: due,
      window_from: null,
      due_km: car.service_due_km ?? null,
      remind_days: [30, 7, 0],
    });
  }

  // Insurance ----------------------------------------------------------------------------------
  if (isDate(car.insurance_renews_on)) {
    let renewal = nextRenewal(car.insurance_renews_on, today);
    if (insuranceCancelBy(renewal) < today) renewal = nextRenewal(addDays(renewal, 1), today);
    const cancelBy = insuranceCancelBy(renewal);
    out.push({
      key: 'insurance',
      kind: 'insurance',
      title: `Last day to cancel the insurance for ${name}`,
      detail: `The policy${car.insurer ? ` with ${car.insurer}` : ''} renews on ${dayText(renewal)}. To switch, the cancellation must reach the insurer by this day: send it a few days earlier. Compare offers first.`,
      due_on: cancelBy,
      window_from: null,
      due_km: null,
      remind_days: [42, 14, 3],
    });
  }

  // Vignette -----------------------------------------------------------------------------------
  if (isDate(car.vignette_until) && car.vignette_kind !== 'none') {
    const short = car.vignette_kind === '10day' || car.vignette_kind === '1day';
    const next = annualVignette(Number(car.vignette_until.slice(0, 4)) + 1);
    out.push({
      key: 'vignette',
      kind: 'vignette',
      title: `Vignette for ${car.plate ?? name} runs out`,
      detail: short
        ? 'Buy the next one at a sales point to have it at once.'
        : `Buy the next one online by ${dayText(vignetteBuyOnlineBy(car.vignette_until))} (online annual and 2-month vignettes start 18 days after buying), or at a sales point on the day. An annual vignette runs ${dayText(next.from)} to ${dayText(next.until)}.`,
      due_on: car.vignette_until,
      window_from: null,
      due_km: null,
      remind_days: short ? [1, 0] : [21, 7, 0],
    });
  }

  // Tyres --------------------------------------------------------------------------------------
  const onCar = car.tyres?.on_car ?? null;
  if (onCar === 'summer') {
    out.push({
      key: 'tyres',
      kind: 'tyres_winter',
      title: `Winter tyres for ${name}`,
      detail:
        'From 1 November to 15 April, winter tyres (at least 4 mm tread) are required in wintry conditions. Book the change early: tyre shops are often booked out for 1 to 2 weeks.',
      due_on: inWinterPeriod(today) ? today : nextWinterStart(today),
      window_from: null,
      due_km: null,
      remind_days: [31, 14, 0],
    });
  } else if (onCar === 'winter') {
    out.push({
      key: 'tyres',
      kind: 'tyres_summer',
      title: `Summer tyres for ${name}`,
      detail:
        'Winter tyres wear faster and brake longer when it is warm. The winter period ends on 15 April.',
      due_on: inWinterPeriod(today) ? nextSummerFrom(today) : today,
      window_from: null,
      due_km: null,
      remind_days: [7, 0],
    });
  }

  // Kit ----------------------------------------------------------------------------------------
  if (isMonth(car.kit?.first_aid_until ?? null)) {
    out.push({
      key: 'first_aid',
      kind: 'first_aid',
      title: `First-aid kit in ${name}`,
      detail:
        'Not a legal date, but the sterile parts expire. A first-aid kit, a warning vest and a warning triangle must be in the car.',
      due_on: lastDay(car.kit.first_aid_until!),
      window_from: null,
      due_km: null,
      remind_days: [30, 0],
    });
  }

  // Plates -------------------------------------------------------------------------------------
  if (car.plate_kind === 'wunsch' && isDate(car.wunsch_until)) {
    const from = wunschRenewFrom(car.wunsch_until);
    out.push({
      key: 'wunsch',
      kind: 'wunsch',
      title: `Renew the personalised plate ${car.plate ?? ''}`.trim(),
      detail: `A personalised plate is reserved for 15 years. It can be renewed from ${dayText(from)}.`,
      due_on: car.wunsch_until,
      window_from: from,
      due_km: null,
      remind_days: uniqueDays([daysBetween(from, car.wunsch_until), 30, 7]),
    });
  }
  if (isDate(car.plates_deposited_on)) {
    out.push({
      key: 'plates_deposit',
      kind: 'plates_deposit',
      title: `Plates handed in for ${name}`,
      detail: 'Plates handed in (hinterlegt) are kept for at most a year.',
      due_on: depositEnds(car.plates_deposited_on),
      window_from: null,
      due_km: null,
      remind_days: [30, 7],
    });
  }

  // Warranties ---------------------------------------------------------------------------------
  for (const w of car.warranties ?? []) {
    if (!w || typeof w.id !== 'string') continue;
    const kmDate = w.until_km != null ? dateForKm(w.until_km, readings) : null;
    const dates = [w.until_on, kmDate].filter(isDate).sort();
    if (dates.length === 0) continue;
    const label = w.label?.trim() || 'Warranty';
    const limits = [
      w.until_on ? dayText(w.until_on) : null,
      w.until_km != null ? kmText(w.until_km) : null,
    ].filter(Boolean);
    out.push({
      key: `warranty:${w.id}`,
      kind: 'warranty',
      title: `${label} ends for ${name}`,
      detail: `${limits.join(' or ')}${limits.length > 1 ? ', whichever comes first' : ''}. Have anything it covers checked before then.`,
      due_on: dates[0]!,
      window_from: null,
      due_km: w.until_km ?? null,
      remind_days: [60, 14],
    });
  }

  return out;
}

/** When each reminder for a deadline fires (local dates), soonest first, none before `today`. */
export function reminderDates(
  deadline: { due_on: string; remind_days: readonly number[] },
  today: string,
): string[] {
  return [...new Set(deadline.remind_days.map((d) => addDays(deadline.due_on, -d)))]
    .filter((d) => d >= today)
    .sort();
}
