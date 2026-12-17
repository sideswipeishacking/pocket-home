/**
 * Pack sizes as printed ("500 g", "1,5 l", "6 x 0,33 l", "10 Stück") turned into a net quantity
 * in grams, millilitres or pieces. Anything that doesn't read cleanly gives null: never a guess.
 */
import type { NetUnit } from '@/db/schema';

export type PackSize = {
  /** Total net quantity of one pack (a 6 x 0,5 l pack is 3000 ml). */
  quantity: number;
  unit: NetUnit;
  /** Pieces in a multipack ("6 x ..."), when printed. */
  pieces?: number;
};

const UNIT_FACTORS: Record<string, { unit: NetUnit; factor: number }> = {
  mg: { unit: 'g', factor: 0.001 },
  g: { unit: 'g', factor: 1 },
  gr: { unit: 'g', factor: 1 },
  gramm: { unit: 'g', factor: 1 },
  kg: { unit: 'g', factor: 1000 },
  ml: { unit: 'ml', factor: 1 },
  cl: { unit: 'ml', factor: 10 },
  dl: { unit: 'ml', factor: 100 },
  l: { unit: 'ml', factor: 1000 },
  ltr: { unit: 'ml', factor: 1000 },
  liter: { unit: 'ml', factor: 1000 },
  litre: { unit: 'ml', factor: 1000 },
  stk: { unit: 'pcs', factor: 1 },
  stück: { unit: 'pcs', factor: 1 },
  stueck: { unit: 'pcs', factor: 1 },
  pcs: { unit: 'pcs', factor: 1 },
  pc: { unit: 'pcs', factor: 1 },
  pieces: { unit: 'pcs', factor: 1 },
  st: { unit: 'pcs', factor: 1 },
};

const num = (text: string) => Number(text.replace(',', '.'));

/** Round to something people write: 3 significant decimals at most. */
export const tidy = (n: number) => Math.round(n * 1000) / 1000;

export function parsePackSize(text: string | null | undefined): PackSize | null {
  if (!text) return null;
  const clean = text
    .toLowerCase()
    .replace(/℮|e(?=\s*\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Multipack: "6 x 0,5 l", "4x125g"
  const multi = /(\d+)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*([a-zäöüß]+)/.exec(clean);
  if (multi) {
    const unit = UNIT_FACTORS[multi[3]!];
    const pieces = Number(multi[1]);
    const each = num(multi[2]!);
    if (unit && pieces > 0 && each > 0) {
      return { quantity: tidy(pieces * each * unit.factor), unit: unit.unit, pieces };
    }
  }
  const single = /(\d+(?:[.,]\d+)?)\s*([a-zäöüß]+)/.exec(clean);
  if (!single) return null;
  const unit = UNIT_FACTORS[single[2]!];
  const value = num(single[1]!);
  if (!unit || !(value > 0)) return null;
  return { quantity: tidy(value * unit.factor), unit: unit.unit };
}

/** "500 g", "1.5 l", "330 ml", "10 pcs". Grams over 1000 show as kg, millilitres as l. */
export function formatQuantity(value: number, unit: NetUnit | 'pack'): string {
  const n = (v: number) => String(tidy(v)).replace(/\.0+$/, '');
  if (unit === 'g') return value >= 1000 ? `${n(value / 1000)} kg` : `${n(value)} g`;
  if (unit === 'ml') return value >= 1000 ? `${n(value / 1000)} l` : `${n(value)} ml`;
  if (unit === 'pcs') return `${n(value)} ${value === 1 ? 'piece' : 'pieces'}`;
  return `${n(value)} ${value === 1 ? 'pack' : 'packs'}`;
}
