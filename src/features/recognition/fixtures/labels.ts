/**
 * Invented product packs laid out like Austrian/German supermarket labels: front (brand, name,
 * quantity) and back (ingredients, allergens, nutrition table). Brands are made up.
 */
import type { OcrResult } from '../types';
import { blur, column, misread, ocr, shuffle, table, tilt, type Place } from './build';

const front = (lines: Place[]) => ocr(lines);

// --- Milk: no ingredients list, nutrition per 100 ml, energy on one line -----------------------

export const milkFront = front([
  { text: 'Alpenhof', x: 0.3, y: 0.06, h: 0.035 },
  { text: 'Bio-Vollmilch', x: 0.12, y: 0.17, h: 0.075 },
  { text: '3,5 % Fett', x: 0.35, y: 0.29, h: 0.04 },
  { text: 'länger frisch', x: 0.36, y: 0.35, h: 0.025 },
  { text: 'Aus Österreich', x: 0.3, y: 0.7, h: 0.02 },
  { text: '1 l ℮', x: 0.72, y: 0.86, h: 0.045 },
]);

export const milkBack = ocr([
  ...table(
    [
      ['Durchschnittliche Nährwerte', 'pro 100 ml'],
      ['Brennwert', '270 kJ / 65 kcal'],
      ['Fett', '3,5 g'],
      ['davon gesättigte Fettsäuren', '2,3 g'],
      ['Kohlenhydrate', '4,8 g'],
      ['davon Zucker', '4,8 g'],
      ['Eiweiß', '3,3 g'],
      ['Salz', '0,13 g'],
    ],
    { x: [0.06, 0.62], y: 0.1, h: 0.022 },
  ),
  ...column(
    [
      'Pasteurisiert, homogenisiert.',
      'Gekühlt bei max. +8 °C mindestens',
      'haltbar bis: siehe Kappe.',
      'Alpenhof Molkerei, Musterweg 1, 4020 Linz',
    ],
    { x: 0.06, y: 0.5, h: 0.02 },
  ),
]);

// --- Pasta: per 100 g and per portion columns, energy split over two rows ----------------------

export const pastaFront = front([
  { text: 'Nonna Rosa', x: 0.3, y: 0.05, h: 0.04 },
  { text: 'SPAGHETTI', x: 0.1, y: 0.15, h: 0.09 },
  { text: 'n. 5', x: 0.45, y: 0.27, h: 0.03 },
  { text: 'Hartweizengrieß-Teigwaren', x: 0.2, y: 0.33, h: 0.025 },
  { text: 'Kochzeit 9 Min.', x: 0.1, y: 0.75, h: 0.02 },
  { text: '500 g ℮', x: 0.65, y: 0.85, h: 0.04 },
]);

const pastaBackLines = (ingredients: string[]): Place[] => [
  ...column(ingredients, { x: 0.05, y: 0.05, h: 0.022 }),
  ...table(
    [
      ['Nährwerte', 'pro 100 g', 'pro Portion (80 g)'],
      ['Brennwert', '1521 kJ', '1217 kJ'],
      ['', '359 kcal', '287 kcal'],
      ['Fett', '1,5 g', '1,2 g'],
      ['davon gesättigte Fettsäuren', '0,3 g', '0,2 g'],
      ['Kohlenhydrate', '71 g', '57 g'],
      ['davon Zucker', '3,5 g', '2,8 g'],
      ['Ballaststoffe', '3,0 g', '2,4 g'],
      ['Eiweiß', '13 g', '10 g'],
      ['Salz', '0,01 g', '<0,01 g'],
    ],
    { x: [0.05, 0.5, 0.74], y: 0.2, h: 0.02 },
  ),
  ...column(['Trocken lagern.', 'Kochanleitung: 1 l Wasser mit 10 g Salz zum Kochen bringen.'], {
    x: 0.05,
    y: 0.55,
    h: 0.02,
  }),
];

export const pastaBack = ocr(
  pastaBackLines(['Zutaten: HARTWEIZENGRIESS.', 'Kann Spuren von Ei und Soja enthalten.']),
);

/** The same back, photographed blurry and 4° askew; the reader returned lines out of order. */
export const pastaBackNoisy: OcrResult = shuffle(
  tilt(
    blur(
      misread(
        ocr(
          pastaBackLines([
            'Zutaten: HARTWEIZEN-',
            'GRIESS.',
            'Kann Spuren von Ei und Soja enthalten.',
          ]),
        ),
        {
          '1,5 g': '1,5g',
          '0,3 g': 'O,3 g',
          '71 g': '71g',
          '3,0 g': '3.0 g',
          Eiweiß: 'Eiweiss',
          '13 g': 'l3 g',
          '0,01 g': 'Spuren',
        },
      ),
      0.62,
    ),
    4,
  ),
);

// --- Yoghurt: hyphenated ingredients, "<0,5 g", energy split ------------------------------------

export const yoghurtFront = front([
  { text: 'Bergquell', x: 0.32, y: 0.05, h: 0.035 },
  { text: 'Fruchtjoghurt', x: 0.1, y: 0.14, h: 0.07 },
  { text: 'Erdbeere', x: 0.3, y: 0.24, h: 0.05 },
  { text: '3,6 % Fett im Milchanteil', x: 0.22, y: 0.33, h: 0.022 },
  { text: '150 g', x: 0.7, y: 0.85, h: 0.035 },
]);

export const yoghurtBack = ocr([
  ...column(
    [
      'Zutaten: Joghurt mild (MILCH), Erd-',
      'beeren 10 %, Zucker, modifizierte Stärke,',
      'Rote-Bete-Saftkonzentrat, natürliches',
      'Aroma. Mindestens haltbar bis: siehe Deckel.',
    ],
    { x: 0.05, y: 0.05, h: 0.022, block: 1 },
  ),
  ...table(
    [
      ['Nährwertangaben', 'je 100 g'],
      ['Energie', '414 kJ'],
      ['', '98 kcal'],
      ['Fett', '3,1 g'],
      ['davon gesättigte Fettsäuren', '2,0 g'],
      ['Kohlenhydrate', '13,9 g'],
      ['davon Zucker', '13,2 g'],
      ['Ballaststoffe', '<0,5 g'],
      ['Eiweiß', '3,4 g'],
      ['Salz', '0,12 g'],
    ],
    { x: [0.05, 0.6], y: 0.3, h: 0.02, jitter: 0.15 },
  ),
]);

// --- Cereal: "Energie kJ/kcal 1849/440", allergens and "may contain" -------------------------

export const cerealFront = front([
  { text: 'Sonnfeld', x: 0.35, y: 0.04, h: 0.03 },
  { text: 'Knusper Müsli', x: 0.08, y: 0.12, h: 0.08 },
  { text: 'Schoko', x: 0.32, y: 0.23, h: 0.05 },
  { text: 'mit 39 % Haferflocken', x: 0.25, y: 0.31, h: 0.022 },
  { text: 'Nettogewicht 750 g', x: 0.55, y: 0.9, h: 0.025 },
]);

export const cerealBack = ocr([
  ...column(
    [
      'Zutaten: Haferflocken (39 %), Weizenmehl, Zucker,',
      'Kakaopulver (6 %), Haselnüsse (5 %), Sonnen-',
      'blumenöl, Gerstenmalzextrakt, Salz,',
      'Emulgator: Sojalecithine.',
      'Kann Spuren von Erdnüssen und anderen',
      'Schalenfrüchten enthalten.',
    ],
    { x: 0.05, y: 0.04, h: 0.02 },
  ),
  ...table(
    [
      ['Nährwerte', 'pro 100 g', 'pro Portion (40 g)*'],
      ['Energie kJ/kcal', '1849/440', '740/176'],
      ['Fett', '15 g', '6,0 g'],
      ['davon gesättigte Fettsäuren', '3,9 g', '1,6 g'],
      ['Kohlenhydrate', '64 g', '26 g'],
      ['davon Zucker', '21 g', '8,4 g'],
      ['Ballaststoffe', '7,5 g', '3,0 g'],
      ['Eiweiß', '9,8 g', '3,9 g'],
      ['Salz', '0,35 g', '0,14 g'],
    ],
    { x: [0.05, 0.5, 0.74], y: 0.3, h: 0.02 },
  ),
  { text: '*Eine Portion entspricht 40 g.', x: 0.05, y: 0.62, h: 0.018 },
]);

// --- Drink: per 100 ml, zeros --------------------------------------------------------------------

export const drinkFront = front([
  { text: 'Obsthof', x: 0.35, y: 0.1, h: 0.03 },
  { text: 'Apfelsaft', x: 0.15, y: 0.2, h: 0.08 },
  { text: 'gespritzt', x: 0.3, y: 0.3, h: 0.05 },
  { text: '50 % Fruchtgehalt', x: 0.3, y: 0.38, h: 0.02 },
  { text: '1,5 l', x: 0.7, y: 0.8, h: 0.05 },
]);

export const drinkBack = ocr([
  ...column(['Zutaten: Wasser, Apfelsaft aus Apfelsaftkonzentrat', '(50 %), Kohlensäure.'], {
    x: 0.05,
    y: 0.05,
    h: 0.022,
  }),
  ...table(
    [
      ['Nährwerte', 'pro 100 ml'],
      ['Brennwert', '92 kJ / 22 kcal'],
      ['Fett', '0 g'],
      ['davon gesättigte Fettsäuren', '0 g'],
      ['Kohlenhydrate', '5,2 g'],
      ['davon Zucker', '5,2 g'],
      ['Eiweiß', '0 g'],
      ['Salz', '0 g'],
    ],
    { x: [0.05, 0.62], y: 0.2, h: 0.02 },
  ),
  { text: 'Gekühlt und vor Licht geschützt lagern.', x: 0.05, y: 0.5, h: 0.02 },
]);

// --- Cleaning product: no nutrition, no food allergens --------------------------------------------

export const cleanerFront = front([
  { text: 'Glanzfix', x: 0.3, y: 0.08, h: 0.05 },
  { text: 'Allzweckreiniger', x: 0.08, y: 0.18, h: 0.07 },
  { text: 'Zitrus', x: 0.36, y: 0.28, h: 0.04 },
  { text: 'Für alle abwaschbaren Oberflächen', x: 0.15, y: 0.36, h: 0.02 },
  { text: '1 l', x: 0.75, y: 0.86, h: 0.04 },
]);

export const cleanerBack = ocr(
  column(
    [
      'Inhaltsstoffe: 5-15 % anionische Tenside,',
      '<5 % nichtionische Tenside, Duftstoffe',
      '(Limonene), Konservierungsmittel.',
      'Achtung',
      'Verursacht schwere Augenreizung.',
      'Darf nicht in die Hände von Kindern gelangen.',
      'Dosierung: 40 ml auf 5 l Wasser.',
    ],
    { x: 0.05, y: 0.05, h: 0.022 },
  ),
);

// --- Multilingual wafer pack: German, English and French blocks ----------------------------------

export const waferFront = front([
  { text: 'Waffelino', x: 0.3, y: 0.05, h: 0.04 },
  { text: 'Haselnuss', x: 0.15, y: 0.15, h: 0.07 },
  { text: 'Waffeln', x: 0.25, y: 0.24, h: 0.06 },
  { text: '250 g ℮', x: 0.68, y: 0.85, h: 0.04 },
]);

export const waferBack = ocr([
  ...column(
    [
      'Zutaten: Weizenmehl, Zucker, Palmöl, Haselnüsse',
      '(13 %), Magermilchpulver, Emulgator (Sojalecithin).',
      'Kann Spuren von Erdnüssen enthalten.',
      'Ingredients: wheat flour, sugar, palm oil, hazelnuts',
      '(13%), skimmed milk powder, emulsifier (soya lecithin).',
      'May contain traces of peanuts.',
      'Ingrédients : farine de blé, sucre, huile de palme,',
      'noisettes (13 %), lait écrémé en poudre, émulsifiant',
      '(lécithine de soja). Peut contenir des traces d’arachides.',
    ],
    { x: 0.04, y: 0.03, h: 0.018 },
  ),
  ...table(
    [
      ['Nährwerte / Nutrition', 'pro / per 100 g'],
      ['Brennwert / Energy', '2148 kJ'],
      ['', '514 kcal'],
      ['Fett / Fat', '27 g'],
      ['davon gesättigte Fettsäuren / of which saturates', '13 g'],
      ['Kohlenhydrate / Carbohydrate', '60 g'],
      ['davon Zucker / of which sugars', '35 g'],
      ['Ballaststoffe / Fibre', '2,5 g'],
      ['Eiweiß / Protein', '6,4 g'],
      ['Salz / Salt', '0,30 g'],
    ],
    { x: [0.04, 0.78], y: 0.3, h: 0.018 },
  ),
]);
