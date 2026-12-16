import { bestMatch, similarity } from './match';
import { parseReceiptText, toCents } from './parse';

const receipt = `
HOFER KG Filiale 123
Datum 14.03.27  Uhrzeit 17:42
BIO VOLLMILCH 3,5%          1,49 A
SEMMEL                      1,98 A
2 x 0,99
APFEL ROT kg                2,39 A
0,800 kg x 2,99 EUR/kg
RABATT -25%                -0,37
PFAND                       0,25 B
Mineralwasser 1,5l          0,59 B
Leergut                    -0,75
SUMME EUR                   5,58
Bar                        10,00
Rückgeld                    4,42
MwSt 10%                    0,42
`;

describe('parseReceiptText', () => {
  const parsed = parseReceiptText(receipt);

  it('reads comma decimals', () => {
    expect(toCents('1,49')).toBe(149);
    expect(toCents('-0,37')).toBe(-37);
  });

  it('finds items, quantities and the printed total', () => {
    const items = parsed.lines.filter((l) => l.kind === 'item');
    expect(items.map((l) => [l.name, l.quantity, l.unitPriceCents, l.totalCents])).toEqual([
      ['BIO VOLLMILCH 3,5%', 1, 149, 149],
      ['SEMMEL', 2, 99, 198],
      ['APFEL ROT kg', 0.8, 299, 239],
      ['Mineralwasser 1,5l', 1, 59, 59],
    ]);
    expect(parsed.totalCents).toBe(558);
    expect(parsed.date).toBe('2027-03-14');
  });

  it('keeps deposit and discount apart from items', () => {
    expect(parsed.depositCents).toBe(25 - 75);
    expect(parsed.discountCents).toBe(37);
    expect(parsed.computedCents).toBe(149 + 198 + 239 + 59 - 50 - 37);
  });

  it('ignores payment, change and tax lines', () => {
    const names = parsed.lines.map((l) => l.name.toLowerCase());
    expect(names.some((n) => /bar|rückgeld|mwst/.test(n))).toBe(false);
  });
});

describe('matching', () => {
  const products = [
    { id: 'milk', name: 'Vollmilch', brand: 'Ja! Natürlich' },
    { id: 'rolls', name: 'Semmeln', brand: null },
    { id: 'water', name: 'Mineralwasser', brand: 'Vöslauer' },
    { id: 'rice', name: 'Basmati Reis', brand: null },
  ];

  it('scores abbreviations and spelling variants', () => {
    expect(similarity('BIO VOLLM. 3,5%', 'Vollmilch')).toBeGreaterThan(0.6);
    expect(similarity('SEMMEL', 'Semmeln')).toBeGreaterThan(0.8);
    expect(similarity('SEMMEL', 'Basmati Reis')).toBeLessThan(0.3);
  });

  it('picks the best product, or none when nothing is close', () => {
    expect(bestMatch('BIO VOLLMILCH 3,5%', products)).toEqual({ productId: 'milk', confidence: 1 });
    expect(bestMatch('Mineralwasser 1,5l', products)?.productId).toBe('water');
    expect(bestMatch('ZAHNPASTA', products)).toBeNull();
  });

  it('trusts an earlier confirmed match of the same text', () => {
    const learned = new Map([['apfel rot', 'rice']]);
    expect(bestMatch('APFEL ROT kg', products, learned)).toEqual({
      productId: 'rice',
      confidence: 0.98,
    });
  });
});
