/**
 * Reads an EU nutrition table ("Nährwerte pro 100 g") from OCR rows: Brennwert/Energie in kJ
 * and kcal, Fett, davon gesättigte Fettsäuren, Kohlenhydrate, davon Zucker, Ballaststoffe,
 * Eiweiß, Salz, and the English equivalents. Works on grid tables (values to the right on the
 * same row, per-100 and per-portion columns) and on run-on paragraphs. Values that aren't read
 * stay out; nothing is estimated.
 */
import { charCenterX, groupRows, type PlacedLine, type Row } from './geometry';
import { fixNumericNoise, fold, parseDecimal } from './text';
import type { NutrientKey, NutrientModifier, Nutrition, OcrResult, ServingSize } from './types';

export type NutritionRead = {
  values: Nutrition;
  modifiers: Partial<Record<NutrientKey, NutrientModifier>>;
  confidence: Partial<Record<NutrientKey, number>>;
  basis: 'g' | 'ml' | null;
  servingSize: ServingSize | null;
  servingConfidence: number;
  /** True when a nutrition heading or at least two nutrient rows were found. */
  found: boolean;
  warnings: string[];
};

type Unit = 'kj' | 'kcal' | 'g' | 'mg' | 'ml' | '%' | null;

type Token =
  | {
      kind: 'number';
      value: number;
      unit: Unit;
      modifier: NutrientModifier | null;
      raw: string;
      x: number;
      conf: number;
    }
  | { kind: 'word'; text: string; x: number; conf: number };

type Segment = {
  label: string;
  numbers: Extract<Token, { kind: 'number' }>[];
  /** Label words with their positions, to place column headings. */
  words: { text: string; x: number }[];
  conf: number;
};

type SegmentKey = NutrientKey | 'energy' | 'other' | null;

const TOKEN =
  /([<>≤≥])?\s*(\d+(?:[.,]\d+)*)\s*(kcal|kj|mg|g|ml|%)?(?![A-Za-zÄÖÜäöüß])|(spuren|traces|sp\.)|([A-Za-zÄÖÜäöüßÉéÈèàçÇ]+)/gi;

const UNIT_WORDS = new Set(['g', 'kj', 'kcal', 'mg', 'ml']);

const HEADING =
  /nahrwert|nutrition|durchschnittlich|average|valeurs? nutritionnelle|valori nutrizionali|voedingswaarde/;
const STOP =
  /^(zutaten|ingredients?|ingredienti|ingrediens|zusammensetzung|mindestens haltbar|zu verbrauchen|hergestellt|kuhl|lagerung|aufbewahr|allergen|kann spuren|may contain|best before)/;
const PORTION =
  /portion|serving|stuck|stk|riegel|glas|scheibe|becher|flasche|dose|keks|tasse|packung|teller|beutel|kugel/;

/** Classify a label (folded text). Order matters: saturated before fat, sugars before carbs. */
function keyFor(label: string): SegmentKey {
  const l = fold(label).replace(/[^a-z0-9 ]/g, ' ');
  if (!l.trim()) return null;
  if (/brennwert|energie|energy|energia|valeur energetique/.test(l)) return 'energy';
  if (/^\s*(kj|kcal)(\s+(kj|kcal))?\s*$/.test(l)) return 'energy';
  if (/(^|\s)ungesatt|unsaturat|mehrfach|einfach|polyunsat|monounsat|trans/.test(l)) return 'other';
  if (/(^|\s)gesatt|(^|\s)saturate|(^|\s)saturated|satures|saturi|\bsat fat/.test(l))
    return 'saturated_fat';
  if (/(^|\s)(fett|fat|fats|lipides?|grassi|matieres grasses|vet)(\s|$)/.test(l)) return 'fat';
  if (/zucker|sugars?|sucres|zuccheri|suikers/.test(l)) return 'sugars';
  if (/kohlen ?hydrat|carbohydrate|glucides|carboidrati|koolhydraten/.test(l)) return 'carbs';
  if (/ballaststoff|fibre|fiber|fibres|fibra|vezels/.test(l)) return 'fiber';
  if (/eiwei(s|ss|b|bs)|protein|proteine|proteines|eiwit/.test(l)) return 'protein';
  if (/(^|\s)(salz|salt|sel|sale|zout)(\s|$)/.test(l)) return 'salt';
  return 'other';
}

function tokenise(item: PlacedLine): Token[] {
  const text = fixNumericNoise(item.text);
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(text))) {
    const x = charCenterX(item, m.index, m.index + m[0].length);
    if (m[2] != null) {
      let value = parseDecimal(m[2]);
      if (value == null) continue;
      const unit = (m[3]?.toLowerCase() ?? null) as Unit;
      // "1.046 kJ" is a thousands separator, not 1.046 kJ.
      if ((unit === 'kj' || unit === 'kcal') && /^\d{1,2}[.,]\d{3}$/.test(m[2]) && value < 100) {
        value = parseDecimal(m[2].replace(/[.,]/, ''))!;
      }
      const modifier: NutrientModifier | null =
        m[1] === '<' || m[1] === '≤' ? '<' : m[1] === '>' || m[1] === '≥' ? '>' : null;
      tokens.push({
        kind: 'number',
        value,
        unit,
        modifier,
        raw: m[0].trim(),
        x,
        conf: item.confidence,
      });
    } else if (m[4] != null) {
      tokens.push({
        kind: 'number',
        value: 0,
        unit: null,
        modifier: 'traces',
        raw: m[4],
        x,
        conf: item.confidence,
      });
    } else if (m[5] != null) {
      tokens.push({ kind: 'word', text: m[5], x, conf: item.confidence });
    }
  }
  return tokens;
}

/** Split a row into label → numbers segments ("Fett 3,5 g davon gesättigte 1,1 g" → two). */
function segments(row: Row): Segment[] {
  const out: Segment[] = [];
  let label: string[] = [];
  let numbers: Segment['numbers'] = [];
  let words: Segment['words'] = [];
  let conf = 1;
  const flush = () => {
    if (label.length || numbers.length) out.push({ label: label.join(' '), numbers, words, conf });
    label = [];
    numbers = [];
    words = [];
    conf = 1;
  };
  for (const item of row.items) {
    for (const token of tokenise(item)) {
      conf = Math.min(conf, token.conf);
      if (token.kind === 'number') {
        numbers.push(token);
        continue;
      }
      const word = token.text.toLowerCase();
      if (UNIT_WORDS.has(word)) {
        const last = numbers[numbers.length - 1];
        if (last && last.unit == null) last.unit = word as Unit;
        else if (!numbers.length) {
          label.push(token.text);
          words.push({ text: token.text, x: token.x });
        }
        continue;
      }
      if (numbers.length) flush();
      label.push(token.text);
      words.push({ text: token.text, x: token.x });
    }
  }
  flush();
  return out;
}

function nearest<T extends { x: number }>(items: T[], x: number): T | undefined {
  let best: T | undefined;
  let bestDistance = Infinity;
  for (const item of items) {
    const d = Math.abs(item.x - x);
    if (d < bestDistance) {
      best = item;
      bestDistance = d;
    }
  }
  return best;
}

type Columns = { per100: number | null; portion: number | null };

/** Pick the per-100 value when there are per-100 and per-portion columns. */
function pick<T extends { x: number }>(candidates: T[], columns: Columns): T | undefined {
  if (!candidates.length) return undefined;
  if (columns.per100 != null) {
    const best = nearest(candidates, columns.per100)!;
    if (
      columns.portion != null &&
      Math.abs(best.x - columns.portion) < Math.abs(best.x - columns.per100)
    ) {
      return undefined; // only a per-portion value on this row
    }
    return best;
  }
  if (columns.portion != null && candidates.length === 1) {
    // One value and a portion column we can see but no per-100 column: can't tell which it is.
    return undefined;
  }
  return candidates[0];
}

const SERVING =
  /(?:portion|serving|riegel|glas|scheibe|becher|stuck|stk|keks|tasse|teller|kugel)[^\d]{0,20}?(\d+(?:[.,]\d+)?)\s*(g|ml)\b|(\d+(?:[.,]\d+)?)\s*(g|ml)\s*(?:=|entspricht)?\s*(?:1|eine[rm]?)\s*(?:portion|serving)/;

/** "pro Portion (30 g)", "1 Portion = 30 g", "per serving (125 ml)", "Portionsgröße: 30 g". */
export function servingFromText(text: string): ServingSize | null {
  const t = fold(fixNumericNoise(text));
  const m = SERVING.exec(t);
  if (!m) return null;
  const amount = parseDecimal(m[1] ?? m[3]!);
  const unit = (m[2] ?? m[4]) as 'g' | 'ml';
  if (amount == null || amount <= 0 || amount > 2000 || amount === 100) return null;
  return { amount, unit };
}

const LIMITS: Record<NutrientKey, number> = {
  energy_kcal: 900,
  energy_kj: 3800,
  fat: 100,
  saturated_fat: 100,
  carbs: 100,
  sugars: 100,
  fiber: 100,
  protein: 100,
  salt: 100,
};

export const NUTRIENT_NAMES: Record<NutrientKey, string> = {
  energy_kcal: 'energy (kcal)',
  energy_kj: 'energy (kJ)',
  fat: 'fat',
  saturated_fat: 'saturated fat',
  carbs: 'carbohydrates',
  sugars: 'sugars',
  fiber: 'fibre',
  protein: 'protein',
  salt: 'salt',
};

/**
 * Plausibility checks. Out-of-range values are dropped (they are misreads); values that disagree
 * with each other are kept with lower confidence and a warning, because we can't tell which one
 * is wrong.
 */
export function checkNutrition(read: Pick<NutritionRead, 'values' | 'confidence' | 'warnings'>) {
  const v = read.values;
  for (const key of Object.keys(v) as NutrientKey[]) {
    const value = v[key]!;
    if (!Number.isFinite(value) || value < 0 || value > LIMITS[key]) {
      delete v[key];
      delete read.confidence[key];
      read.warnings.push(`The ${NUTRIENT_NAMES[key]} value looked wrong and was left out.`);
    }
  }
  const lower = (keys: NutrientKey[], to: number) => {
    for (const k of keys)
      if (read.confidence[k] != null) read.confidence[k] = Math.min(read.confidence[k]!, to);
  };
  if (v.saturated_fat != null && v.fat != null && v.saturated_fat > v.fat + 0.05) {
    lower(['fat', 'saturated_fat'], 0.4);
    read.warnings.push('Saturated fat is higher than fat: check both values.');
  }
  if (v.sugars != null && v.carbs != null && v.sugars > v.carbs + 0.05) {
    lower(['carbs', 'sugars'], 0.4);
    read.warnings.push('Sugars are higher than carbohydrates: check both values.');
  }
  const mass = (v.fat ?? 0) + (v.carbs ?? 0) + (v.protein ?? 0) + (v.fiber ?? 0) + (v.salt ?? 0);
  if (mass > 105) {
    lower(['fat', 'carbs', 'protein', 'fiber', 'salt'], 0.4);
    read.warnings.push('Fat, carbohydrates, protein, fibre and salt add up to more than 100 g.');
  }
  if (v.energy_kj != null && v.energy_kcal != null) {
    const expected = v.energy_kcal * 4.184;
    if (Math.abs(v.energy_kj - expected) > Math.max(12, expected * 0.06)) {
      lower(['energy_kj', 'energy_kcal'], 0.4);
      read.warnings.push('kJ and kcal don’t match: check the energy values.');
    }
  }
  if (v.energy_kcal != null && v.fat != null && v.carbs != null && v.protein != null) {
    const fromMacros = 9 * v.fat + 4 * v.carbs + 4 * v.protein + 2 * (v.fiber ?? 0);
    if (Math.abs(fromMacros - v.energy_kcal) > Math.max(25, v.energy_kcal * 0.2)) {
      lower(['energy_kcal', 'energy_kj'], 0.5);
      read.warnings.push(
        'Energy doesn’t add up from fat, carbohydrates and protein: check the numbers.',
      );
    }
  }
}

/** Read the nutrition table from the photo(s); the back is tried first. */
export function readNutrition(...photos: (OcrResult | null)[]): NutritionRead {
  const result: NutritionRead = {
    values: {},
    modifiers: {},
    confidence: {},
    basis: null,
    servingSize: null,
    servingConfidence: 0,
    found: false,
    warnings: [],
  };
  for (const photo of photos) {
    if (!photo) continue;
    readFrom(photo, result);
    if (Object.keys(result.values).length >= 4) break;
  }
  checkNutrition(result);
  return result;
}

function readFrom(ocr: OcrResult, result: NutritionRead) {
  const rows = groupRows(ocr);
  const headingIndex = rows.findIndex((r) => HEADING.test(fold(r.text)));
  const columns: Columns = { per100: null, portion: null };
  let pendingLabel = '';
  let lastKey: SegmentKey = null;
  let nutrientRows = 0;
  let started = headingIndex >= 0;
  const start = headingIndex >= 0 ? headingIndex : 0;

  for (let i = start; i < rows.length; i++) {
    const row = rows[i]!;
    const rowFolded = fold(row.text);
    if (started && i > start && STOP.test(rowFolded.trim())) break;

    for (const segment of segments(row)) {
      // A label wrapped onto the next row ("davon gesättigte" / "Fettsäuren 0,9 g") is joined,
      // unless the new row names a nutrient of its own.
      const ownKey = keyFor(segment.label);
      const label =
        pendingLabel && (ownKey === null || ownKey === 'other')
          ? `${pendingLabel} ${segment.label}`.trim()
          : segment.label;
      const labelFolded = fold(label);

      // Column headings: "pro 100 g", "100 ml", "pro Portion (30 g)", "%RI".
      const hundred = segment.numbers.find(
        (n) => n.value === 100 && (n.unit === 'g' || n.unit === 'ml'),
      );
      const looksLikeHeading =
        HEADING.test(labelFolded) ||
        /(^|\s)(pro|je|per|for|pour|in)\s*$/.test(labelFolded) ||
        (!label && nutrientRows === 0);
      if (hundred && looksLikeHeading && keyFor(segment.label) !== 'sugars') {
        // The column sits under the whole heading ("pro 100 g"), not just under "100 g".
        const lead = [...segment.words]
          .reverse()
          .find((w) => w.x < hundred.x && /^(pro|je|per|for|pour|in)$/i.test(w.text));
        columns.per100 = lead ? (lead.x + hundred.x) / 2 : hundred.x;
        result.basis = hundred.unit === 'ml' ? 'ml' : 'g';
        started = true;
        pendingLabel = '';
        // "pro 100 g pro Portion (30 g)": the portion amount sits in the same segment.
        const rest = segment.numbers.filter((n) => n !== hundred && n.unit !== '%');
        if (rest.length && PORTION.test(labelFolded)) {
          columns.portion = rest[0]!.x;
        }
        continue;
      }
      if (PORTION.test(labelFolded) && keyFor(label) === 'other') {
        const amount = segment.numbers.find((n) => n.unit === 'g' || n.unit === 'ml');
        if (amount) {
          const word = [...segment.words].reverse().find((w) => PORTION.test(fold(w.text)));
          columns.portion = word ? (word.x + amount.x) / 2 : amount.x;
          if (!result.servingSize) {
            result.servingSize = { amount: amount.value, unit: amount.unit as 'g' | 'ml' };
            result.servingConfidence = segment.conf * 0.9;
          }
        } else if (started) {
          columns.portion = segment.numbers[0]?.x ?? columns.portion;
        }
        pendingLabel = '';
        continue;
      }
      if (HEADING.test(labelFolded)) {
        started = true;
        pendingLabel = '';
        continue;
      }

      let key = keyFor(label);
      if (key === null && segment.numbers.length) key = lastKey; // values wrapped to the next row
      if (!segment.numbers.length) {
        // A label without values: either wrapped ("davon gesättigte" / "Fettsäuren 0,9 g") or
        // its values follow on the next row.
        pendingLabel = label;
        if (key && key !== 'other') lastKey = key;
        continue;
      }
      pendingLabel = '';
      lastKey = key;
      if (!key || key === 'other') continue;
      if (!started && headingIndex < 0) started = true;
      nutrientRows++;

      const values = segment.numbers.filter((n) => n.unit !== '%');
      if (key === 'energy') {
        readEnergy(values, labelFolded, columns, segment.conf, result);
        continue;
      }
      const grams = values.filter((n) => n.unit === 'g' || n.unit === 'mg' || n.unit === null);
      const chosen = pick(grams, columns);
      if (!chosen || result.values[key] != null) continue;
      result.values[key] = chosen.unit === 'mg' ? chosen.value / 1000 : chosen.value;
      if (chosen.modifier) result.modifiers[key] = chosen.modifier;
      const certainty = (columns.per100 != null ? 0.95 : 0.85) * (chosen.unit ? 1 : 0.9);
      result.confidence[key] = round2(segment.conf * certainty);
    }
  }
  if (headingIndex >= 0 || nutrientRows >= 2) result.found = true;
  if (!result.servingSize) {
    const allText = rows.map((r) => r.text).join(' ');
    const serving = servingFromText(allText);
    if (serving) {
      result.servingSize = serving;
      result.servingConfidence = 0.6;
    }
  }
}

function readEnergy(
  values: Segment['numbers'],
  label: string,
  columns: Columns,
  conf: number,
  result: NutritionRead,
) {
  let kj = values.filter((n) => n.unit === 'kj');
  let kcal = values.filter((n) => n.unit === 'kcal');
  const bare = values.filter((n) => n.unit === null && n.modifier !== 'traces');
  if (bare.length && !kj.length && !kcal.length) {
    // "Brennwert kJ/kcal 1046/250": the units are in the label, in that order.
    const kjAt = label.indexOf('kj');
    const kcalAt = label.indexOf('kcal');
    if (kjAt >= 0 && kcalAt >= 0) {
      const pairs: [typeof bare, typeof bare] = [[], []];
      bare.forEach((n, i) => pairs[i % 2]!.push(n));
      [kj, kcal] = kjAt < kcalAt ? pairs : [pairs[1], pairs[0]];
    } else if (kcalAt >= 0) {
      kcal = bare;
    } else if (kjAt >= 0) {
      kj = bare;
    } else if (
      bare.length >= 2 &&
      Math.abs(bare[0]!.value - bare[1]!.value * 4.184) < bare[0]!.value * 0.06
    ) {
      // Two bare numbers where the first is 4.184 times the second: kJ then kcal.
      kj = [bare[0]!];
      kcal = [bare[1]!];
    }
  }
  const certainty = columns.per100 != null ? 0.95 : 0.85;
  let chosenKj = pick(kj, columns);
  let chosenKcal = pick(kcal, columns);
  if (kj.length > 1 && kj.length === kcal.length) {
    // "480 kJ / 115 kcal   1600 kJ / 382 kcal": choose the column by the kJ/kcal pair, whose
    // kcal half may stick out past the column heading.
    const pairs = kj.map((k, i) => ({ kj: k, kcal: kcal[i]!, x: (k.x + kcal[i]!.x) / 2 }));
    const pair = pick(pairs, columns);
    chosenKj = pair?.kj;
    chosenKcal = pair?.kcal;
  }
  if (chosenKj && result.values.energy_kj == null) {
    result.values.energy_kj = Math.round(chosenKj.value);
    result.confidence.energy_kj = round2(conf * certainty);
  }
  if (chosenKcal && result.values.energy_kcal == null) {
    result.values.energy_kcal = Math.round(chosenKcal.value);
    result.confidence.energy_kcal = round2(conf * certainty);
  }
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
