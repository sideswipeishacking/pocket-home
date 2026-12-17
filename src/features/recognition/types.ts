/** A box normalised to 0..1 with a top-left origin, relative to the upright photo. */
export type OcrBox = { x: number; y: number; width: number; height: number };

export type OcrLine = {
  text: string;
  box: OcrBox;
  /** 0..1, or null when the engine gave none. */
  confidence: number | null;
  /** Baseline angle in degrees, clockwise positive; null when unknown. */
  angle: number | null;
  /** Paragraph index from the engine (ML Kit), null when unknown. */
  block: number | null;
};

export type OcrResult = {
  /** Pixel size of the upright photo; used to turn normalised boxes back into real proportions. */
  width: number;
  height: number;
  engine: 'apple-vision' | 'mlkit' | 'fixture';
  lines: OcrLine[];
};

export type BarcodeType = 'ean13' | 'ean8' | 'upc_a' | 'upc_e' | 'code128' | 'itf' | 'other';

export type BarcodeRead = {
  data: string;
  type: BarcodeType;
  box: OcrBox;
  /**
   * EAN/UPC check digit result: true when it adds up, null for symbologies without one we check.
   * Reads with a wrong check digit are dropped by readBarcodes.
   */
  checksumValid: boolean | null;
};

export const NUTRIENT_KEYS = [
  'energy_kcal',
  'energy_kj',
  'fat',
  'saturated_fat',
  'carbs',
  'sugars',
  'fiber',
  'protein',
  'salt',
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
/** Per 100 g or 100 ml (see nutritionBasis). Grams, except energy. */
export type Nutrition = Partial<Record<NutrientKey, number>>;
/** "<0,5 g" is stored as 0.5 with '<'; "Spuren"/"traces" as 0 with 'traces'. */
export type NutrientModifier = '<' | '>' | 'traces';

/** The 14 allergens EU law (Regulation 1169/2011, Annex II) requires on labels. */
export const EU_ALLERGENS = [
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
] as const;
export type Allergen = (typeof EU_ALLERGENS)[number];

export type NetUnit = 'g' | 'ml' | 'pcs';
export type ServingSize = { amount: number; unit: 'g' | 'ml' };

export type DraftField =
  | 'shortName'
  | 'fullName'
  | 'brand'
  | 'netQuantity'
  | 'servingSize'
  | 'ingredients'
  | 'allergens'
  | `nutrition.${NutrientKey}`;

export type FieldSource = 'ocr' | 'model';

/**
 * What the photos said, for the user to confirm once. Nothing here is guessed: a field that
 * wasn't read is null (or absent from `nutrition`) and listed in `missing`.
 */
export type ProductLabelDraft = {
  /** What it is: "Vollmilch", "Spaghetti". */
  shortName: string | null;
  /** Brand + name + variant + quantity, kept to match later receipts. */
  fullName: string | null;
  brand: string | null;
  /** Per unit; for "6 x 1,5 l" this is 1500 (ml) and packCount is 6. */
  netQuantity: number | null;
  netUnit: NetUnit | null;
  packCount: number | null;
  servingSize: ServingSize | null;
  /** Per 100 g or 100 ml; only the values that were read. */
  nutrition: Nutrition;
  nutritionBasis: 'g' | 'ml' | null;
  nutritionModifiers: Partial<Record<NutrientKey, NutrientModifier>>;
  ingredients: string | null;
  /** EU-14 allergens found in the ingredients or an "Allergene:" statement. */
  allergens: Allergen[];
  /** From "Kann Spuren von …" / "May contain …" statements. */
  mayContain: Allergen[];
  /** 'non-food' when the pack looks like a cleaning or care product (no nutrition expected). */
  kind: 'food' | 'non-food' | 'unknown';
  /** 0..1 per field that has a value. */
  confidence: Partial<Record<DraftField, number>>;
  /** Where each value came from: the text reader's rules, or the on-device model. */
  source: Partial<Record<DraftField, FieldSource>>;
  /** Fields that apply to this product but were not read. */
  missing: DraftField[];
  /** Plain-language notes for the confirmation screen ("energy doesn't add up", …). */
  warnings: string[];
  /** The recognised text, front and back, for the confirmation screen and for cross-checks. */
  rawText: { front: string; back: string };
};
