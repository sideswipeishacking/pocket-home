/**
 * Printed rows of a document photo and "label → value" lookups. A value is taken from the same
 * row (after the label, or in a box to its right at about the same height) or, when the label
 * stands alone, from the row below in the label's column.
 */
import { groupRows, type PlacedLine, type Row } from '../../recognition/geometry';
import { cleanText, fold, foldKeepLength } from '../../recognition/text';
import type { OcrResult } from '../../recognition/types';
import type { Found } from './types';
import { dateAtStart, normaliseVin } from './values';

export type DocRow = Row & { index: number; folded: string };

export type Hit<T> = Found<T> & { row: number };

export function docRows(ocr: OcrResult): DocRow[] {
  return groupRows(ocr, 0.5).map((row, index) => ({ ...row, index, folded: fold(row.text) }));
}

/**
 * Separators, brackets and filler words between a label and its value. Case-sensitive on purpose:
 * "am 12.03." is filler, "AM-123AB" is an Amstetten plate.
 */
const LEAD =
  /^(?:[\s:.\-=|*#>]+|\([^)]{0,40}\)|(?:[aA]m|[iI]m|[vV]om|[aA]b|per|bei|bis|von|ca|[nN]r|NR|[nN]o|zum|[lL]t|gem)\b\.?)+/;

export function stripLead(text: string): string {
  return cleanText(text).replace(LEAD, '');
}

/** Text of the row below that sits in the label's column (up to the next box on the label's row). */
function below(rows: DocRow[], r: number, item: PlacedLine, next: PlacedLine | undefined) {
  const row = rows[r];
  const under = rows[r + 1];
  if (!row || !under) return null;
  if (under.centerY - row.centerY > 3 * Math.max(row.height, under.height)) return null;
  const from = item.left - 1.5 * item.height;
  const to = next ? next.left : Infinity;
  const texts = under.items.filter((i) => i.left >= from && i.left < to).map((i) => i.text);
  return texts.length ? texts.join(' ') : null;
}

/**
 * Every value `parse` accepts after a match of `label`. `label` runs on accent-folded, lower-case
 * text of each box ("Nächste" → "nachste"); `parse` gets the original text after the label.
 */
export function labelled<T>(
  rows: DocRow[],
  label: RegExp,
  parse: (text: string) => T | null,
  /** skip: rows (folded text) to ignore; below: false when the label is often a column header. */
  options: { skip?: RegExp; below?: boolean } = {},
): Hit<T>[] {
  const flags = label.flags.includes('g') ? label.flags : `${label.flags}g`;
  const re = new RegExp(label.source, flags);
  const out: Hit<T>[] = [];
  rows.forEach((row, r) => {
    if (options.skip?.test(row.folded)) return;
    row.items.forEach((item, k) => {
      for (const m of foldKeepLength(item.text).matchAll(re)) {
        if (!m[0]) continue;
        const end = (m.index ?? 0) + m[0].length;
        const rest = stripLead(
          [item.text.slice(end), ...row.items.slice(k + 1).map((i) => i.text)].join(' '),
        );
        let value = rest ? parse(rest) : null;
        let line = row.text;
        if (value == null && options.below !== false && !/\d/.test(rest)) {
          const text = below(rows, r, item, row.items[k + 1]);
          if (text) {
            value = parse(stripLead(text));
            line = `${row.text} ${text}`;
          }
        }
        if (value != null) out.push({ value, line, row: r });
      }
    });
  });
  return out;
}

/** "Wien, 12.03.2026" / "Graz, am 1.2.26": the place-and-date line of a letter. */
export function placeDate(rows: DocRow[]): Hit<string> | null {
  for (const row of rows) {
    const m = /^[A-ZÄÖÜ][A-Za-zÄÖÜäöüß. -]{1,30},\s*(?:am\s+|den\s+)?(.+)$/.exec(row.text);
    const value = m ? dateAtStart(m[1]!) : null;
    if (value) return { value, line: row.text, row: row.index };
  }
  return null;
}

/** A 17-character VIN anywhere on the page, when exactly one is there. */
export function looseVin(rows: DocRow[]): Hit<string> | null {
  const seen = new Map<string, Hit<string>>();
  for (const row of rows) {
    for (const token of row.text.split(' ')) {
      const vin = token.length === 17 ? normaliseVin(token) : null;
      if (vin && !seen.has(vin)) seen.set(vin, { value: vin, line: row.text, row: row.index });
    }
  }
  return seen.size === 1 ? [...seen.values()][0]! : null;
}

export function found<T>(hit: Hit<T> | undefined | null): Found<T> | undefined {
  return hit ? { value: hit.value, line: hit.line } : undefined;
}

/** Copy the fields that were found, leaving out the rest (no `undefined` keys). */
export function compact<T extends object>(fields: { [K in keyof T]: T[K] | undefined }): T {
  const out: Partial<T> = {};
  for (const key of Object.keys(fields) as (keyof T)[]) {
    if (fields[key] !== undefined) out[key] = fields[key] as T[keyof T];
  }
  return out as T;
}
