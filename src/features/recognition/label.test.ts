import { blur, ocr } from './fixtures/build';
import * as F from './fixtures/labels';
import { missingFields, parseProductLabel } from './label';

describe('parseProductLabel', () => {
  it('reads a milk carton: names, quantity, nutrition per 100 ml, allergen from the name', () => {
    const d = parseProductLabel(F.milkFront, F.milkBack);
    expect(d).toMatchObject({
      brand: 'Alpenhof',
      shortName: 'Vollmilch',
      netQuantity: 1000,
      netUnit: 'ml',
      nutritionBasis: 'ml',
      kind: 'food',
      ingredients: null,
      allergens: ['milk'],
    });
    expect(d.fullName).toMatch(/^Alpenhof Bio-Vollmilch 3,5 % Fett/);
    expect(d.fullName).toMatch(/1 l$/);
    expect(d.nutrition).toEqual({
      energy_kj: 270,
      energy_kcal: 65,
      fat: 3.5,
      saturated_fat: 2.3,
      carbs: 4.8,
      sugars: 4.8,
      protein: 3.3,
      salt: 0.13,
    });
    // Fibre isn't printed: left out, not guessed.
    expect(d.nutrition.fiber).toBeUndefined();
    expect(d.missing).toEqual(['ingredients', 'nutrition.fiber']);
    expect(d.warnings.join(' ')).toMatch(/allergens come from the product name/);
    expect(d.source.brand).toBe('ocr');
  });

  it('reads pasta: the per-100 g column, the portion size and the energy split over two rows', () => {
    const d = parseProductLabel(F.pastaFront, F.pastaBack);
    expect(d).toMatchObject({
      brand: 'Nonna Rosa',
      shortName: 'Spaghetti',
      netQuantity: 500,
      netUnit: 'g',
      servingSize: { amount: 80, unit: 'g' },
      ingredients: 'HARTWEIZENGRIESS',
      allergens: ['gluten'],
      mayContain: ['eggs', 'soy'],
      missing: [],
    });
    expect(d.nutrition).toEqual({
      energy_kj: 1521,
      energy_kcal: 359,
      fat: 1.5,
      saturated_fat: 0.3,
      carbs: 71,
      sugars: 3.5,
      fiber: 3,
      protein: 13,
      salt: 0.01,
    });
    expect(d.fullName).toMatch(/^Nonna Rosa Spaghetti.*500 g$/);
  });

  it('reads the same pasta back from a blurry, tilted photo with OCR slips', () => {
    const d = parseProductLabel(F.pastaFront, F.pastaBackNoisy);
    expect(d.nutrition).toMatchObject({
      energy_kj: 1521,
      energy_kcal: 359,
      fat: 1.5,
      saturated_fat: 0.3,
      carbs: 71,
      fiber: 3,
      protein: 13,
      salt: 0,
    });
    expect(d.nutritionModifiers.salt).toBe('traces');
    expect(d.servingSize).toEqual({ amount: 80, unit: 'g' });
    expect(d.allergens).toEqual(['gluten']);
    expect(d.mayContain).toEqual(['eggs', 'soy']);
    // A blurry photo is reported with lower confidence than the sharp one.
    const sharp = parseProductLabel(F.pastaFront, F.pastaBack);
    expect(d.confidence['nutrition.fat']!).toBeLessThan(sharp.confidence['nutrition.fat']!);
  });

  it('reads yoghurt: hyphenated ingredients, "<0,5 g", brand above the name', () => {
    const d = parseProductLabel(F.yoghurtFront, F.yoghurtBack);
    expect(d.brand).toBe('Bergquell');
    expect(d.shortName).toBe('Fruchtjoghurt');
    expect(d.fullName).toMatch(/^Bergquell Fruchtjoghurt Erdbeere/);
    expect(d.ingredients).toBe(
      'Joghurt mild (MILCH), Erdbeeren 10 %, Zucker, modifizierte Stärke, Rote-Bete-Saftkonzentrat, natürliches Aroma',
    );
    expect(d.nutrition.fiber).toBe(0.5);
    expect(d.nutritionModifiers.fiber).toBe('<');
    expect(d.nutrition.energy_kcal).toBe(98);
    expect(d.allergens).toEqual(['milk']);
    expect(d.netQuantity).toBe(150);
  });

  it('reads cereal: "Energie kJ/kcal 1849/440", allergens and may-contain kept apart', () => {
    const d = parseProductLabel(F.cerealFront, F.cerealBack);
    expect(d.brand).toBe('Sonnfeld');
    expect(d.shortName).toBe('Müsli');
    expect(d.nutrition.energy_kj).toBe(1849);
    expect(d.nutrition.energy_kcal).toBe(440);
    expect(d.nutrition.fat).toBe(15);
    expect(d.servingSize).toEqual({ amount: 40, unit: 'g' });
    expect(d.allergens).toEqual(['gluten', 'soy', 'nuts']);
    // "anderen Schalenfrüchten" is already contained; peanuts are only a may-contain.
    expect(d.mayContain).toEqual(['peanuts']);
    expect(d.ingredients).toMatch(/Sonnenblumenöl/);
    expect(d.netQuantity).toBe(750);
  });

  it('reads a drink: per 100 ml, zero values kept, litres', () => {
    const d = parseProductLabel(F.drinkFront, F.drinkBack);
    expect(d).toMatchObject({
      brand: 'Obsthof',
      shortName: 'Apfelsaft',
      netQuantity: 1500,
      netUnit: 'ml',
      nutritionBasis: 'ml',
      allergens: [],
    });
    expect(d.nutrition).toMatchObject({ fat: 0, carbs: 5.2, sugars: 5.2, protein: 0, salt: 0 });
    expect(d.confidence.allergens).toBeGreaterThan(0); // "no allergens" was read, not missing
    expect(d.missing).toEqual(['nutrition.fiber']);
  });

  it('reads a cleaning product without asking for nutrition or allergens', () => {
    const d = parseProductLabel(F.cleanerFront, F.cleanerBack);
    expect(d.kind).toBe('non-food');
    expect(d).toMatchObject({
      brand: 'Glanzfix',
      shortName: 'Allzweckreiniger',
      fullName: 'Glanzfix Allzweckreiniger Zitrus 1 l',
      netQuantity: 1000,
      netUnit: 'ml',
      nutrition: {},
      allergens: [],
      missing: [],
    });
    // The dosage instruction is not the pack size, and warnings are not ingredients.
    expect(d.ingredients).toBe(
      '5-15 % anionische Tenside, <5 % nichtionische Tenside, Duftstoffe (Limonene), Konservierungsmittel',
    );
  });

  it('reads a multilingual label: German ingredients, bilingual nutrition rows', () => {
    const d = parseProductLabel(F.waferFront, F.waferBack);
    expect(d.brand).toBe('Waffelino');
    expect(d.shortName).toBe('Waffeln');
    expect(d.ingredients).toBe(
      'Weizenmehl, Zucker, Palmöl, Haselnüsse (13 %), Magermilchpulver, Emulgator (Sojalecithin)',
    );
    expect(d.allergens).toEqual(['gluten', 'soy', 'milk', 'nuts']);
    expect(d.mayContain).toEqual(['peanuts']);
    expect(d.nutrition).toEqual({
      energy_kj: 2148,
      energy_kcal: 514,
      fat: 27,
      saturated_fat: 13,
      carbs: 60,
      sugars: 35,
      fiber: 2.5,
      protein: 6.4,
      salt: 0.3,
    });
  });

  it('uses a known brand from the household list', () => {
    const d = parseProductLabel(F.yoghurtFront, F.yoghurtBack, { knownBrands: ['Bergquell'] });
    expect(d.brand).toBe('Bergquell');
    expect(d.confidence.brand).toBe(0.9);
  });

  it('works with only a front or only a back photo', () => {
    const frontOnly = parseProductLabel(F.pastaFront, null);
    expect(frontOnly.shortName).toBe('Spaghetti');
    expect(frontOnly.missing).toEqual(
      expect.arrayContaining(['ingredients', 'allergens', 'nutrition.fat']),
    );
    const backOnly = parseProductLabel(null, F.pastaBack);
    expect(backOnly.nutrition.fat).toBe(1.5);
    expect(backOnly.brand).toBeNull();
  });

  it('returns an empty draft with everything missing for an unreadable photo', () => {
    const d = parseProductLabel(blur(ocr([{ text: '~~ ..', x: 0.1, y: 0.1, h: 0.03 }]), 0.2), null);
    expect(d.shortName).toBeNull();
    expect(d.nutrition).toEqual({});
    expect(d.missing).toEqual(expect.arrayContaining(['shortName', 'brand', 'netQuantity']));
    expect(parseProductLabel(null, null).missing.length).toBeGreaterThan(3);
  });

  it('never reports a field both as read and as missing', () => {
    for (const [front, back] of [
      [F.milkFront, F.milkBack],
      [F.pastaFront, F.pastaBackNoisy],
      [F.cleanerFront, F.cleanerBack],
    ] as const) {
      const d = parseProductLabel(front, back);
      for (const field of d.missing) expect(d.confidence[field]).toBeUndefined();
      expect(missingFields(d, false).every((f) => d.missing.includes(f))).toBe(true);
    }
  });
});
