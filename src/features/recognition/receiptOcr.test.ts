import { parseReceiptText } from '../receipts/parse';
import { ocr, table } from './fixtures/build';
import { receiptPhoto, receiptRows } from './fixtures/receipts';
import { receiptTextFromOcr } from './receiptOcr';

describe('receiptTextFromOcr', () => {
  it('rebuilds printed rows from a tilted photo with lines out of order', () => {
    const text = receiptTextFromOcr(receiptPhoto);
    const expected = receiptRows.map((cells) => cells.filter(Boolean).join(' '));
    expect(text.split('\n')).toEqual(expected);
  });

  it('feeds the receipt parser', () => {
    const parsed = parseReceiptText(receiptTextFromOcr(receiptPhoto));
    expect(parsed.lines.map((l) => [l.kind, l.name, l.quantity, l.totalCents])).toEqual([
      ['item', 'Teebutter 250g', 1, 279],
      ['item', 'Joghurt Natur', 2, 118],
      ['item', 'Bananen', 1.234, 246],
      ['item', 'Aktion Gouda', 1, 199],
      ['discount', 'Rabatt', 1, -50],
      ['item', 'Mineralwasser 6 x 1,5 l', 1, 354],
      ['deposit', 'Pfand', 6, 150],
    ]);
    expect(parsed.totalCents).toBe(1296);
    expect(parsed.balanced).toBe(true);
    expect(parsed.date).toBe('2027-05-02');
  });

  it('moves a price read before its name to the end and fixes digit look-alikes', () => {
    const photo = ocr([
      { text: '1,49', x: 0.7, y: 0.1, h: 0.02 },
      { text: 'B', x: 0.85, y: 0.1, h: 0.02 },
      { text: 'Vollmilch', x: 0.05, y: 0.101, h: 0.02 },
      { text: 'Semmel', x: 0.05, y: 0.14, h: 0.02 },
      { text: 'O,35', x: 0.7, y: 0.139, h: 0.02 },
    ]);
    expect(receiptTextFromOcr(photo)).toBe('Vollmilch 1,49 B\nSemmel 0,35');
  });

  it('keeps rows apart that are close but not overlapping', () => {
    const photo = ocr(
      table(
        [
          ['Brot', '2,49'],
          ['Butter', '2,19'],
        ],
        { x: [0.05, 0.7], y: 0.1, h: 0.02, gap: 0.15 },
      ),
    );
    expect(receiptTextFromOcr(photo)).toBe('Brot 2,49\nButter 2,19');
  });
});
