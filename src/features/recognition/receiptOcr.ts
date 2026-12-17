/**
 * Rebuild the printed rows of a receipt photo from OCR boxes, so parseReceiptText (which works on
 * text) sees "BIO VOLLMILCH 3,5%   1,49 A" as one row even when the engine returned the name and
 * the right-aligned price as separate lines, or in a different order.
 */
import { groupRows } from './geometry';
import { fixNumericNoise } from './text';
import type { OcrResult } from './types';

/** A price, optionally negative, with an optional tax-class letter or asterisk. */
const PRICE_ITEM =
  /^-?\s?\d{1,5}\s?[.,]\s?\d{2}\s*-?\s*(?:€|eur)?\s*(?:[A-Z]{1,2}\*?|\*[A-Z]?|\d)?$/i;
const TAX_LETTER = /^(?:[A-D]|\*|[A-D]\*)$/;

export function receiptTextFromOcr(ocr: OcrResult): string {
  // Receipt rows are close together: a lower overlap threshold copes with curled paper.
  const rows = groupRows(ocr, 0.4);
  return rows
    .map((row) => {
      const texts = row.items.map((i) => fixNumericNoise(i.text));
      const prices: string[] = [];
      const rest: string[] = [];
      texts.forEach((t, index) => {
        if (PRICE_ITEM.test(t)) prices.push(t);
        else if (TAX_LETTER.test(t) && index > 0 && PRICE_ITEM.test(texts[index - 1] ?? '')) {
          // A tax letter the engine split off its price stays with that price.
          prices[prices.length - 1] = `${prices[prices.length - 1]} ${t}`;
        } else rest.push(t);
      });
      return [...rest, ...prices].join(' ').replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
}
