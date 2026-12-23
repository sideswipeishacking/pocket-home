/**
 * Reads a workshop invoice (Rechnung) or quote (Kostenvoranschlag): date, odometer, gross total,
 * workshop name, next service due and plate. The total is the gross amount (brutto / zu zahlen),
 * never the net line or the VAT line.
 */
import { cleanText, fold } from '../../recognition/text';
import type { OcrResult } from '../../recognition/types';
import { compact, docRows, found, labelled, placeDate, type DocRow, type Hit } from './layout';
import type { ServiceFields } from './types';
import {
  amountAfterWords,
  dateAtStart,
  findDates,
  findMonthYears,
  kmAtStart,
  plateAtStart,
} from './values';

const QUOTE = /kostenvoranschlag|kosten-voranschlag|\bangebot\b|\bkva\b/;
const INVOICE = /\brechnung\b|rechnungsnummer|rechnungs-?nr|rechnungsdatum/;

const DATE_LABEL =
  /rechnungsdatum|re-?datum|belegdatum|rechnung vom|angebotsdatum|datum des (?:angebots|kostenvoranschlags)/;
const NOT_INVOICE_DATE = /erstzul|nachst|fallig|zahlbar|geburt|gultig/;
const KM_LABEL = /kilometerstand|km-?\s?stand|kmstand|tachostand|laufleistung|\bkm\s*:|^km\b/;

const TOTALS: [RegExp, number, boolean][] = [
  // label, priority, may the amount be on the row below
  [/zu zahlen|zahlbetrag|endbetrag|zahlungsbetrag/, 3, true],
  [
    /gesamtbetrag|rechnungsbetrag|angebotssumme|summe brutto|bruttobetrag|bruttosumme|gesamt brutto|\bbrutto\b/,
    2,
    true,
  ],
  [/gesamtsumme|endsumme|\bsumme\b/, 1, true],
  [/\bgesamt\b|\btotal\b/, 1, false],
];
const NET = /netto|exkl|excl|zwischensumme|ohne (?:ust|mwst)/;
const VAT = /\b(?:ust|mwst|mehrwertsteuer|umsatzsteuer)\b/;
const GROSS = /brutto|inkl|incl|zu zahlen|gesamtbetrag|rechnungsbetrag|endbetrag|zahlbetrag/;
const SUBTOTAL = /summe (?:ersatzteile|teile|arbeit|lohn|material|fremd)/;

function totalSkip(folded: string): boolean {
  if (NET.test(folded) && !/brutto/.test(folded)) return true;
  if (VAT.test(folded) && !GROSS.test(folded)) return true;
  return SUBTOTAL.test(folded);
}

function total(rows: DocRow[]): Hit<number> | null {
  let best: (Hit<number> & { priority: number }) | null = null;
  for (const [label, priority, below] of TOTALS) {
    for (const hit of labelled(rows, label, amountAfterWords, { below })) {
      if (totalSkip(rows[hit.row]!.folded)) continue;
      // Highest priority wins; among equals the lowest on the page (totals come last).
      if (
        !best ||
        priority > best.priority ||
        (priority === best.priority && hit.row >= best.row)
      ) {
        best = { ...hit, priority };
      }
    }
  }
  return best;
}

const LEGAL_FORM = /\b(?:GmbH|Ges\.?\s?m\.?\s?b\.?\s?H\.?|KG|OG|e\.\s?U\.|AG)(?![A-Za-z])|&\s?Co\b/;
const TRADE =
  /autohaus|werkstatt|werkstatte|\bkfz\b|kfz-|garage|reifen|karosserie|autoservice|automobile|\bmotors?\b|service-?center|car service/;
const NOT_NAME =
  /rechnung|kostenvoranschlag|angebot|lieferschein|seite \d|datum|kunde|\bnr\b|nummer|\buid\b|atu\d|iban|\bbic\b|\bfn\b|firmenbuch|\btel\b|telefon|\bfax\b|mobil|e-?mail|www\.|@|\.at\b|\.com\b|\bbank\b|konto|z\.\s?h/;
const ADDRESS =
  /\b\d{4}\s+[a-z]|(?:^|\s)a-\d{4}\b|strasse|\bstr\.|gasse|\bweg\b|platz\b|allee|\bring\b|zeile\b/;
/** The customer's address block starts here: stop, so a customer's name is never taken. */
const CUSTOMER = /^(?:herrn?|frau|firma|an)\b/;

/** The business name from the letterhead: a line with a legal form or trade word, else the first plain line. */
function workshop(rows: DocRow[]): Hit<string> | null {
  const candidates: DocRow[] = [];
  for (const row of rows.slice(0, 8)) {
    const f = row.folded;
    if (CUSTOMER.test(f)) break;
    const letters = row.text.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length;
    if (letters < 3 || NOT_NAME.test(f) || ADDRESS.test(f) || findDates(row.text).length) continue;
    if (row.text.replace(/\D/g, '').length > letters) continue;
    candidates.push(row);
  }
  const named = candidates.find((r) => LEGAL_FORM.test(r.text) || TRADE.test(r.folded));
  // A plain first line is only a business name on a page that calls itself an invoice or quote.
  const isBill = rows.some((r) => INVOICE.test(r.folded) || QUOTE.test(r.folded));
  const row = named ?? (isBill ? candidates.find((r) => r.index < 3) : undefined);
  if (!row) return null;
  const name = cleanText(row.text).replace(/[\s,;:-]+$/, '');
  return name.length <= 60 ? { value: name, line: row.text, row: row.index } : null;
}

const NEXT_SERVICE =
  /nachste[sr]? (?:service|inspektion|wartung|olwechsel|kundendienst|wartungstermin|servicetermin)|service fallig|fallig(?:keit)? (?:des )?(?:nachsten )?services?/;

type Next = { date: string | null; km: number | null };

/** "Nächstes Service: 03/2028 oder bei 60.000 km". Relative distances ("in 15.000 km") are skipped. */
function nextService(text: string): Next | null {
  const date = findDates(text)[0]?.value ?? findMonthYears(text)[0]?.value ?? null;
  let km: number | null = null;
  for (const m of text.matchAll(/(\d{1,3}(?:[.\s']\d{3})+|\d{3,7})\s*km\b/gi)) {
    const before = fold(text.slice(Math.max(0, (m.index ?? 0) - 6), m.index));
    if (/\b(?:in|nach|alle|weitere)\s*$/.test(before)) continue;
    km = Number(m[1]!.replace(/[.\s']/g, ''));
    break;
  }
  return date || km ? { date, km } : null;
}

export function readService(ocr: OcrResult): ServiceFields {
  const rows = docRows(ocr);
  const firstOf = <T>(label: RegExp, parse: (t: string) => T | null, skip?: RegExp) =>
    labelled(rows, label, parse, { skip })[0] ?? null;

  const headed = rows.find((r) => INVOICE.test(r.folded) || QUOTE.test(r.folded));
  const headedDate = headed ? findDates(headed.text)[0] : undefined;
  const date =
    firstOf(DATE_LABEL, dateAtStart) ??
    firstOf(/\bdatum\b/, dateAtStart, NOT_INVOICE_DATE) ??
    placeDate(rows) ??
    (headed && headedDate
      ? { value: headedDate.value, line: headed.text, row: headed.index }
      : null);

  const next = labelled(rows, NEXT_SERVICE, nextService);
  const nextDate = next.find((h) => h.value.date);
  const nextKm = next.find((h) => h.value.km);

  const quoteRow = rows.find((r) => QUOTE.test(r.folded));
  const invoiceRow = rows.find((r) => INVOICE.test(r.folded));
  const isQuote = quoteRow
    ? { value: true, line: quoteRow.text }
    : invoiceRow
      ? { value: false, line: invoiceRow.text }
      : undefined;

  return compact<ServiceFields>({
    date: found(date),
    odometerKm: found(firstOf(KM_LABEL, kmAtStart, /nachst/)),
    totalCents: found(total(rows)),
    workshop: found(workshop(rows)),
    nextServiceDate: nextDate ? { value: nextDate.value.date!, line: nextDate.line } : undefined,
    nextServiceKm: nextKm ? { value: nextKm.value.km!, line: nextKm.line } : undefined,
    plate: found(firstOf(/kennzeichen|\bkz\b/, plateAtStart)),
    isQuote,
  });
}
