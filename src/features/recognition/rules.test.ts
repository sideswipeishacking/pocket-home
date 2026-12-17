import { allergenStatements, detectAllergens } from './allergens';
import { column, ocr, table } from './fixtures/build';
import { readIngredients } from './ingredients';
import { readNutrition, servingFromText } from './nutrition';
import { readNetQuantity } from './quantity';

const nutritionTable = (rows: string[][], x = [0.05, 0.55, 0.78]) =>
  ocr(table(rows, { x, y: 0.1, h: 0.022 }));

describe('readNutrition', () => {
  it('picks the per-100 g column even when the portion column comes first', () => {
    const read = readNutrition(
      nutritionTable([
        ['Nährwerte', 'pro Portion (30 g)', 'pro 100 g'],
        ['Brennwert', '480 kJ / 115 kcal', '1600 kJ / 382 kcal'],
        ['Fett', '1,8 g', '6,0 g'],
        ['Kohlenhydrate', '20 g', '67 g'],
        ['Eiweiß', '3,3 g', '11 g'],
        ['Salz', '0,15 g', '0,50 g'],
      ]),
    );
    expect(read.values).toEqual({
      energy_kj: 1600,
      energy_kcal: 382,
      fat: 6,
      carbs: 67,
      protein: 11,
      salt: 0.5,
    });
    expect(read.servingSize).toEqual({ amount: 30, unit: 'g' });
  });

  it('reads English tables, "0.5 g", "<0,5 g" and "Spuren"', () => {
    const read = readNutrition(
      nutritionTable(
        [
          ['Nutrition', 'per 100 g'],
          ['Energy', '1046 kJ / 250 kcal'],
          ['Fat', '<0,5 g'],
          ['of which saturates', '0.1 g'],
          ['Carbohydrate', '55 g'],
          ['of which sugars', '2.0 g'],
          ['Fibre', '3 g'],
          ['Protein', '9 g'],
          ['Salt', 'Spuren'],
        ],
        [0.05, 0.6],
      ),
    );
    expect(read.values).toMatchObject({
      energy_kj: 1046,
      energy_kcal: 250,
      fat: 0.5,
      saturated_fat: 0.1,
      carbs: 55,
      sugars: 2,
      fiber: 3,
      protein: 9,
      salt: 0,
    });
    expect(read.modifiers).toEqual({ fat: '<', salt: 'traces' });
  });

  it('reads a row printed as one line, with the label wrapped onto two lines', () => {
    const read = readNutrition(
      ocr(
        column(
          [
            'Durchschnittliche Nährwerte je 100 g:',
            'Energie 1046 kJ / 250 kcal',
            'Fett 9,0 g',
            'davon gesättigte',
            'Fettsäuren 5,5 g',
            'Kohlenhydrate 30 g',
            'davon Zucker 4,1 g',
            'Eiweiß 11 g',
            'Salz 1,2 g',
          ],
          { x: 0.05, y: 0.1, h: 0.022 },
        ),
      ),
    );
    expect(read.values).toMatchObject({
      energy_kj: 1046,
      energy_kcal: 250,
      fat: 9,
      saturated_fat: 5.5,
      carbs: 30,
      sugars: 4.1,
      protein: 11,
      salt: 1.2,
    });
  });

  it('drops impossible values and lowers confidence on inconsistent ones', () => {
    const read = readNutrition(
      nutritionTable(
        [
          ['Nährwerte', 'pro 100 g'],
          ['Brennwert', '1600 kJ / 382 kcal'],
          ['Fett', '6,0 g'],
          ['davon gesättigte Fettsäuren', '60 g'],
          ['Kohlenhydrate', '670 g'],
          ['Eiweiß', '11 g'],
        ],
        [0.05, 0.6],
      ),
    );
    expect(read.values.carbs).toBeUndefined();
    expect(read.confidence.saturated_fat ?? 0).toBeLessThan(0.6);
    expect(read.warnings.length).toBeGreaterThan(0);
  });

  it('finds nothing in a photo without a nutrition table', () => {
    const read = readNutrition(
      ocr(column(['Glanzfix', 'Allzweckreiniger 1 l'], { x: 0.1, y: 0.1, h: 0.04 })),
    );
    expect(read.found).toBe(false);
    expect(read.values).toEqual({});
  });

  it('reads portion sizes from text', () => {
    expect(servingFromText('1 Portion = 30 g')).toEqual({ amount: 30, unit: 'g' });
    expect(servingFromText('pro Glas (250 ml)')).toEqual({ amount: 250, unit: 'ml' });
    expect(servingFromText('Zucker 3 g')).toBeNull();
  });
});

describe('allergens', () => {
  it('finds the EU 14 from German and English ingredients', () => {
    expect(
      detectAllergens(
        'Weizenmehl, Vollei, Butter (Milch), Erdnüsse, Sojalecithin, Sellerie, Senfsaat, Sesam, Haselnüsse, Lupinenmehl, Garnelen, Lachs, Miesmuscheln, Schwefeldioxid',
      ),
    ).toEqual([
      'gluten',
      'crustaceans',
      'eggs',
      'fish',
      'peanuts',
      'soy',
      'milk',
      'nuts',
      'celery',
      'mustard',
      'sesame',
      'sulphites',
      'lupin',
      'molluscs',
    ]);
    expect(detectAllergens('wheat flour, skimmed milk powder, egg yolk, soya lecithin')).toEqual([
      'gluten',
      'eggs',
      'soy',
      'milk',
    ]);
  });

  it('does not read allergens into look-alike ingredients', () => {
    expect(detectAllergens('Kokosmilch, Kakaobutter, Milchsäure, Muskatnuss, Buchweizen')).toEqual(
      [],
    );
    expect(detectAllergens('coconut milk, cocoa butter, lactic acid')).toEqual([]);
  });

  it('keeps "may contain" apart from "contains"', () => {
    const s = allergenStatements(
      'Enthält Milch. Kann Spuren von Erdnüssen, Sesam und Milch enthalten.',
    );
    expect(s.contains).toEqual(['milk']);
    expect(s.mayContain).toEqual(['peanuts', 'sesame']);
    expect(allergenStatements('May contain traces of nuts.').mayContain).toEqual(['nuts']);
  });
});

describe('readIngredients', () => {
  it('reads from the heading to the next section and rejoins hyphenation', () => {
    const read = readIngredients(
      ocr(
        column(
          [
            'Zutaten: Weizen-',
            'mehl, Zucker, Butter (MILCH),',
            'Salz.',
            'Mindestens haltbar bis: siehe Boden.',
          ],
          { x: 0.05, y: 0.1, h: 0.022 },
        ),
      ),
    );
    expect(read?.text).toBe('Weizenmehl, Zucker, Butter (MILCH), Salz');
    expect(read?.language).toBe('de');
  });

  it('reads an English list and ignores a list in a second column', () => {
    const read = readIngredients(
      ocr([
        ...column(['Ingredients: oat flakes, sugar,', 'palm oil, salt.'], {
          x: 0.05,
          y: 0.1,
          h: 0.022,
        }),
        ...column(['Lagerung: trocken', 'und kühl.'], { x: 0.6, y: 0.1, h: 0.022 }),
      ]),
    );
    expect(read?.text).toBe('oat flakes, sugar, palm oil, salt');
    expect(read?.language).toBe('en');
  });

  it('returns null without an ingredients heading', () => {
    expect(readIngredients(ocr(column(['Nur Wasser'], { x: 0.1, y: 0.1, h: 0.03 })))).toBeNull();
  });
});

describe('readNetQuantity', () => {
  const read = (text: string, back: string | null = null) =>
    readNetQuantity(
      ocr([
        { text: 'Testmarke', x: 0.3, y: 0.1, h: 0.04 },
        { text, x: 0.6, y: 0.85, h: 0.04 },
      ]),
      back ? ocr([{ text: back, x: 0.1, y: 0.5, h: 0.03 }]) : null,
    );

  it.each([
    ['℮ 500 g', 500, 'g', null],
    ['500g', 500, 'g', null],
    ['1 l', 1000, 'ml', null],
    ['0,5 l', 500, 'ml', null],
    ['1,5L', 1500, 'ml', null],
    ['1,5I', 1500, 'ml', null],
    ['250 ml', 250, 'ml', null],
    ['6 x 1,5 l', 1500, 'ml', 6],
    ['Inhalt: 4 x 125 g', 125, 'g', 4],
    ['10 Stück', 10, 'pcs', null],
    ['20 Tabs', 20, 'pcs', null],
    ['Füllmenge 750 ml e', 750, 'ml', null],
    ['1 kg', 1000, 'g', null],
  ])('reads "%s"', (text, amount, unit, packCount) => {
    expect(read(text)).toMatchObject({ amount, unit, packCount });
  });

  it('prefers the labelled pack size over amounts in instructions and nutrition', () => {
    expect(read('Nettogewicht 400 g', 'Nährwerte pro 100 g; 1 l Wasser aufkochen')).toMatchObject({
      amount: 400,
      unit: 'g',
    });
  });

  it('returns null when no quantity is printed', () => {
    expect(read('Frisch gebacken')).toBeNull();
  });
});
