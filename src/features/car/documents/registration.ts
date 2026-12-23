/**
 * Reads the Austrian Zulassungsbescheinigung Teil I (Zulassungsschein) by its EU field codes:
 * A plate, B first registration, D.1 make, D.3 model, E VIN, J category, P.1 cc, P.2 kW, P.3 fuel,
 * R colour. The keeper's name and address (C.1.x) are never read: those codes only mark where
 * other values end.
 *
 * OCR often reads "D.1" as "D1", "D. 1" or "0.1" and "P.2" as "P2"; a code's value follows it on
 * the same line, sits in a box to its right, or is on the next row in its column.
 */
import {
  cleanText,
  fixNumericNoise,
  fold,
  foldKeepLength,
  titleCaseShouting,
} from '../../recognition/text';
import type { OcrResult } from '../../recognition/types';
import {
  compact,
  docRows,
  found,
  labelled,
  looseVin,
  stripLead,
  type DocRow,
  type Hit,
} from './layout';
import type { Fuel, RegistrationFields } from './types';
import { dateAtStart, findDates, plateAtStart, vinAtStart } from './values';

/** Multi-part codes of Teil I. Anything else that looks like one ("V 1.6") stays text. */
const COMPOUND_CODES = new Set([
  'C.1.1',
  'C.1.2',
  'C.1.3',
  'C.4',
  'D.1',
  'D.2',
  'D.3',
  'F.1',
  'F.2',
  'O.1',
  'O.2',
  'P.1',
  'P.2',
  'P.3',
  'P.4',
  'P.5',
  'S.1',
  'S.2',
  'U.1',
  'U.2',
  'U.3',
  'V.7',
  'V.9',
]);
/** One-letter codes; only read at the start of a box, followed by a space, colon or dot. */
const SINGLE_CODES = new Set(['A', 'B', 'E', 'G', 'H', 'I', 'J', 'K', 'L', 'Q', 'R', 'T']);

const COMPOUND =
  /(^|[\s(])(?:([CDFOPSUV])\s?\.?\s?([1-9lI])(?:\s?\.\s?([1-9lI]))?|0\.\s?([1-3]))\)?(?=[\s:.)]|$)/g;

const LABELS: Record<string, RegExp> = {
  A: /^(?:amtliches\s+)?kennzeichen\b/,
  B: /^(?:datum\s+der\s+)?erstzulassung\b|^erstzul\b\.?/,
  'D.1': /^marke\b/,
  'D.3': /^handelsbezeichnung(?:en)?\b/,
  E: /^(?:fahrzeug-?\s?identifizierungsnummer|fahrgestellnummer|fin|vin)\b/,
  J: /^(?:fahrzeugklasse|klasse)\b/,
  'P.1': /^hubraum\b(?:\s*(?:in\s*)?(?:cm3|cm³|ccm))?/,
  'P.2': /^(?:nenn)?leistung\b(?:\s*(?:in\s*)?kw)?/,
  'P.3': /^(?:kraftstoff(?:art)?|antriebsart|energiequelle)\b/,
  R: /^farbe\b/,
};

const digit = (d: string) => (/[lI]/.test(d) ? '1' : d);

function stripLabel(code: string, text: string): string {
  let t = stripLead(text);
  const re = LABELS[code];
  const m = re?.exec(foldKeepLength(t));
  if (m) t = stripLead(t.slice(m[0].length));
  return t;
}

const TEXT = /^[A-Za-zÄÖÜäöüß0-9][A-Za-zÄÖÜäöüß0-9 .\-/&+]*$/;

function tidy(text: string): string {
  return cleanText(text)
    .replace(/^[\s:.\-]+/, '')
    .replace(/[\s:,;-]+$/, '');
}

/** A make or model as written: a few words, no dates or long numbers. */
function nameValue(text: string, maxWords: number): string | null {
  const t = tidy(text).replace(/\.$/, '');
  if (!t || t.length > 30 || t.split(' ').length > maxWords || !TEXT.test(t)) return null;
  if (!/[A-Za-zÄÖÜäöü]{2}/.test(t) || /\d{4,}/.test(t) || findDates(t).length) return null;
  return titleCaseShouting(t).replace(/-([a-zäöü])/g, (_, c: string) => `-${c.toUpperCase()}`);
}

const make = (text: string) => nameValue(text, 3);
const model = (text: string) => nameValue(text, 4);

const CATEGORY_RANGE: Record<string, number> = { M: 3, N: 3, O: 4, L: 7, T: 5 };

/** "M1", "N1", "L3e", "M1G"; OCR's "Ml" is M1. */
function category(text: string): string | null {
  const m = /^([MNOLT])\s?([1-7lI])(e|E)?(G)?(?![A-Za-z0-9])/.exec(tidy(text));
  if (!m) return null;
  const n = Number(digit(m[2]!));
  if (n < 1 || n > CATEGORY_RANGE[m[1]!]!) return null;
  return `${m[1]}${n}${m[1] === 'L' ? 'e' : ''}${m[4] ?? ''}`;
}

/** Hubraum: "1598", "1.598 cm³". */
function engineCc(text: string): number | null {
  const m = /^(\d{1,2}[.']\d{3}|\d{2,5})(?![\d,]|\.\d)/.exec(fixNumericNoise(tidy(text)));
  if (!m) return null;
  const cc = Number(m[1]!.replace(/[.']/g, ''));
  return cc >= 30 && cc <= 9999 ? cc : null;
}

/** Nennleistung in kW: "81", "81,0", "4,5", "110/5800" (kW/rpm). */
function powerKw(text: string): number | null {
  const m = /^(\d{1,4})(?:[,.](\d))?(?!\d)/.exec(fixNumericNoise(tidy(text)));
  if (!m) return null;
  const kw = Number(`${m[1]}.${m[2] ?? '0'}`);
  return kw >= 1 && kw <= 1200 ? kw : null;
}

/** P.3 Kraftstoff/Antriebsart. Unknown words give nothing rather than 'other'. */
export function fuelFrom(text: string): Fuel | null {
  const f = fold(text);
  const electric = /elektr|electric|batterie/.test(f);
  const petrol = /benzin|\bsuper\b|otto|petrol/.test(f);
  const diesel = /diesel/.test(f);
  if (/wasserstoff|hydrogen|brennstoffzelle/.test(f)) return 'hydrogen';
  if (/plug-?\s?in|extern\s*aufladbar|\bphev\b|\bovc\b/.test(f)) return 'plugin_hybrid';
  if (/hybrid|\bhev\b/.test(f) || (electric && (petrol || diesel))) return 'hybrid';
  if (electric) return 'electric';
  if (/flussiggas|autogas|\blpg\b/.test(f)) return 'lpg';
  if (/erdgas|\bcng\b|methan/.test(f)) return 'cng';
  if (diesel) return 'diesel';
  if (petrol) return 'petrol';
  if (/ethanol|\be85\b|pflanzenol/.test(f)) return 'other';
  return null;
}

/** R Farbe: one or two words, lower-cased ("SCHWARZ" → "schwarz"). */
function colour(text: string): string | null {
  const t = tidy(text).replace(/\.$/, '');
  if (!/^[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß /-]{2,24}$/.test(t) || t.split(' ').length > 2) return null;
  return t.toLowerCase();
}

/** A one-letter code is only a code when what follows it fits (so "E 200 CDI" stays text). */
const SINGLE_CHECK: Record<string, (value: string) => boolean> = {
  A: (v) => plateAtStart(v) != null,
  B: (v) => dateAtStart(v) != null,
  E: (v) => vinAtStart(v) != null,
  J: (v) => category(v) != null,
  R: (v) => colour(v) != null,
};

type Piece = {
  code: string | null;
  text: string;
  left: number;
  consumed: boolean;
  value?: string;
  line?: string;
};

function singleCode(head: string): { code: string; rest: string } | null {
  const m = /^\(?([A-Z])\)?(?:[\s:.]+|$)/.exec(head);
  if (!m || !SINGLE_CODES.has(m[1]!)) return null;
  const code = m[1]!;
  const rest = stripLabel(code, head.slice(m[0].length));
  const check = SINGLE_CHECK[code];
  if (rest && check && !check(rest)) return null;
  return { code, rest };
}

/** Split each row into code pieces ("D.1 VW") and loose text pieces, left to right. */
function rowPieces(row: DocRow): Piece[] {
  const out: Piece[] = [];
  for (const item of row.items) {
    // "P.2/P.4 81/5000" (kW / rpm) is one field: read it as P.2.
    const text = item.text.replace(/\bP\s?\.?\s?2\s?\/\s?P\s?\.?\s?4\b/g, 'P.2');
    const at = (i: number) => item.left + ((item.right - item.left) * i) / Math.max(1, text.length);
    const cuts: { index: number; end: number; code: string }[] = [];
    for (const m of text.matchAll(COMPOUND)) {
      const code = m[5] ? `D.${m[5]}` : `${m[2]}.${digit(m[3]!)}${m[4] ? `.${digit(m[4])}` : ''}`;
      if (!COMPOUND_CODES.has(code)) continue;
      const index = (m.index ?? 0) + m[1]!.length;
      cuts.push({ index, end: (m.index ?? 0) + m[0].length, code });
    }
    const head = text.slice(0, cuts[0]?.index ?? text.length).trim();
    if (head) {
      const single = singleCode(head);
      out.push(
        single
          ? { code: single.code, text: single.rest, left: item.left, consumed: false }
          : { code: null, text: head, left: item.left, consumed: false },
      );
    }
    cuts.forEach((cut, i) => {
      const raw = text.slice(cut.end, cuts[i + 1]?.index ?? text.length);
      out.push({
        code: cut.code,
        text: stripLabel(cut.code, raw),
        left: at(cut.index),
        consumed: false,
      });
    });
  }
  return out;
}

/** Codes found on the document, for telling a Zulassungsschein from other papers. */
export function fieldCodes(rows: DocRow[]): Set<string> {
  const codes = new Set<string>();
  for (const row of rows) {
    for (const piece of rowPieces(row))
      if (piece.code && piece.code.includes('.')) codes.add(piece.code);
  }
  return codes;
}

/** Give each code its value: its own text, the box to its right, or the row below in its column. */
function codeValues(rows: DocRow[]): Map<string, Hit<string>[]> {
  const grid = rows.map(rowPieces);
  // Same row first, for every row, so a value to the right of its code is never taken by the
  // code on the row above.
  grid.forEach((pieces, r) => {
    pieces.forEach((piece, i) => {
      if (!piece.code) return;
      piece.line = rows[r]!.text;
      if (piece.text) {
        piece.value = piece.text;
        return;
      }
      const right = pieces[i + 1];
      if (right && !right.code && !right.consumed) {
        right.consumed = true;
        piece.value = stripLabel(piece.code, right.text);
      }
    });
  });
  // Then the row below: the first piece in the code's column, if it isn't itself a code.
  grid.forEach((pieces, r) => {
    const row = rows[r]!;
    const under = rows[r + 1];
    if (!under || under.centerY - row.centerY > 3 * Math.max(row.height, under.height)) return;
    pieces.forEach((piece, i) => {
      if (!piece.code || piece.value) return;
      const tolerance = 2 * row.height;
      const limit = pieces[i + 1]?.left ?? Infinity;
      const below = grid[r + 1]!.find((p) => p.left >= piece.left - tolerance && p.left < limit);
      if (below && !below.code && !below.consumed) {
        below.consumed = true;
        piece.value = stripLabel(piece.code, below.text);
        piece.line = `${row.text} ${under.text}`;
      }
    });
  });
  const byCode = new Map<string, Hit<string>[]>();
  grid.forEach((pieces, r) => {
    for (const p of pieces) {
      if (!p.code || !p.value) continue;
      const list = byCode.get(p.code) ?? [];
      list.push({ value: p.value, line: p.line ?? rows[r]!.text, row: r });
      byCode.set(p.code, list);
    }
  });
  return byCode;
}

function first<T>(
  hits: Hit<string>[] | undefined,
  parse: (text: string) => T | null,
): Hit<T> | null {
  for (const hit of hits ?? []) {
    const value = parse(hit.value);
    if (value != null) return { value, line: hit.line, row: hit.row };
  }
  return null;
}

export function readRegistration(ocr: OcrResult): RegistrationFields {
  const rows = docRows(ocr);
  const codes = codeValues(rows);
  const byCode = <T>(code: string, parse: (text: string) => T | null) =>
    first(codes.get(code), parse);
  const byLabel = <T>(label: RegExp, parse: (text: string) => T | null) =>
    labelled(rows, label, parse)[0] ?? null;

  return compact<RegistrationFields>({
    plate: found(byCode('A', plateAtStart) ?? byLabel(/kennzeichen/, plateAtStart)),
    firstRegistration: found(byCode('B', dateAtStart) ?? byLabel(/erstzulassung/, dateAtStart)),
    make: found(byCode('D.1', make) ?? byLabel(/\bmarke\b/, make)),
    model: found(byCode('D.3', model) ?? byLabel(/handelsbezeichnung/, model)),
    vin: found(
      byCode('E', vinAtStart) ??
        byLabel(/identifizierungsnummer|fahrgestellnummer|\bfin\b/, vinAtStart) ??
        looseVin(rows),
    ),
    category: found(byCode('J', category) ?? byLabel(/fahrzeugklasse/, category)),
    engineCc: found(byCode('P.1', engineCc) ?? byLabel(/hubraum/, engineCc)),
    powerKw: found(byCode('P.2', powerKw) ?? byLabel(/nennleistung/, powerKw)),
    fuel: found(byCode('P.3', fuelFrom) ?? byLabel(/kraftstoff|antriebsart/, fuelFrom)),
    colour: found(byCode('R', colour) ?? byLabel(/\bfarbe\b/, colour)),
  });
}
