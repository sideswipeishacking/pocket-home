import { bestMatch, similarity } from './match';
import { normaliseReceiptRow, parseReceiptText, toCents, type ParsedLine } from './parse';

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

// Invented receipts in the layouts Austrian supermarkets print (no real receipt copied).
const rows = (lines: ParsedLine[]) =>
  lines.map((l) => [l.kind, l.name, l.quantity, l.unitPriceCents, l.totalCents]);

describe('parseReceiptText: Austrian layouts', () => {
  it('reads a layout with price-first quantities, weighed items and a trailing-minus discount', () => {
    const parsed = parseReceiptText(`
SPAR
Musterstraße 1, 1010 Wien
                         EUR
Teebutter 250g           2,79 A
Joghurt Natur 0,59 x 2   1,18 A
Bananen
1,234 kg x 1,99 EUR/kg   2,46 A
Aktion Gouda             1,99 A
Rabatt                   0,50-
Mineralwasser 6 x 1,5 l  3,54 B
Pfand 6 x 0,25           1,50 B
Zwischensumme           12,96
SUMME EUR               12,96
Bankomat                12,96
A 10% 7,20 0,72 7,92
Datum: 02.05.2027 18:11
`);
    expect(rows(parsed.lines)).toEqual([
      ['item', 'Teebutter 250g', 1, 279, 279],
      ['item', 'Joghurt Natur', 2, 59, 118],
      ['item', 'Bananen', 1.234, 199, 246],
      ['item', 'Aktion Gouda', 1, 199, 199],
      ['discount', 'Rabatt', 1, null, -50],
      ['item', 'Mineralwasser 6 x 1,5 l', 1, 354, 354],
      ['deposit', 'Pfand', 6, null, 150],
    ]);
    expect(parsed.totalCents).toBe(1296);
    expect(parsed.balanced).toBe(true);
    expect(parsed.date).toBe('2027-05-02');
    expect(parsed.lines.every((l) => !l.needsReview)).toBe(true);
    expect(parsed.skipped).not.toContain('Bananen');
    expect(parsed.skipped).not.toContain('EUR');
  });

  it('reads quantity rows printed before the item and a bare discount', () => {
    const parsed = parseReceiptText(`
BILLA
2 x 1,29
Vollkornbrot            2,58 A
Paprika rot             1,49 A
-0,30
3 Stk x 0,45
Kiwi                    1,35 A
Leergut                -0,75
ZU ZAHLEN          EUR  4,37
Gegeben Bar        EUR 10,00
`);
    expect(rows(parsed.lines)).toEqual([
      ['item', 'Vollkornbrot', 2, 129, 258],
      ['item', 'Paprika rot', 1, 149, 149],
      ['discount', 'Rabatt', 1, null, -30],
      ['item', 'Kiwi', 3, 45, 135],
      ['deposit', 'Leergut', 1, null, -75],
    ]);
    const bare = parsed.lines[2]!;
    expect(bare.needsReview).toBe(true);
    expect(bare.reviewReason).toMatch(/without a description/);
    expect(parsed.totalCents).toBe(437);
    expect(parsed.balanced).toBe(true);
  });

  it('reads quantity and total on the item row, and a weighed item over three rows', () => {
    const parsed = parseReceiptText(`
LIDL
Gurke                    0,79 A
Milch 3,5% 2 x 1,15      2,30 A
Tomaten
0,512 kg x 3,49 EUR/kg
1,79 A
Pfand                    0,25 B
Summe                    5,13
`);
    expect(rows(parsed.lines)).toEqual([
      ['item', 'Gurke', 1, 79, 79],
      ['item', 'Milch 3,5%', 2, 115, 230],
      ['item', 'Tomaten', 0.512, 349, 179],
      ['deposit', 'Pfand', 1, null, 25],
    ]);
    expect(parsed.totalCents).toBe(513);
    expect(parsed.balanced).toBe(true);
    expect(parsed.skipped).toEqual(['LIDL']);
  });

  it('fixes OCR slips in prices and reads a total printed on the next row', () => {
    const parsed = parseReceiptText(`
SEMMEL                 l,98 A
2 x O,99
Topfen 20%             1, 29 A
2 x Kornspitz          1,10 A
SUMME
4,37
`);
    expect(rows(parsed.lines)).toEqual([
      ['item', 'SEMMEL', 2, 99, 198],
      ['item', 'Topfen 20%', 1, 129, 129],
      ['item', 'Kornspitz', 2, 55, 110],
    ]);
    expect(parsed.totalCents).toBe(437);
    expect(parsed.balanced).toBe(true);
  });

  it('prefers ZU ZAHLEN over SUMME and ignores everything after the total', () => {
    const parsed = parseReceiptText(`
Brot                    2,49 A
SUMME                   2,49
Gutschein              -1,00
ZU ZAHLEN               1,49
Kartenzahlung           1,49
Betrag EUR              1,49
`);
    expect(parsed.totalCents).toBe(149);
    expect(rows(parsed.lines)).toEqual([['item', 'Brot', 1, 249, 249]]);
  });

  it('flags lines it is not sure about instead of guessing', () => {
    const parsed = parseReceiptText(`
Apfelsaft 3 x 0,99      2,79 A
5 x 0,49
Butter                  2,39 A
Aktion                  0,50
4 x Eier                1,30 A
Summe                   7,50
`);
    const byName = new Map(parsed.lines.map((l) => [l.name, l]));
    expect(byName.get('Apfelsaft')?.needsReview).toBe(true);
    expect(byName.get('Apfelsaft')?.reviewReason).toMatch(/doesn’t match/);
    expect(byName.get('Butter')?.needsReview).toBe(true);
    expect(byName.get('Butter')?.quantity).toBe(1);
    expect(parsed.skipped).toContain('5 x 0,49');
    expect(byName.get('Aktion')?.needsReview).toBe(true);
    expect(byName.get('Eier')?.quantity).toBe(4);
    expect(byName.get('Eier')?.needsReview).toBe(true);
    expect(parsed.balanced).toBe(false);
  });

  it('marks a receipt that does not add up', () => {
    const parsed = parseReceiptText('Kaffee 4,99 A\nSUMME 5,99');
    expect(parsed.computedCents).toBe(499);
    expect(parsed.balanced).toBe(false);
    expect(parseReceiptText('Kaffee 4,99 A').balanced).toBeNull();
  });

  it('cleans OCR noise without touching litres', () => {
    expect(normaliseReceiptRow('Wasser 1,5l  O,59 B')).toBe('Wasser 1,5l 0,59 B');
    expect(normaliseReceiptRow('Brot\tl,49')).toBe('Brot 1,49');
    expect(normaliseReceiptRow('Summe 12, 96')).toBe('Summe 12,96');
  });
});
