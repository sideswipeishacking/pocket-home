/**
 * Reads a §57a Gutachten (the "Pickerl" report): inspection date, odometer, the month punched on
 * the new sticker, plate, VIN and whether the car passed.
 */
import type { OcrResult } from '../../recognition/types';
import {
  compact,
  docRows,
  found,
  labelled,
  looseVin,
  placeDate,
  type DocRow,
  type Hit,
} from './layout';
import type { InspectionFields } from './types';
import { dateAtStart, kmAtStart, monthAtStart, plateAtStart, vinAtStart } from './values';

const DATE_LABEL =
  /begutachtungsdatum|datum der (?:wiederkehrenden )?(?:begutachtung|prufung|untersuchung)|prufdatum|(?:begutachtet|gepruft|untersucht) am/;
const NOT_INSPECTION_DATE = /erstzul|nachst|geburt|gultig|plakette|lochung/;
const KM_LABEL = /kilometerstand|km-?\s?stand|kmstand|tachostand|km abgelesen/;
const NEXT_LABEL =
  /nachste (?:wiederkehrende )?(?:begutachtung|uberprufung|prufung)|lochung|gelocht|spatestens|begutachtungsplakette|plakette/;
const PLATE_LABEL = /kennzeichen|\bkz\b/;
const VIN_LABEL = /identifizierungsnummer|fahrgestell|\bfin\b|\bvin\b/;

/** "Schwere Mängel: keine", "keine schweren Mängel", "Gefahr im Verzug: nein" are not failures. */
const DENIED_AFTER =
  /^\s*(?:\([^)]*\))?\s*[:=-]?\s*(?:keine?|nein|0|-|–|—|entfallt|nicht festgestellt)\b/;
const SEVERE = /schweren? mangel|gefahr im verzug/g;
const FAIL =
  /entspricht nicht|nicht entsprochen|nicht bestanden|\bnegativ\b|keine plakette|plakette (?:wurde |wird )?nicht/;
const PASS =
  /keine (?:schweren )?mangel|ohne mangel|mangelfrei|mangel\s*:?\s*keine|\bentspricht\b|\bbestanden\b|\bpositiv\b|plakette (?:wurde |wird )?(?:ausgefolgt|zugeteilt|ausgegeben)|leichte mangel/;

/** True/false from the verdict lines; nothing when the report doesn't say. */
function verdict(rows: DocRow[]): Hit<boolean> | null {
  let pass: Hit<boolean> | null = null;
  for (const row of rows) {
    const f = row.folded;
    // "LM = leichte Mängel, SM = schwere Mängel, GV = Gefahr im Verzug" is a legend, not a result.
    const categories = [/leichte/, /schwere/, /gefahr im verzug/].filter((re) => re.test(f));
    if (categories.length >= 2) continue;
    if (FAIL.test(f)) return { value: false, line: row.text, row: row.index };
    for (const m of f.matchAll(SEVERE)) {
      const before = f.slice(Math.max(0, (m.index ?? 0) - 8), m.index);
      const after = f.slice((m.index ?? 0) + m[0].length);
      const denied = /(?:keine?|ohne)\s*$/.test(before) || DENIED_AFTER.test(after);
      // A bare heading ("Schwere Mängel") with nothing after it says nothing either way.
      if (!denied && after.replace(/[\s:()a-z]{0,6}$/, '').trim()) {
        return { value: false, line: row.text, row: row.index };
      }
      if (denied) pass ??= { value: true, line: row.text, row: row.index };
    }
    if (!pass && PASS.test(f)) pass = { value: true, line: row.text, row: row.index };
  }
  return pass;
}

export function readInspection(ocr: OcrResult): InspectionFields {
  const rows = docRows(ocr);
  const firstOf = <T>(label: RegExp, parse: (t: string) => T | null, skip?: RegExp) =>
    labelled(rows, label, parse, { skip })[0] ?? null;

  const inspectedOn =
    firstOf(DATE_LABEL, dateAtStart) ??
    firstOf(/\bdatum\b/, dateAtStart, NOT_INSPECTION_DATE) ??
    placeDate(rows);

  return compact<InspectionFields>({
    inspectedOn: found(inspectedOn),
    odometerKm: found(firstOf(KM_LABEL, kmAtStart, /nachst/)),
    nextDueMonth: found(firstOf(NEXT_LABEL, monthAtStart)),
    plate: found(firstOf(PLATE_LABEL, plateAtStart)),
    vin: found(firstOf(VIN_LABEL, vinAtStart) ?? looseVin(rows)),
    passed: found(verdict(rows)),
  });
}
