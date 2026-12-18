/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { isGenericSprite, spriteLibrary } from './library';
import { foldText, matchProduct, matchText } from './match';
import { resolveSprite, spriteFieldsFor, spriteKey, type SpriteSource } from './product-sprite';
import { templateNames } from './templates';

type DemoProduct = { key: string; name: string; full_name: string; category: string };
type DemoData = {
  brand: string;
  products: DemoProduct[];
  photoTest: { key: string; name: string; full_name: string; brand: string };
  offCodes: { code: string; what: string }[];
};

const demo = JSON.parse(
  readFileSync(join(__dirname, '../../scripts/demo/demo-data.json'), 'utf8'),
) as DemoData;

describe('demo products', () => {
  // What each demo product should look like; a new demo product must be added here.
  const expected: Record<string, string> = {
    oats: 'cereal',
    milk: 'milk',
    spaghetti: 'pasta',
    sauce: 'pasta-sauce',
    yogurt: 'yoghurt',
    bananas: 'banana',
    bread: 'bread',
    eggs: 'eggs',
    gouda: 'cheese',
    juice: 'apple-juice',
    peanut: 'nut-spread',
    veg: 'frozen-veg',
    dishsoap: 'dish-soap',
    tp: 'toilet-paper',
    toothpaste: 'toothpaste',
  };

  it.each(demo.products.map((p) => [p.name, p] as const))(
    '%s gets its own picture',
    (_name, product) => {
      const source: SpriteSource = {
        name: product.name,
        full_name: product.full_name,
        brand: product.key === 'bananas' ? null : demo.brand,
        category: product.category,
        // Seeded rows still hold the legacy shape names; they must not win over the match.
        sprite_template: 'box',
      };
      const resolved = resolveSprite(source);
      expect(resolved).not.toBeNull();
      expect(isGenericSprite(resolved!.sprite.template)).toBe(false);
      expect(resolved!.sprite.template).toBe(expected[product.key]);
    },
  );

  it('the photo test product and the Open Food Facts products get their own pictures', () => {
    const { photoTest } = demo;
    expect(
      resolveSprite({ name: photoTest.name, brand: photoTest.brand, category: 'food' })?.sprite
        .template,
    ).toBe('beans');
    const off = demo.offCodes.map(
      ({ what }) => resolveSprite({ name: what, category: 'food' })?.sprite.template,
    );
    expect(off).toEqual(['nut-spread', 'soda', 'pesto']);
  });
});

describe('matching', () => {
  it('folds umlauts, ß and accents', () => {
    expect(foldText('Größe M, Käse & Crème brûlée')).toBe('groesse m kaese creme brulee');
  });

  it.each([
    // Compounds and prefixes.
    ['Bio-Vollmilch', 'milk'],
    ['Freilandeier', 'eggs'],
    ['Eier Größe M', 'eggs'],
    ['Weidemilch fettarm', 'milk'],
    ['Haferdrink Barista', 'milk'],
    ['Erdbeerjoghurt', 'yoghurt'],
    ['Strawberry yogurt', 'yoghurt'],
    ['Süßrahmbutter', 'butter'],
    ['Emmentaler gerieben', 'cheese'],
    ['Weizenmehl Type 405', 'flour'],
    ['Basmati Reis', 'rice'],
    ['Basmati Rice', 'rice'],
    ['Penne Rigate', 'pasta'],
    ['Olivenöl extra vergine', 'oil'],
    ['Olivenol', 'oil'],
    ['Kartoffeln festkochend', 'potato'],
    ['Erdbeeren', 'berries'],
    ['Chocolate chip cookies', 'biscuits'],
    ['Vollmilchschokolade', 'chocolate'],
    ['Nougatcreme', 'nut-spread'],
    ['Tomatenketchup', 'ketchup'],
    ['Gemüsebrühe', 'soup'],
    ['Thunfisch in Öl', 'tuna'],
    ['Mineralwasser still', 'water'],
    ['Orangensaft', 'juice'],
    ['Fanta Orange', 'soda'],
    ['Pils', 'beer'],
    ['Rotwein', 'wine'],
    ['Hähnchenbrustfilet', 'chicken'],
    ['Lachsfilet', 'fish'],
    ['Wiener Würstchen', 'sausage'],
    ['Kochschinken', 'ham'],
    ['Pizza Margherita', 'pizza'],
    ['Vanilleeis', 'ice-cream'],
    ['Küchenrolle', 'kitchen-roll'],
    ['Vollwaschmittel', 'detergent'],
    ['Müllbeutel 35 l', 'bin-bags'],
    ['Duschgel', 'shampoo'],
    ['Zahnpasta', 'toothpaste'],
    ['Toilet paper', 'toilet-paper'],
    ['Dish soap', 'dish-soap'],
  ])('%s → %s', (name, sprite) => {
    expect(matchText(name)?.sprite).toBe(sprite);
  });

  it('prefers the product over its flavour', () => {
    expect(matchText('Apfelsaft naturtrüb')?.sprite).toBe('apple-juice');
    expect(matchText('Spülmittel Zitrone')?.sprite).toBe('dish-soap');
    expect(matchText('Erdnussbutter crunchy')?.sprite).toBe('nut-spread');
    expect(matchText('Tomatensauce Basilikum')?.sprite).toBe('pasta-sauce');
    expect(matchText('Zitronen')?.sprite).toBe('lemon');
  });

  it('searches the name, then the pack name, then the brand', () => {
    expect(matchProduct({ name: 'Mild', full_name: 'Naturjoghurt mild 3,5%' })?.sprite).toBe(
      'yoghurt',
    );
    expect(matchProduct({ name: 'Original', brand: 'Coca-Cola' })?.sprite).toBe('soda');
    expect(matchProduct({ name: 'Vollmilch', brand: 'Milka' })?.sprite).toBe('milk');
    expect(matchProduct({ name: 'Something else' })).toBeNull();
  });

  it('colours drink cans by flavour', () => {
    expect(matchText('Coca-Cola Zero')?.label).toBe('red');
    expect(matchText('Fanta')?.label).toBe('orange');
    expect(matchText('Sprite')?.label).toBe('green');
  });

  it('shows frozen vegetables as a frozen bag', () => {
    expect(matchProduct({ name: 'Erbsen', category: 'frozen' })?.sprite).toBe('frozen-veg');
    expect(matchProduct({ name: 'Pommes frites', category: 'frozen' })?.sprite).toBe('fries');
    expect(matchProduct({ name: 'Brokkoli', category: 'produce' })?.sprite).not.toBe('frozen-veg');
  });
});

describe('resolveSprite', () => {
  it('falls back to the category picture', () => {
    expect(resolveSprite({ name: 'Xyzzy', category: 'cleaning' })?.sprite.template).toBe(
      'cleaning',
    );
    expect(resolveSprite({ name: 'Xyzzy', category: 'unknown' })?.sprite.template).toBe('food');
  });

  it('ignores legacy shape names but keeps a stored specific picture', () => {
    for (const legacy of templateNames) {
      expect(spriteLibrary.some((art) => (art.id as string) === legacy)).toBe(false);
    }
    expect(
      resolveSprite({ name: 'Xyzzy', category: 'food', sprite_template: 'jar' })?.sprite.template,
    ).toBe('food');
    expect(
      resolveSprite({ name: 'Xyzzy', category: 'food', sprite_template: 'honey' })?.sprite.template,
    ).toBe('honey');
  });

  it('is deterministic and memoised', () => {
    const source = { name: 'Vollmilch', brand: 'Pixelhof', category: 'dairy' };
    const one = resolveSprite(source);
    expect(resolveSprite({ ...source })).toBe(one);
    expect(one?.key).toMatch(/^v\d+-milk-\w+-[0-9a-z]+$/);
    for (const art of spriteLibrary) {
      const a = resolveSprite({ name: art.label, category: 'food', sprite_seed: 5 });
      const b = resolveSprite({ name: art.label, category: 'food', sprite_seed: 5 });
      expect(b?.sprite.pixels).toEqual(a?.sprite.pixels);
      expect(b?.sprite.palette).toEqual(a?.sprite.palette);
    }
  });

  it('keys the cache by every field the match reads', () => {
    const base: SpriteSource = { name: 'Original', category: 'drinks', sprite_seed: 1 };
    const variants: SpriteSource[] = [
      base,
      { ...base, brand: 'Coca-Cola' },
      { ...base, full_name: 'Apfelsaft' },
      { ...base, category: 'frozen' },
      { ...base, sprite_seed: 2 },
      { ...base, sprite_template: 'beer' },
    ];
    expect(new Set(variants.map(spriteKey)).size).toBe(variants.length);
    expect(resolveSprite(variants[1]!)?.key).not.toBe(resolveSprite(base)?.key);
    expect(resolveSprite(variants[1]!)?.sprite.template).toBe('soda');
    expect(resolveSprite(variants[2]!)?.sprite.template).toBe('apple-juice');
  });

  it('stores the matched picture for new products', () => {
    const fields = spriteFieldsFor('Freilandeier', 'Pixelhof', 'food');
    expect(fields.sprite_template).toBe('eggs');
    expect(typeof fields.sprite_seed).toBe('number');
    expect(spriteFieldsFor('Xyzzy', null, 'personal').sprite_template).toBe('personal');
  });
});
