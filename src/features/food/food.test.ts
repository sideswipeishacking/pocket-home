import { emptyDraft } from '@/features/recognition/label';

import { draftToResult } from './label-reader';
import { energyKcal, energySplit, scaleNutrition, sumNutrition } from './nutrition';
import { mapOffProduct, shortNameFrom, validGtin } from './off';
import { emptyExtra, mergeExtra, nutritionWarnings, productValues } from './product-info';
import {
  averagePerLoggedDay,
  customPeriod,
  dailyTotals,
  dayKey,
  daysIn,
  periodFor,
  shiftPeriod,
} from './periods';
import { deltasForUse, resolveAmount } from './use-math';
import { formatQuantity, parsePackSize } from './units';

describe('pack sizes', () => {
  it.each([
    ['500 g', { quantity: 500, unit: 'g' }],
    ['℮ 500g', { quantity: 500, unit: 'g' }],
    ['400 g e', { quantity: 400, unit: 'g' }],
    ['1 kg', { quantity: 1000, unit: 'g' }],
    ['1,5 l', { quantity: 1500, unit: 'ml' }],
    ['1.5L', { quantity: 1500, unit: 'ml' }],
    ['330 ml', { quantity: 330, unit: 'ml' }],
    ['75 cl', { quantity: 750, unit: 'ml' }],
    ['10 Stück', { quantity: 10, unit: 'pcs' }],
    ['6 x 0,5 l', { quantity: 3000, unit: 'ml', pieces: 6 }],
    ['4x125g', { quantity: 500, unit: 'g', pieces: 4 }],
  ])('reads %s', (text, expected) => {
    expect(parsePackSize(text)).toEqual(expected);
  });

  it('gives up instead of guessing', () => {
    expect(parsePackSize('family size')).toBeNull();
    expect(parsePackSize('')).toBeNull();
    expect(parsePackSize(null)).toBeNull();
    expect(parsePackSize('3 zebras')).toBeNull();
  });

  it('formats quantities', () => {
    expect(formatQuantity(500, 'g')).toBe('500 g');
    expect(formatQuantity(1500, 'g')).toBe('1.5 kg');
    expect(formatQuantity(1000, 'ml')).toBe('1 l');
    expect(formatQuantity(1, 'pcs')).toBe('1 piece');
    expect(formatQuantity(0.5, 'pack')).toBe('0.5 packs');
  });
});

describe('nutrition', () => {
  const oats = {
    energy_kcal: 372,
    fat: 7,
    saturated_fat: 1.3,
    carbs: 59,
    sugars: 1,
    protein: 13.5,
    salt: 0.01,
  };

  it('scales per-100 values to an amount', () => {
    expect(scaleNutrition(oats, 50)).toEqual({
      energy_kcal: 186,
      fat: 3.5,
      saturated_fat: 0.65,
      carbs: 29.5,
      sugars: 0.5,
      protein: 6.75,
      salt: 0.01,
    });
    expect(scaleNutrition(oats, null)).toBeNull();
    expect(scaleNutrition(null, 50)).toBeNull();
  });

  it('converts kJ when kcal is missing', () => {
    expect(energyKcal({ energy_kj: 418.4 })).toBeCloseTo(100);
    expect(scaleNutrition({ energy_kj: 1046 }, 100)?.energy_kcal).toBe(250);
  });

  it('sums and counts entries without data separately', () => {
    const total = sumNutrition([{ energy_kcal: 100, protein: 5 }, null, { energy_kcal: 50 }]);
    expect(total).toMatchObject({ energy_kcal: 150, protein: 5, entries: 3, unknown: 1 });
    expect(total.fat).toBeUndefined();
  });

  const ALL = [
    'energy_kcal',
    'fat',
    'saturated_fat',
    'carbs',
    'sugars',
    'fiber',
    'protein',
    'salt',
  ] as const;
  const shares = (parts: ReturnType<typeof energySplit>) =>
    Object.fromEntries((parts ?? []).map((p) => [p.label, p.pct]));

  it('splits calories by protein, carbs and fat', () => {
    expect(
      shares(energySplit({ protein: 25, carbs: 25, fat: 0 }, ['protein', 'carbs', 'fat'])),
    ).toEqual({
      Protein: 50,
      Carbs: 50,
    });
  });

  it('puts calories from nutrients not chosen into the rest', () => {
    // 10 g protein = 40 kcal, 10 g carbs = 40, 10 g fat = 90: 170 kcal.
    const parts = energySplit({ protein: 10, carbs: 10, fat: 10 }, ['protein', 'salt']);
    expect(parts?.map((p) => [p.key, p.pct])).toEqual([
      ['protein', 24],
      ['rest', 76],
    ]);
    expect(parts?.[1]?.grams).toBeUndefined();
  });

  it('carves sugar out of carbs and saturates out of fat when both are chosen', () => {
    const n = { protein: 10, carbs: 30, sugars: 10, fat: 10, saturated_fat: 4 };
    expect(energySplit(n, ALL)?.map((p) => [p.label, p.grams, p.part])).toEqual([
      ['Protein', 10, false],
      ['Other carbs', 20, false],
      ['Sugar', 10, true],
      ['Other fat', 6, false],
      ['Saturates', 4, true],
    ]);
    // Sugar alone: the rest of the carbs goes to the rest.
    expect(energySplit(n, ['sugars'])?.map((p) => p.label)).toEqual(['Sugar', 'Rest']);
  });

  it('adds up to exactly 100 percent', () => {
    for (const n of [
      { protein: 1, carbs: 1, fat: 1 },
      { protein: 3.3, carbs: 7.1, sugars: 2.2, fat: 4.4, saturated_fat: 1.9 },
    ]) {
      const parts = energySplit(n, ALL);
      expect(parts?.reduce((sum, p) => sum + p.pct, 0)).toBe(100);
    }
  });

  it('copes with more sugar than carbs on a label', () => {
    const parts = energySplit({ carbs: 5, sugars: 8 }, ['carbs', 'sugars']);
    expect(parts?.map((p) => [p.label, p.pct])).toEqual([['Sugar', 100]]);
  });

  it('shows nothing when no chosen nutrient carries calories, and says so when values are missing', () => {
    expect(energySplit({ protein: 10 }, ['energy_kcal', 'fiber', 'salt'])).toBeNull();
    expect(energySplit({}, ['protein'])).toEqual([]);
  });
});

describe('using part of a pack', () => {
  it('takes from the open pack first', () => {
    expect(deltasForUse({ unopened: 2, open_fraction: 0.5 }, 0.25)).toEqual({
      delta_unopened: 0,
      delta_open: -0.25,
      shortfall: 0,
    });
  });

  it('opens a new pack when the open one runs out', () => {
    expect(deltasForUse({ unopened: 2, open_fraction: 0.25 }, 0.5)).toEqual({
      delta_unopened: -1,
      delta_open: 0.5, // 0.25 -> 0.75 left of the new pack
      shortfall: 0,
    });
  });

  it('uses whole packs', () => {
    expect(deltasForUse({ unopened: 3, open_fraction: 0 }, 2)).toEqual({
      delta_unopened: -2,
      delta_open: 0,
      shortfall: 0,
    });
  });

  it('reports what was missing instead of going negative', () => {
    expect(deltasForUse({ unopened: 0, open_fraction: 0.2 }, 0.5)).toEqual({
      delta_unopened: 0,
      delta_open: -0.2,
      shortfall: 0.3,
    });
  });

  it('turns amounts into packs and grams', () => {
    const pasta = { net_quantity: 500, net_unit: 'g' as const, pack_size: '500 g' };
    expect(resolveAmount(pasta, 125, 'g')).toEqual({ packs: 0.25, grams: 125 });
    expect(resolveAmount(pasta, 0.5, 'pack')).toEqual({ packs: 0.5, grams: 250 });
    const eggs = { net_quantity: 10, net_unit: 'pcs' as const, pack_size: '10 Stück' };
    expect(resolveAmount(eggs, 2, 'pcs')).toEqual({ packs: 0.2, grams: null });
    const unknown = { net_quantity: null, net_unit: null, pack_size: null };
    expect(resolveAmount(unknown, 100, 'g')).toEqual({ packs: null, grams: 100 });
    // Falls back to the printed pack size.
    expect(resolveAmount({ ...unknown, pack_size: '1 l' }, 250, 'ml')).toEqual({
      packs: 0.25,
      grams: 250,
    });
  });
});

describe('Open Food Facts', () => {
  it('checks barcode check digits', () => {
    expect(validGtin('4006381333931')).toBe(true);
    expect(validGtin('4006381333932')).toBe(false);
    expect(validGtin('96385074')).toBe(true);
    expect(validGtin('12345')).toBe(false);
  });

  it('derives a short name', () => {
    expect(shortNameFrom('Milsani Haltbare Vollmilch 3,5% 1 l', 'Milsani', null)).toBe(
      'Haltbare Vollmilch 3,5%',
    );
    expect(shortNameFrom('Spaghetti', 'Barilla', 'Hartweizengrieß-Teigwaren')).toBe(
      'Hartweizengrieß-Teigwaren',
    );
  });

  it('maps a product', () => {
    const info = mapOffProduct('9001234567897', {
      product_name_de: 'Haferflocken zart',
      brands: 'Testmarke,Other',
      quantity: '500 g',
      serving_quantity: '40',
      nutriments: {
        'energy-kcal_100g': 372,
        'energy-kj_100g': 1574,
        fat_100g: 7,
        'saturated-fat_100g': 1.3,
        carbohydrates_100g: 59,
        sugars_100g: '1,0',
        fiber_100g: 10,
        proteins_100g: 13.5,
        salt_100g: 0.01,
      },
      ingredients_text_de: '100% Hafervollkornflocken',
      allergens_tags: ['en:gluten'],
      nutriscore_grade: 'a',
      categories_tags: ['en:plant-based-foods', 'en:cereals-and-their-products'],
      image_front_url: 'https://images.openfoodfacts.org/x.jpg',
    });
    expect(info).toMatchObject({
      shortName: 'Haferflocken zart',
      fullName: 'Testmarke Haferflocken zart 500 g',
      brand: 'Testmarke',
      netQuantity: 500,
      netUnit: 'g',
      servingSize: 40,
      category: 'food',
      allergens: ['Gluten'],
      nutriScore: 'a',
      ingredients: '100% Hafervollkornflocken',
    });
    expect(info?.nutrition).toMatchObject({ energy_kcal: 372, sugars: 1, protein: 13.5 });
  });

  it('drops the estimated sign from the pack size', () => {
    const info = mapOffProduct('3017620422003', {
      product_name: 'Nutella',
      brands: 'Ferrero, Nutella',
      quantity: '400 g e',
    });
    expect(info).toMatchObject({
      packSize: '400 g',
      fullName: 'Ferrero Nutella 400 g',
      netQuantity: 400,
    });
  });

  it('returns null without a name', () => {
    expect(mapOffProduct('1', { brands: 'x' })).toBeNull();
  });

  it('picks categories', () => {
    const cat = (tags: string[]) =>
      mapOffProduct('1', { product_name: 'x', categories_tags: tags })?.category;
    expect(cat(['en:dairies', 'en:milks'])).toBe('dairy');
    expect(cat(['en:beverages', 'en:waters'])).toBe('drinks');
    expect(cat(['en:frozen-foods'])).toBe('frozen');
  });
});

describe('periods', () => {
  // Thursday 17 December 2026, local time.
  const thu = new Date(2026, 11, 17, 15, 30);

  it('builds day, week (from Monday) and month ranges', () => {
    const day = periodFor('day', thu);
    expect(dayKey(day.from)).toBe('2026-12-17');
    expect(dayKey(day.to)).toBe('2026-12-18');
    const week = periodFor('week', thu);
    expect(dayKey(week.from)).toBe('2026-12-14');
    expect(daysIn(week)).toBe(7);
    const sunday = periodFor('week', new Date(2026, 11, 20, 23));
    expect(dayKey(sunday.from)).toBe('2026-12-14');
    const month = periodFor('month', thu);
    expect(dayKey(month.from)).toBe('2026-12-01');
    expect(dayKey(month.to)).toBe('2027-01-01');
  });

  it('shifts periods', () => {
    expect(dayKey(shiftPeriod(periodFor('month', thu), 1).from)).toBe('2027-01-01');
    expect(dayKey(shiftPeriod(periodFor('week', thu), -1).from)).toBe('2026-12-07');
    const custom = customPeriod(new Date(2026, 11, 20), new Date(2026, 11, 18));
    expect(daysIn(custom)).toBe(3);
    expect(dayKey(shiftPeriod(custom, -1).from)).toBe('2026-12-15');
    expect(daysIn(shiftPeriod(custom, -1))).toBe(3);
  });

  it('totals per day and averages over logged days only', () => {
    const week = periodFor('week', thu);
    const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
    const days = dailyTotals(week, [
      { eaten_at: at(14, 8), nutrition: { energy_kcal: 400, protein: 20 } },
      { eaten_at: at(14, 19), nutrition: { energy_kcal: 600 } },
      { eaten_at: at(16, 12), nutrition: { energy_kcal: 800, protein: 30 } },
      { eaten_at: at(16, 13), nutrition: null },
    ]);
    expect(days).toHaveLength(7);
    expect(days[0]!.total).toMatchObject({ energy_kcal: 1000, protein: 20, entries: 2 });
    expect(days[1]!.total.entries).toBe(0);
    expect(days[2]!.total).toMatchObject({ energy_kcal: 800, unknown: 1 });
    expect(averagePerLoggedDay(days)).toMatchObject({ energy_kcal: 900, protein: 25 });
    expect(averagePerLoggedDay(days.slice(3))).toBeNull();
  });
});

describe('product details', () => {
  it('turns typed text into product columns and drops bad numbers', () => {
    const values = productValues(
      {
        ...emptyExtra,
        fullName: ' Testmarke Haferflocken 500 g ',
        servingSize: '40',
        nutrition: { energy_kcal: '372', fat: '7,0', protein: 'abc', salt: '' },
        ingredients: 'Hafer',
        allergens: ['Gluten'],
        source: 'photo',
      },
      '500 g',
    );
    expect(values).toMatchObject({
      full_name: 'Testmarke Haferflocken 500 g',
      serving_size: 40,
      nutrition: { energy_kcal: 372, fat: 7 },
      ingredients: 'Hafer',
      allergens: ['Gluten'],
      info_source: 'photo',
      net_quantity: 500,
      net_unit: 'g',
    });
    expect(values.nutrition).not.toHaveProperty('protein');
  });

  it('keeps what the user typed when merging', () => {
    const merged = mergeExtra(
      { ...emptyExtra, nutrition: { fat: '3' }, fullName: 'Mine' },
      { ...emptyExtra, nutrition: { fat: '9', protein: '5' }, fullName: 'Theirs', source: 'off' },
    );
    expect(merged.nutrition).toEqual({ fat: '3', protein: '5' });
    expect(merged.fullName).toBe('Mine');
    expect(merged.source).toBe('off');
  });

  it('warns when the label numbers cannot be right', () => {
    expect(
      nutritionWarnings({
        ...emptyExtra,
        nutrition: { fat: '5', saturated_fat: '8', energy_kcal: '100', energy_kj: '900' },
      }),
    ).toEqual(['Saturates are more than fat.', 'kJ and kcal don’t match (1 kcal = 4.184 kJ).']);
    expect(
      nutritionWarnings({ ...emptyExtra, nutrition: { energy_kcal: '100', energy_kj: '418' } }),
    ).toEqual([]);
  });
});

describe('label reader result', () => {
  it('maps a read pack onto the add-item form', () => {
    const draft = {
      ...emptyDraft(),
      shortName: 'Kichererbsen',
      fullName: 'Pixelhof Kichererbsen gekocht 400 g',
      brand: 'Pixelhof',
      netQuantity: 400,
      netUnit: 'g' as const,
      servingSize: { amount: 120, unit: 'g' as const },
      nutrition: { energy_kcal: 119, energy_kj: 500, fat: 2.1, protein: 7.2, salt: 0.5 },
      ingredients: 'Kichererbsen, Wasser, Salz',
      allergens: ['sesame' as const],
      mayContain: ['soy' as const],
      kind: 'food' as const,
      missing: ['nutrition.fiber' as const],
    };
    const result = draftToResult(draft);
    expect(result).toMatchObject({
      name: 'Kichererbsen',
      brand: 'Pixelhof',
      packSize: '400 g',
      category: 'food',
      extra: {
        fullName: 'Pixelhof Kichererbsen gekocht 400 g',
        servingSize: '120',
        nutrition: {
          energy_kcal: '119',
          energy_kj: '500',
          fat: '2.1',
          protein: '7.2',
          salt: '0.5',
        },
        allergens: ['Sesame'],
        source: 'photo',
      },
      missing: ['fibre'],
      usedModel: false,
    });
    expect(result.warnings).toContain('May contain traces of: Soy.');
    expect(result.filled).toEqual(expect.arrayContaining(['name', 'packSize', 'nutrition.fat']));
  });

  it('writes multipacks as count x size', () => {
    const result = draftToResult({
      ...emptyDraft(),
      netQuantity: 1500,
      netUnit: 'ml',
      packCount: 6,
      kind: 'food',
    });
    expect(result.packSize).toBe('6 x 1.5 l');
  });
});
