/**
 * Reads a Kfz-Haftpflicht/Kasko policy (Polizze) or premium notice: insurer, policy number, start,
 * Hauptfälligkeit, premium and how often it is paid, whether Kasko is included, and the plate.
 */
import { cleanText, fold } from '../../recognition/text';
import type { OcrResult } from '../../recognition/types';
import { compact, docRows, found, labelled, placeDate, type DocRow, type Hit } from './layout';
import type { InsuranceFields } from './types';
import { amountAfterWords, dateAtStart, findDates, plateAtStart } from './values';

type Period = 'year' | 'half' | 'quarter' | 'month';

/** Known Austrian insurers, matched on accent-folded text, with their display names. */
const INSURERS: [RegExp, string][] = [
  [/wiener\s*stadtische/, 'Wiener Städtische'],
  [/\buniqa\b/, 'UNIQA'],
  [/\bgenerali\b/, 'Generali'],
  [/\ballianz\b/, 'Allianz'],
  [/donau\s+versicherung/, 'DONAU Versicherung'],
  [/\bgrawe\b|grazer\s+wechselseitige/, 'GRAWE'],
  [/\bzurich\b/, 'Zürich'],
  [/\bhdi\b/, 'HDI'],
  [/\bhelvetia\b/, 'Helvetia'],
  [/ergo\s+versicherung/, 'ERGO'],
  [/merkur\s+versicherung/, 'Merkur Versicherung'],
  [/\bgaranta\b/, 'Garanta'],
  [/\bmuki\b/, 'muki'],
  [/oberosterreichische\s+versicherung/, 'Oberösterreichische Versicherung'],
  [/niederosterreichische\s+versicherung/, 'Niederösterreichische Versicherung'],
  [/tiroler\s+versicherung/, 'Tiroler Versicherung'],
  [/vorarlberger\s+landes-?\s?versicherung/, 'Vorarlberger Landesversicherung'],
  [/karntner\s+landes-?\s?versicherung/, 'Kärntner Landesversicherung'],
  [/\bwustenrot\b/, 'Wüstenrot'],
];
/** Short names that are also ordinary words or places: only in capitals ("DONAU", "ERGO"). */
const INSURERS_UPPER: [RegExp, string][] = [
  [/\bDONAU\b/, 'DONAU Versicherung'],
  [/\bERGO\b/, 'ERGO'],
];

function insurer(rows: DocRow[]): Hit<string> | null {
  for (const row of rows) {
    let best: { index: number; name: string } | null = null;
    for (const [re, name] of INSURERS) {
      const m = re.exec(row.folded);
      if (m && (!best || m.index < best.index)) best = { index: m.index, name };
    }
    for (const [re, name] of INSURERS_UPPER) {
      const m = re.exec(row.text);
      if (m && !best) best = { index: m.index, name };
    }
    if (best) return { value: best.name, line: row.text, row: row.index };
  }
  return null;
}

const POLICY_LABEL =
  /polizzen-?\s?(?:nummer|nr)|polizze\s*(?:nr|nummer)\b|vertrags-?\s?(?:nummer|nr)|vertrag nr|versicherungsschein-?\s?(?:nummer|nr)/;

/** "AB-1234567", "12.345.678-9", "123 456 789": needs four digits and isn't a date. */
function policyNumber(text: string): string | null {
  const tokens = cleanText(text).split(' ');
  const first = tokens[0]?.replace(/[,;]$/, '');
  if (!first || !/^[A-Za-z0-9][A-Za-z0-9./-]{1,24}$/.test(first)) return null;
  let value = first;
  if (/^\d+$/.test(first)) {
    for (const t of tokens.slice(1)) {
      if (!/^\d{2,6}$/.test(t) || value.length > 20) break;
      value = `${value} ${t}`;
    }
  }
  if (value.length < 5 || (value.match(/\d/g) ?? []).length < 4 || findDates(value).length) {
    return null;
  }
  return value;
}

const START_LABEL = /versicherungsbeginn|vertragsbeginn|beginn der versicherung/;
const START_LABEL_LOOSE = /\bbeginn\b|gultig ab|versichert ab|versicherungsdauer|laufzeit/;

type DueDay = { iso: string | null; day: number; month: number };

function dueDay(text: string): DueDay | null {
  const full = dateAtStart(text);
  if (full) return { iso: full, day: Number(full.slice(8)), month: Number(full.slice(5, 7)) };
  const m = /^(\d{1,2})\.\s?(\d{1,2})\.?(?!\s?\d)/.exec(cleanText(text));
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { iso: null, day, month } : null;
}

function iso(year: number, month: number, day: number): string | null {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > days) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * "Hauptfälligkeit 01.03." has no year: take the first such day on or after the policy start,
 * else the first after the document's date; with neither, leave it out.
 */
function resolveDue(due: DueDay, start: string | null, docDate: string | null): string | null {
  if (due.iso) return due.iso;
  if (start) {
    const year = Number(start.slice(0, 4));
    const same = iso(year, due.month, due.day);
    return same && same >= start ? same : iso(year + 1, due.month, due.day);
  }
  if (docDate) {
    const year = Number(docDate.slice(0, 4));
    const same = iso(year, due.month, due.day);
    return same && same > docDate ? same : iso(year + 1, due.month, due.day);
  }
  return null;
}

const PREMIUMS: [RegExp, number][] = [
  [/gesamtpramie|zu zahlen|zahlbetrag|pramie gesamt|gesamtbetrag|zahlungsbetrag/, 3],
  [
    /(?:jahres|halbjahres|vierteljahres|quartals|monats)pramie|pramie (?:pro|je) (?:jahr|halbjahr|quartal|monat)|pramie (?:jahrlich|halbjahrlich|vierteljahrlich|monatlich)|(?:jahrliche|halbjahrliche|vierteljahrliche|monatliche) pramie/,
    2,
  ],
  [/\bpramie\b/, 1],
];

function premiumSkip(f: string): boolean {
  if (/netto|exkl/.test(f) && !/gesamt|inkl|brutto|zu zahlen/.test(f)) return true;
  return /steuer/.test(f) && !/inkl|gesamt|zu zahlen|pramie/.test(f);
}

/** How often the premium is paid, from a line of text. */
function periodFrom(text: string): Period | null {
  const f = fold(text);
  if (/viertel|quartal/.test(f)) return 'quarter';
  if (/halbj/.test(f)) return 'half';
  if (/monat/.test(f)) return 'month';
  if (/jahr|\bp\.?\s?a\b/.test(f)) return 'year';
  return null;
}

const PERIOD_WORD = /\b(?:halbj|viertelj|j)ahrlich\b|\bmonatlich\b/g;

type Premium = Hit<number> & { priority: number; period: Period | null };

function premium(rows: DocRow[]): { amount: Hit<number>; period: Hit<Period> | null } | null {
  const byRow = new Map<number, Premium>();
  for (const [label, priority] of PREMIUMS) {
    for (const hit of labelled(rows, label, amountAfterWords)) {
      const row = rows[hit.row]!;
      if (premiumSkip(row.folded)) continue;
      const known = byRow.get(hit.row);
      if (!known || priority > known.priority) {
        byRow.set(hit.row, { ...hit, priority, period: periodFrom(row.text) });
      }
    }
  }
  const candidates = [...byRow.values()];
  const schedule =
    labelled(rows, /zahlungsweise|zahlweise|zahlungsintervall|zahlungsrhythmus/, (t) =>
      periodFrom(t.split(' ').slice(0, 2).join(' ')),
    )[0] ?? null;

  // When the schedule is printed, prefer the amount labelled with the same period.
  const pool = schedule ? candidates.filter((c) => c.period === schedule.value) : [];
  const from = pool.length ? pool : candidates;
  const top = Math.max(...from.map((c) => c.priority));
  const best = from.filter((c) => c.priority === top);
  if (!best.length || new Set(best.map((c) => c.value)).size > 1) return null;
  const chosen = best[best.length - 1]!;

  let period: Hit<Period> | null = chosen.period
    ? { value: chosen.period, line: chosen.line, row: chosen.row }
    : schedule;
  if (!period) {
    const words = new Map<Period, DocRow>();
    for (const row of rows) {
      for (const m of row.folded.matchAll(PERIOD_WORD)) {
        const p = periodFrom(m[0]);
        if (p && !words.has(p)) words.set(p, row);
      }
    }
    const [only] = words.size === 1 ? [...words.entries()] : [];
    if (only) period = { value: only[0], line: only[1].text, row: only[1].index };
  }
  return { amount: chosen, period };
}

/** Right after the word: "Kasko: nein", "Vollkasko – nicht versichert", "Kasko: —". */
const KASKO_NO =
  /^\s*(?:\([^)]*\))?\s*(?:[:=\-–—]\s*)?(?:nicht\b|nein\b|keine?\b|entfallt)|^\s*[:=]?\s*[-–—]\s*$/;

/** Kasko listed as covered → true; only listed as not covered → false; not mentioned → nothing. */
function kasko(rows: DocRow[]): Hit<boolean> | null {
  let negative: Hit<boolean> | null = null;
  for (const row of rows) {
    for (const m of row.folded.matchAll(/kasko/g)) {
      const at = m.index ?? 0;
      const before = row.folded.slice(Math.max(0, at - 14), at);
      const after = row.folded.slice(at + 5, at + 35).replace(/^[a-z]*/, '');
      if (/\b(?:ohne|keine?)\s+(?:[a-z]+)?$/.test(before) || KASKO_NO.test(after)) {
        negative ??= { value: false, line: row.text, row: row.index };
      } else {
        return { value: true, line: row.text, row: row.index };
      }
    }
  }
  return negative;
}

export function readInsurance(ocr: OcrResult): InsuranceFields {
  const rows = docRows(ocr);
  const firstOf = <T>(label: RegExp, parse: (t: string) => T | null) =>
    labelled(rows, label, parse)[0] ?? null;

  const start = firstOf(START_LABEL, dateAtStart) ?? firstOf(START_LABEL_LOOSE, dateAtStart);
  const docDate =
    firstOf(/\bdatum\b|ausstellungsdatum|ausgestellt am/, dateAtStart) ?? placeDate(rows);
  const due = firstOf(/hauptfalligkeit/, dueDay);
  const dueIso = due ? resolveDue(due.value, start?.value ?? null, docDate?.value ?? null) : null;
  const paid = premium(rows);

  return compact<InsuranceFields>({
    insurer: found(insurer(rows)),
    policyNo: found(firstOf(POLICY_LABEL, policyNumber)),
    startDate: found(start),
    mainDueDate: due && dueIso ? { value: dueIso, line: due.line } : undefined,
    premiumCents: found(paid?.amount),
    premiumPeriod: found(paid?.period),
    hasKasko: found(kasko(rows)),
    plate: found(firstOf(/kennzeichen|\bkz\b/, plateAtStart)),
  });
}
