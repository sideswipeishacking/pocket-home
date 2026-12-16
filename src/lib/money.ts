import { formatCents } from '@/features/receipts/parse';

export { formatCents };

/** "1,89" / "1.89" / "€ 2" → cents; null for empty or invalid input. */
export function parseMoney(text: string): number | null {
  const clean = text.replace(/[€\s]/g, '').replace(',', '.');
  if (!clean) return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export function centsInput(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',');
}
