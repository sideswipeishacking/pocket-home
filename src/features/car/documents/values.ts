/**
 * Value parsers for Austrian car documents: number plates, VINs, euro amounts, dates, month/year
 * and kilometres. The document readers use them, and so do the fields where the user types a
 * value in. Each returns null rather than a guess.
 */
import { cleanText, fixNumericNoise } from '../../recognition/text';

/**
 * Austrian district codes (Bezirkskennzeichen), including codes no longer issued that are still
 * on the road (WU, FB, FF, HB, JU, KF, MZ, RA). Authority, diplomat and military codes are left out.
 */
const DISTRICTS = new Set([
  // Wien
  'W',
  // Burgenland
  'E',
  'EU',
  'GS',
  'JE',
  'MA',
  'ND',
  'OP',
  'OW',
  'RU',
  // Kärnten
  'K',
  'KL',
  'VI',
  'VL',
  'FE',
  'HE',
  'SP',
  'SV',
  'VK',
  'WO',
  // Niederösterreich
  'P',
  'PL',
  'AM',
  'BL',
  'BN',
  'GD',
  'GF',
  'HL',
  'HO',
  'KO',
  'KR',
  'KS',
  'LF',
  'MD',
  'ME',
  'MI',
  'NK',
  'SB',
  'TU',
  'WB',
  'WN',
  'WT',
  'WY',
  'ZT',
  'WU',
  // Oberösterreich
  'L',
  'LL',
  'BR',
  'EF',
  'FR',
  'GM',
  'GR',
  'KI',
  'PE',
  'RI',
  'RO',
  'SD',
  'SE',
  'SR',
  'UU',
  'VB',
  'WE',
  'WL',
  // Salzburg
  'S',
  'SL',
  'HA',
  'JO',
  'TA',
  'ZE',
  // Steiermark
  'G',
  'GU',
  'BM',
  'DL',
  'HF',
  'LB',
  'LE',
  'LI',
  'LN',
  'MT',
  'MU',
  'SO',
  'VO',
  'WZ',
  'GB',
  'BA',
  'FB',
  'FF',
  'HB',
  'JU',
  'KF',
  'MZ',
  'RA',
  // Tirol
  'I',
  'IL',
  'IM',
  'KB',
  'KU',
  'LA',
  'LZ',
  'RE',
  'SZ',
  // Vorarlberg
  'B',
  'BZ',
  'DO',
  'FK',
]);

/** Digits then letters ("12345A", "123AB") or a Wunschkennzeichen's letters then digits ("HAPPY1"). */
const PLATE_REST = /^(?:\d{1,5}[A-Z]{1,3}|[A-Z]{1,5}\d{1,3})$/;

function plateFrom(district: string, rest: string): string | null {
  if (!DISTRICTS.has(district) || rest.length > 6 || !PLATE_REST.test(rest)) return null;
  return `${district}-${rest}`;
}

export function isDistrictCode(code: string): boolean {
  return DISTRICTS.has(code.toUpperCase());
}

/**
 * An Austrian number plate as "W-12345A": district code, hyphen, the rest without spaces. Accepts
 * "W 12345 A", "W-12345 A", "gu·123ab" and, when the split is unambiguous, "W12345A".
 */
export function normalisePlate(text: string): string | null {
  const t = cleanText(text)
    .toUpperCase()
    .replace(/[.,;:]+$/, '');
  if (!t || t.length > 14) return null;
  const separated =
    /^([A-Z]{1,2})\s*[-·•.:*]\s*([A-Z0-9 ]+)$/.exec(t) ?? /^([A-Z]{1,2})\s+([A-Z0-9 ]+)$/.exec(t);
  if (separated) return plateFrom(separated[1]!, separated[2]!.replace(/\s/g, ''));
  const compact = t.replace(/[\s-]/g, '');
  if (!/^[A-Z0-9]+$/.test(compact)) return null;
  const options = [2, 1]
    .map((n) => plateFrom(compact.slice(0, n), compact.slice(n)))
    .filter((p): p is string => p != null);
  // "SLABC1" could be SL-ABC1 or S-LABC1: leave it to the user.
  return options.length === 1 ? options[0]! : null;
}

/** A plate at the start of a text ("W-12345A Kilometerstand …"): tries the first three tokens. */
export function plateAtStart(text: string): string | null {
  const tokens = cleanText(text).split(' ').slice(0, 3);
  for (let n = tokens.length; n >= 1; n--) {
    const plate = normalisePlate(tokens.slice(0, n).join(' '));
    if (plate) return plate;
  }
  return null;
}

/** 17 characters, A–Z and 0–9 without I, O and Q, with at least one letter and one digit. */
export function validVin(text: string): boolean {
  const t = text.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(t) && /[A-Z]/.test(t) && /\d/.test(t);
}

/**
 * A VIN as read by OCR: spaces dropped, and O/Q read as 0 and I as 1 (a VIN never contains
 * them). Needs a few real digits so that a 17-letter word isn't "fixed" into a VIN.
 */
export function normaliseVin(text: string): string | null {
  const t = text.replace(/[\s.-]/g, '').toUpperCase();
  if (t.length !== 17 || !/^[A-Z0-9]+$/.test(t)) return null;
  if ((t.match(/\d/g) ?? []).length < 3) return null;
  const fixed = t.replace(/[OQ]/g, '0').replace(/I/g, '1');
  return validVin(fixed) ? fixed : null;
}

/** The first VIN in a text, also when OCR split it into a few groups. */
export function vinAtStart(text: string): string | null {
  const tokens = cleanText(text).split(' ').slice(0, 4);
  for (let n = 1; n <= tokens.length; n++) {
    const vin = normaliseVin(tokens.slice(0, n).join(''));
    if (vin) return vin;
  }
  return null;
}

const CURRENCY = String.raw`(?:€|eur(?:o)?\b\.?)`;

function amountValue(text: string, currency: boolean): number | null {
  const t = text.trim();
  const euros = (s: string) => Number(s.replace(/[.\s',]/g, ''));
  let m = /^(\d{1,3}(?:[.\s']\d{3})+|\d+),-{1,2}$/.exec(t);
  if (m) return euros(m[1]!) * 100;
  m = /^(\d{1,3}(?:[.\s']\d{3})+|\d+),(\d{2})$/.exec(t);
  if (m) return euros(m[1]!) * 100 + Number(m[2]);
  m = /^(\d{1,3}(?:[,\s']\d{3})+|\d+)\.(\d{2})$/.exec(t);
  if (m) return euros(m[1]!) * 100 + Number(m[2]);
  // Whole euros only with a currency mark: "€ 1.234", "EUR 450".
  m = currency ? /^(\d{1,3}(?:[.\s']\d{3})+|\d{1,6})$/.exec(t) : null;
  if (m) return euros(m[1]!) * 100;
  return null;
}

/**
 * Euro amount in cents: "1.234,56", "€ 89,90", "EUR 1234.56", "1 234,56", "89,-". Whole numbers
 * without a decimal part need a currency mark ("€ 450"), so "1234" alone is not read as money.
 */
export function parseEuroCents(text: string): number | null {
  let t = cleanText(text);
  let currency = false;
  const strip = (re: RegExp) => {
    t = t.replace(re, () => {
      currency = true;
      return '';
    });
  };
  strip(new RegExp(String.raw`^${CURRENCY}\s*`, 'i'));
  strip(new RegExp(String.raw`\s*${CURRENCY}$`, 'i'));
  t = fixNumericNoise(t.trim());
  const cents = amountValue(t, currency);
  return cents != null && Number.isFinite(cents) ? cents : null;
}

const AMOUNT_AT_START = new RegExp(
  String.raw`^(${CURRENCY}\s*)?(\d{1,3}(?: \d{3})+(?:,(?:\d{2}|-{1,2}))?(?!\d)|\d[\dOo.,']*(?:,-{1,2})?)(\s*${CURRENCY})?`,
  'i',
);

/** The amount a text starts with ("EUR 1.234,56 inkl. USt" → 123456). */
export function amountAtStart(text: string): number | null {
  const t = cleanText(text);
  const m = AMOUNT_AT_START.exec(t);
  if (!m) return null;
  if (/^\s*%/.test(t.slice(m[0].length))) return null;
  let number = m[2]!;
  if (!/,-{1,2}$/.test(number)) number = number.replace(/[.,']+$/, '');
  return parseEuroCents(`${m[1] || m[3] ? '€ ' : ''}${number}`);
}

/** Words printed between a total's label and its amount ("inkl. 20 % USt", "jährlich", "EUR"). */
const MONEY_FILLER =
  /^(?:inkl\.?|incl\.?|inklusive|\d{1,2}(?:[.,]\d+)?\s?%|ust\.?|mwst\.?|vst\.?|versicherungssteuer|steuer|brutto|gesamt|j[aä]hrlich|halbj[aä]hrlich|viertelj[aä]hrlich|monatlich|pro|je|jahr|halbjahr|quartal|monat|[:=\-–])$/i;

/** A positive amount after a label, skipping filler words: "inkl. 20% USt EUR 1.234,56" → 123456. */
export function amountAfterWords(text: string): number | null {
  const tokens = cleanText(text).split(' ');
  let i = 0;
  while (i < Math.min(tokens.length, 6) && MONEY_FILLER.test(tokens[i]!.replace(/[,:]$/, ''))) i++;
  const cents = amountAtStart(tokens.slice(i).join(' '));
  return cents != null && cents > 0 ? cents : null;
}

const MONTHS: [RegExp, number][] = [
  [/^j[aä]n(?:ner|uar)?$/, 1],
  [/^feb(?:er|ruar)?$/, 2],
  [/^m(?:[aä]rz|[aä]r|rz)$/, 3],
  [/^apr(?:il)?$/, 4],
  [/^mai$/, 5],
  [/^jun[i]?$/, 6],
  [/^jul[i]?$/, 7],
  [/^aug(?:ust)?$/, 8],
  [/^sep(?:t|tember)?$/, 9],
  [/^okt(?:ober)?$/, 10],
  [/^nov(?:ember)?$/, 11],
  [/^dez(?:ember)?$/, 12],
];
const MONTH_WORD = String.raw`(j[aä]nner|januar|jan|feber|februar|feb|m[aä]rz|m[aä]r|mrz|april|apr|mai|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|dezember|dez)`;

function monthNumber(word: string): number | null {
  const w = word.toLowerCase();
  return MONTHS.find(([re]) => re.test(w))?.[1] ?? null;
}

function fullYear(text: string): number {
  const y = Number(text);
  if (text.length === 4) return y;
  return y <= 69 ? 2000 + y : 1900 + y;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (year < 1950 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > days) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type DateHit = { value: string; index: number; end: number };

const DATE_PATTERNS: Pattern[] = [
  {
    re: /(^|[^\d.])(\d{4})-(\d{2})-(\d{2})(?!\d)/g,
    read: (m) => isoDate(Number(m[2]), Number(m[3]), Number(m[4])),
  },
  {
    re: /(^|[^\d.,/-])(\d{1,2})(?:\.\s?|\/|-)(\d{1,2})(?:\.\s?|\/|-)(\d{4}|\d{2})(?![\d])/g,
    read: (m) => isoDate(fullYear(m[4]!), Number(m[3]), Number(m[2])),
  },
  {
    re: new RegExp(String.raw`(^|[^\d])(\d{1,2})\.?\s*${MONTH_WORD}\.?\s+(\d{4})(?!\d)`, 'gi'),
    read: (m) => {
      const month = monthNumber(m[3]!);
      return month ? isoDate(Number(m[4]), month, Number(m[2])) : null;
    },
  },
];

type Pattern = { re: RegExp; read: (m: RegExpExecArray) => string | null };

/** Run patterns over a text; a hit overlapping an earlier one (or one in `taken`) is dropped. */
function scan(text: string, patterns: Pattern[], taken: DateHit[] = []): DateHit[] {
  const out: DateHit[] = [];
  for (const { re, read } of patterns) {
    for (const m of text.matchAll(re)) {
      const value = read(m);
      const index = (m.index ?? 0) + m[1]!.length;
      const end = (m.index ?? 0) + m[0].length;
      const overlaps = [...taken, ...out].some((d) => index < d.end && d.index < end);
      if (value && !overlaps) out.push({ value, index, end });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Every date in a text, in order: "12.03.2019", "12.3.19", "2019-03-12", "12. März 2019". */
export function findDates(text: string): DateHit[] {
  return scan(text, DATE_PATTERNS);
}

/** A date written on its own: "12.03.2019", "12.3.19", "2019-03-12". Two-digit years 00–69 are 20xx. */
export function parseDate(text: string): string | null {
  const t = cleanText(text);
  const hit = findDates(t)[0];
  if (!hit || hit.index !== 0) return null;
  return /^[.,]?$/.test(t.slice(hit.end).trim()) ? hit.value : null;
}

/** The date a text starts with. */
export function dateAtStart(text: string): string | null {
  const t = cleanText(text);
  const hit = findDates(t)[0];
  return hit && hit.index === 0 ? hit.value : null;
}

const MONTH_YEAR_PATTERNS: Pattern[] = [
  {
    re: /(^|[^\d.,/-])(\d{1,2})(?:\s?\/\s?|[.-])(\d{4}|\d{2})(?!\d|[.,/-]\d)/g,
    read: (m) => monthYear(fullYear(m[3]!), Number(m[2])),
  },
  {
    re: /(^|[^\d.,/-])(\d{4})[-/](\d{1,2})(?!\d|[.,/-]\d)/g,
    read: (m) => monthYear(Number(m[2]), Number(m[3])),
  },
  {
    re: new RegExp(String.raw`(^|[^A-Za-zÄÖÜäöüß])${MONTH_WORD}\.?\s*'?(\d{4}|\d{2})(?!\d)`, 'gi'),
    read: (m) => {
      const month = monthNumber(m[2]!);
      return month ? monthYear(fullYear(m[3]!), month) : null;
    },
  },
];

function monthYear(year: number, month: number): string | null {
  if (year < 1950 || year > 2100 || month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Every month/year in a text that is not part of a full date: "03/2028", "3/28", "März 2028". */
export function findMonthYears(text: string): DateHit[] {
  return scan(text, MONTH_YEAR_PATTERNS, findDates(text));
}

/** A month and year written on their own: "03/2028", "3/28", "03.2028", "März 2028" → '2028-03'. */
export function parseMonthYear(text: string): string | null {
  const t = cleanText(text).replace(/\.$/, '');
  const hit = findMonthYears(t)[0];
  return hit && hit.index === 0 && hit.end === t.length ? hit.value : null;
}

/** The month a text starts with, from "05/2027", "Mai 2027" or a full date ("31.05.2027"). */
export function monthAtStart(text: string): string | null {
  const t = cleanText(text);
  const date = findDates(t)[0];
  if (date?.index === 0) return date.value.slice(0, 7);
  const month = findMonthYears(t)[0];
  return month?.index === 0 ? month.value : null;
}

/** The kilometres a text starts with: "87.654 km", "87654", "87 654 km". */
export function kmAtStart(text: string): number | null {
  const t = fixNumericNoise(cleanText(text));
  const m = /^(\d{1,3}(?:[.\s']\d{3})+|\d{1,7})(?![\d]|,\d)/.exec(t);
  if (!m) return null;
  const km = Number(m[1]!.replace(/[.\s']/g, ''));
  return km <= 2_000_000 ? km : null;
}
