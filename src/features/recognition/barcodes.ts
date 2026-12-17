/**
 * Check digits for EAN/UPC reads. A wrong check digit means a misread, so readBarcodes drops it
 * rather than looking up the wrong product.
 */
import type { BarcodeType } from './types';

/** GS1 mod-10 check over all digits but the last (EAN-8, EAN-13, UPC-A, ITF-14). */
export function gs1CheckDigitValid(code: string): boolean {
  if (!/^\d{8,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Weights 3,1,3,1… from the right of the payload.
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i]! * w;
  return (10 - (sum % 10)) % 10 === check;
}

/** Expand an 8-digit UPC-E (number system, 6 digits, check) to its 12-digit UPC-A. */
export function upcEToUpcA(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0]!;
  const d = code.slice(1, 7);
  const check = code[7]!;
  const last = d[5]!;
  let body: string;
  if (last === '0' || last === '1' || last === '2')
    body = `${d[0]}${d[1]}${last}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === '3') body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === '4') body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else body = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${last}`;
  return `${ns}${body}${check}`;
}

/** True/false for symbologies with a check digit we verify, null for the others. */
export function checksumValid(type: BarcodeType, data: string): boolean | null {
  switch (type) {
    case 'ean13':
      return /^\d{13}$/.test(data) && gs1CheckDigitValid(data);
    case 'ean8':
      return /^\d{8}$/.test(data) && gs1CheckDigitValid(data);
    case 'upc_a':
      return /^\d{12}$/.test(data) && gs1CheckDigitValid(data);
    case 'upc_e': {
      const a = upcEToUpcA(data);
      return a ? gs1CheckDigitValid(a) : null;
    }
    case 'itf':
      return data.length === 14 && /^\d+$/.test(data) ? gs1CheckDigitValid(data) : null;
    default:
      return null;
  }
}
