/**
 * Austrian car rules as plain date arithmetic (no I/O). Dates are 'YYYY-MM-DD' strings in the
 * household's time zone, months 'YYYY-MM'. Sources (checked December 2026):
 * - Pickerl (§57a KFG): WKO and ÖAMTC; the 42. KFG-Novelle (BGBl. I 79/2026) changes the
 *   schedule and the window from 19 May 2027.
 * - Vignette, winter equipment, licences, plates, insurance cancellation, quotes: ASFINAG,
 *   oesterreich.gv.at, ÖAMTC, Arbeiterkammer.
 * Everything here is a suggestion the person confirms (the sticker, the policy, the invoice win).
 */

export const NEW_PICKERL_RULES_FROM = '2027-05-19';
/** The transition: stickers due January to October 2027 keep the overrun, until November. */
const TRANSITION_LAST_DUE = '2027-10';
const TRANSITION_OVERRUN_END = '2027-11-30';
/** Old-style licences (paper, and cards from before 19 Jan 2013) must be exchanged by then. */
export const OLD_LICENCE_EXCHANGE_BY = '2033-01-19';
const NEW_LICENCE_FROM = '2013-01-19';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^(\d{4})-(\d{2})$/;

const utc = (date: string) => new Date(`${date}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function isDate(value: unknown): value is string {
  return typeof value === 'string' && DATE.test(value) && !Number.isNaN(utc(value).getTime());
}

export function isMonth(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = MONTH.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

export function addDays(date: string, days: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
}

export function addMonthsToMonth(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function firstDay(month: string): string {
  return `${month}-01`;
}

export function lastDay(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(days).padStart(2, '0')}`;
}

/** Same day n months later; a day past the month's end becomes its last day (31 Jan + 1 → 28 Feb). */
export function addMonths(date: string, months: number): string {
  const month = addMonthsToMonth(date.slice(0, 7), months);
  const day = Number(date.slice(8, 10));
  const last = lastDay(month);
  return Number(last.slice(8, 10)) < day ? last : `${month}-${String(day).padStart(2, '0')}`;
}

export function addYears(date: string, years: number): string {
  return addMonths(date, years * 12);
}

const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

// ---------------------------------------------------------------------------------------------
// Pickerl (§57a wiederkehrende Begutachtung)
// ---------------------------------------------------------------------------------------------

export type PickerlRule = 'old' | 'transition' | 'new';

export type PickerlWindow = {
  /** First day the inspection may be done. */
  earliest: string;
  /** Last day of the punched month. */
  dueEnd: string;
  /** Last day the car may be driven without a new sticker (dueEnd under the new rules). */
  latest: string;
  rule: PickerlRule;
};

/**
 * When the inspection for a sticker punched `due` ('YYYY-MM') may be done.
 * Old rules: from the start of the month before, until the end of the 4th month after.
 * From 19 May 2027: up to 4 months early, no overrun. Stickers due January to October 2027 keep
 * the overrun until 30 November 2027 (ÖAMTC: a sticker punched October 2027 can be inspected
 * 1 June to 30 November 2027).
 */
export function pickerlWindow(due: string): PickerlWindow {
  const dueEnd = lastDay(due);
  if (due > TRANSITION_LAST_DUE) {
    return { earliest: firstDay(addMonthsToMonth(due, -4)), dueEnd, latest: dueEnd, rule: 'new' };
  }
  const oldEarliest = firstDay(addMonthsToMonth(due, -1));
  // The longer lead time only exists from the day the new rules start.
  const newEarliest = later(firstDay(addMonthsToMonth(due, -4)), NEW_PICKERL_RULES_FROM);
  const earliest = earlier(oldEarliest, newEarliest);
  const oldLatest = lastDay(addMonthsToMonth(due, 4));
  if (due < '2027-01') return { earliest, dueEnd, latest: oldLatest, rule: 'old' };
  return {
    earliest,
    dueEnd,
    latest: earlier(oldLatest, TRANSITION_OVERRUN_END),
    rule: 'transition',
  };
}

export type PickerlScheme = 'four_two_one' | 'three_two_one' | 'own';

/**
 * Which schedule a vehicle class follows on a date. M1 cars and L-class (and light trailers)
 * move from 3-2-1 to 4-2-2-2-1 on 19 May 2027; light vans (N1) stay on 3-2-1. Anything else
 * (taxis, trucks, historic vehicles): the person enters the date from the sticker.
 */
export function pickerlScheme(category: string | null | undefined, onDate: string): PickerlScheme {
  const c = (category ?? 'M1').toUpperCase();
  const light = c === 'M1' || c.startsWith('L') || c === 'O1' || c === 'O2';
  if (light) return onDate >= NEW_PICKERL_RULES_FROM ? 'four_two_one' : 'three_two_one';
  if (c === 'N1') return 'three_two_one';
  return 'own';
}

/** Vehicle ages (in years) at which an inspection is due, up to 40. */
function dueAges(scheme: PickerlScheme): number[] {
  if (scheme === 'own') return [];
  const out = scheme === 'four_two_one' ? [4, 6, 8, 10] : [3, 5];
  for (let age = out[out.length - 1]! + 1; age <= 40; age += 1) out.push(age);
  return out;
}

/**
 * The next punched month after the one on the current sticker (the punched month stays the
 * same; it is the first-registration month unless the authority moved it, so the current
 * sticker's month wins). Null when it can't be worked out.
 */
export function nextPickerlDue(
  firstRegistration: string | null | undefined,
  currentDue: string,
  category: string | null | undefined,
): string | null {
  if (!isDate(firstRegistration) || !isMonth(currentDue)) return null;
  const regYear = Number(firstRegistration.slice(0, 4));
  const age = Number(currentDue.slice(0, 4)) - regYear;
  const month = currentDue.slice(5, 7);
  // The next inspection happens after this one, so it follows the rules in force by then.
  for (let next = age + 1; next <= 40; next += 1) {
    const candidate = `${regYear + next}-${month}`;
    if (dueAges(pickerlScheme(category, lastDay(candidate))).includes(next)) return candidate;
  }
  return null;
}

/**
 * A suggestion for a car without a sticker date yet: the first due date under the rules in
 * force then whose driving window has not ended. Null for classes with their own schedule.
 */
export function suggestPickerlDue(
  firstRegistration: string | null | undefined,
  category: string | null | undefined,
  today: string,
): string | null {
  if (!isDate(firstRegistration)) return null;
  const month = firstRegistration.slice(5, 7);
  const regYear = Number(firstRegistration.slice(0, 4));
  for (let age = 1; age <= 40; age += 1) {
    const candidate = `${regYear + age}-${month}`;
    if (!dueAges(pickerlScheme(category, lastDay(candidate))).includes(age)) continue;
    if (pickerlWindow(candidate).latest >= today) return candidate;
  }
  return null;
}

/**
 * True when a sticker falls on an age the new schedule skips (3, 5, 7, 9) and is due after the
 * change: such cars can get a free replacement sticker (Austauschplakette) with the later date
 * from 19 May 2027, once per vehicle.
 */
export function austauschHint(
  firstRegistration: string | null | undefined,
  currentDue: string | null | undefined,
  category: string | null | undefined,
): boolean {
  if (!isDate(firstRegistration) || !isMonth(currentDue)) return false;
  if (pickerlScheme(category, '2099-01-01') !== 'four_two_one') return false;
  const age = Number(currentDue.slice(0, 4)) - Number(firstRegistration.slice(0, 4));
  return currentDue >= '2027-05' && [3, 5, 7, 9].includes(age);
}

// ---------------------------------------------------------------------------------------------
// Insurance
// ---------------------------------------------------------------------------------------------

/** The next renewal (Hauptfälligkeit) on or after today, from any past or future renewal date. */
export function nextRenewal(renewsOn: string, today: string): string {
  let r = renewsOn;
  while (r < today) r = addYears(r, 1);
  while (addYears(r, -1) >= today) r = addYears(r, -1);
  return r;
}

/**
 * The last day a cancellation should reach the insurer: one month before the insurance year
 * ends (the day before the renewal). Send it a few days earlier.
 */
export function insuranceCancelBy(renewal: string): string {
  return addMonths(addDays(renewal, -1), -1);
}

/** After a premium increase or a settled claim the policy can be cancelled within a month. */
export function specialCancelBy(eventOn: string): string {
  return addMonths(eventOn, 1);
}

// ---------------------------------------------------------------------------------------------
// Vignette
// ---------------------------------------------------------------------------------------------

/** Online annual and 2-month vignettes start 18 days after buying (sales points: at once). */
export const ONLINE_VIGNETTE_DELAY_DAYS = 18;

/** Buy the next one online by this day so it starts the day after `until`. */
export function vignetteBuyOnlineBy(until: string): string {
  return addDays(until, 1 - ONLINE_VIGNETTE_DELAY_DAYS);
}

/** An annual vignette for `year` runs 1 December of the year before to 31 January after. */
export function annualVignette(year: number): { from: string; until: string } {
  return { from: `${year - 1}-12-01`, until: `${year + 1}-01-31` };
}

// ---------------------------------------------------------------------------------------------
// Winter tyres (situational duty 1 November to 15 April)
// ---------------------------------------------------------------------------------------------

export function inWinterPeriod(today: string): boolean {
  const md = today.slice(5);
  return md >= '11-01' || md <= '04-15';
}

/** The next 1 November on or after today. */
export function nextWinterStart(today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-11-01`;
  return today <= thisYear ? thisYear : `${year + 1}-11-01`;
}

/** The next 16 April on or after today (summer tyres back on after the winter period). */
export function nextSummerFrom(today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-04-16`;
  return today <= thisYear ? thisYear : `${year + 1}-04-16`;
}

/** Legal minimum tread: 4 mm for winter tyres to count as winter tyres (radial), 1.6 mm otherwise. */
export function minTread(season: 'summer' | 'winter' | 'allseason'): number {
  return season === 'summer' ? 1.6 : 4;
}

export type TreadVerdict = 'ok' | 'low' | 'too_low';

/** "low" within 1 mm of the minimum: time to plan new tyres. */
export function treadVerdict(season: 'summer' | 'winter' | 'allseason', mm: number): TreadVerdict {
  const min = minTread(season);
  if (mm < min) return 'too_low';
  if (mm < min + 1) return 'low';
  return 'ok';
}

/** Age in whole years from a DOT date code: week + year, "2321" = week 23 of 2021. */
export function tyreAgeYears(dot: string | null | undefined, today: string): number | null {
  const m = /^(\d{2})(\d{2})$/.exec((dot ?? '').trim());
  if (!m) return null;
  const week = Number(m[1]);
  if (week < 1 || week > 53) return null;
  const made = addDays(`${2000 + Number(m[2])}-01-01`, (week - 1) * 7);
  if (made > today) return null;
  return Math.floor(daysBetween(made, today) / 365.25);
}

// ---------------------------------------------------------------------------------------------
// Licences and plates
// ---------------------------------------------------------------------------------------------

/**
 * When a driving licence must be renewed: cards issued from 19 January 2013 are valid 15 years;
 * older licences (paper, and earlier cards) must be exchanged by 19 January 2033.
 */
export function licenceDue(issuedOn: string | null | undefined): string {
  if (!isDate(issuedOn) || issuedOn < NEW_LICENCE_FROM) return OLD_LICENCE_EXCHANGE_BY;
  return addYears(issuedOn, 15);
}

/** A Wunschkennzeichen is reserved for 15 years and can be renewed from 6 months before. */
export function wunschRenewFrom(until: string): string {
  return addMonths(until, -6);
}

/** Plates handed in (hinterlegt) are kept for at most a year. */
export function depositEnds(depositedOn: string): string {
  return addYears(depositedOn, 1);
}

// ---------------------------------------------------------------------------------------------
// Service, warranty and quotes
// ---------------------------------------------------------------------------------------------

export type OdometerReading = { on: string; km: number };

/** Average km per day over the readings (null with too little to go on: under 30 days). */
export function kmPerDay(readings: readonly OdometerReading[]): number | null {
  const sorted = readings
    .filter((r) => isDate(r.on) && Number.isFinite(r.km) && r.km >= 0)
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : a.km - b.km));
  if (sorted.length < 2) return null;
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const days = daysBetween(first.on, last.on);
  if (days < 30 || last.km <= first.km) return null;
  return (last.km - first.km) / days;
}

/** The latest known odometer reading. */
export function latestReading(readings: readonly OdometerReading[]): OdometerReading | null {
  let best: OdometerReading | null = null;
  for (const r of readings) {
    if (!isDate(r.on) || !Number.isFinite(r.km)) continue;
    if (!best || r.on > best.on || (r.on === best.on && r.km > best.km)) best = r;
  }
  return best;
}

/** When the odometer should reach `targetKm`, at the usual driving (null when unknown). */
export function dateForKm(targetKm: number, readings: readonly OdometerReading[]): string | null {
  const rate = kmPerDay(readings);
  const last = latestReading(readings);
  if (!rate || !last) return null;
  if (last.km >= targetKm) return last.on;
  return addDays(last.on, Math.ceil((targetKm - last.km) / rate));
}

/** Gewährleistung from a dealer: 2 years (a used car's can be cut to 1 year by contract). */
export function statutoryWarrantyUntil(boughtOn: string): string {
  return addYears(boughtOn, 2);
}

export type QuoteCheck = { overrunPercent: number; level: 'within' | 'note' | 'over' };

/**
 * A non-binding quote (Kostenvoranschlag) may be exceeded a little, about 10 to 15 %; for more,
 * the workshop has to tell you first.
 */
export function checkQuote(quoteCents: number, invoiceCents: number): QuoteCheck | null {
  if (!(quoteCents > 0) || !(invoiceCents >= 0)) return null;
  const overrunPercent = Math.round(((invoiceCents - quoteCents) / quoteCents) * 1000) / 10;
  const level = overrunPercent > 15 ? 'over' : overrunPercent > 10 ? 'note' : 'within';
  return { overrunPercent, level };
}
