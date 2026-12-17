/**
 * Net quantity: "℮ 500 g", "500g", "1 l", "0,5 l", "1,5L", "75 cl", "6 x 1,5 l", "10 Stück".
 * Candidates are scored: the ℮ mark or a "Nettofüllmenge/Inhalt/Net weight" label counts most,
 * then the front of the pack and big print. Nutrition-table amounts ("pro 100 g", "Portion 30 g")
 * are ignored.
 */
import { placeLines, type PlacedLine } from './geometry';
import { fixNumericNoise, fold, parseDecimal } from './text';
import type { NetUnit, OcrResult } from './types';

export type QuantityRead = {
  amount: number;
  unit: NetUnit;
  packCount: number | null;
  /** As printed, tidied: "500 g", "6 x 1,5 l". */
  text: string;
  confidence: number;
};

const MULTI = /(\d{1,2})\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l|liter|litre)(?![a-zäöü])/gi;
const SINGLE =
  /(℮\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l|liter|litre)(?![a-zäöü])(\s*℮|\s+e(?![a-zäöü]))?/gi;
const PIECES =
  /(\d{1,4})\s*(stück|stuck|stk\.?|st\.|pcs|pieces|tabs|tabletten|beutel|kapseln|pads|rollen|tücher|tucher|blatt|sachets)(?![a-zäöü])/gi;

const LABEL = /netto|fullmenge|inhalt|nettogewicht|net weight|net wt|net content|poids net|\bnet\b/;
const NUTRITION_CONTEXT =
  /pro\s*100|je\s*100|per\s*100|100\s*(g|ml)\s*(enthalten|:)|portion|serving|nahrwert|brennwert|energie|kcal|kj|zubereitung|abtropf/;

type Candidate = QuantityRead & { score: number; height: number };

function toBase(amount: number, unit: string): { amount: number; unit: NetUnit } {
  switch (unit.toLowerCase()) {
    case 'kg':
      return { amount: amount * 1000, unit: 'g' };
    case 'g':
      return { amount, unit: 'g' };
    case 'l':
    case 'liter':
    case 'litre':
      return { amount: amount * 1000, unit: 'ml' };
    case 'cl':
      return { amount: amount * 10, unit: 'ml' };
    default:
      return { amount, unit: 'ml' };
  }
}

function printed(amountText: string, unit: string): string {
  const u = unit.toLowerCase();
  const shown = u === 'liter' || u === 'litre' ? 'l' : u;
  return `${amountText.replace('.', ',')} ${shown}`;
}

function candidatesIn(p: PlacedLine, side: 'front' | 'back', maxHeight: number): Candidate[] {
  const text = fixNumericNoise(p.text);
  const folded = fold(text);
  const out: Candidate[] = [];
  const relative = maxHeight > 0 ? p.height / maxHeight : 0;
  const base = (side === 'front' ? 2 : 0) + relative + (LABEL.test(folded) ? 3 : 0);
  const nutrition = NUTRITION_CONTEXT.test(folded);
  const taken: [number, number][] = [];

  MULTI.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MULTI.exec(text))) {
    const count = Number(m[1]);
    const each = parseDecimal(m[2]!);
    if (!each || count < 2) continue;
    const { amount, unit } = toBase(each, m[3]!);
    taken.push([m.index, m.index + m[0].length]);
    out.push({
      amount,
      unit,
      packCount: count,
      text: `${count} x ${printed(m[2]!, m[3]!)}`,
      confidence: 0,
      score: base + 1,
      height: p.height,
    });
  }

  SINGLE.lastIndex = 0;
  while ((m = SINGLE.exec(text))) {
    const at = m.index;
    if (taken.some(([s, e]) => at >= s && at < e)) continue;
    const value = parseDecimal(m[2]!);
    if (!value) continue;
    const { amount, unit } = toBase(value, m[3]!);
    const estimated = Boolean(m[1] || m[4]);
    if (nutrition && !estimated && !LABEL.test(folded)) continue;
    if (amount === 100 && !estimated && !LABEL.test(folded)) continue; // "100 g" headings
    if (amount <= 0 || amount > 50000) continue;
    out.push({
      amount,
      unit,
      packCount: null,
      text: printed(m[2]!, m[3]!),
      confidence: 0,
      score: base + (estimated ? 3 : 0),
      height: p.height,
    });
  }

  PIECES.lastIndex = 0;
  while ((m = PIECES.exec(text))) {
    const count = Number(m[1]);
    if (!count || nutrition) continue;
    out.push({
      amount: count,
      unit: 'pcs',
      packCount: null,
      text: `${count} ${m[2]!.replace(/\.$/, '')}`,
      confidence: 0,
      score: base,
      height: p.height,
    });
  }
  return out;
}

export function readNetQuantity(
  front: OcrResult | null,
  back: OcrResult | null,
): QuantityRead | null {
  const all: Candidate[] = [];
  for (const [ocr, side] of [
    [front, 'front'],
    [back, 'back'],
  ] as const) {
    if (!ocr) continue;
    const placed = placeLines(ocr);
    const maxHeight = Math.max(0, ...placed.map((p) => p.height));
    for (const p of placed) {
      for (const c of candidatesIn(p, side, maxHeight)) {
        c.confidence = Math.min(0.95, (0.45 + c.score * 0.08) * p.confidence);
        all.push(c);
      }
    }
  }
  if (!all.length) return null;
  all.sort((a, b) => b.score - a.score || b.height - a.height);
  const best = all[0]!;
  // A lone mention in back-of-pack small print (no ℮, no label) is too weak to use.
  if (best.score < 1) return null;
  return {
    amount: best.amount,
    unit: best.unit,
    packCount: best.packCount,
    text: best.text,
    confidence: Math.round(best.confidence * 100) / 100,
  };
}
