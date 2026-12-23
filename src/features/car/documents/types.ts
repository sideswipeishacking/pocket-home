/**
 * What the car-document readers found on a photo. Every field is a candidate the user confirms on
 * the review screen; a field the reader wasn't sure of is left out rather than guessed.
 */

export type CarDocKind =
  'registration' | 'inspection' | 'service' | 'insurance' | 'quote' | 'other';

export type Fuel =
  | 'petrol'
  | 'diesel'
  | 'electric'
  | 'hybrid'
  | 'plugin_hybrid'
  | 'lpg'
  | 'cng'
  | 'hydrogen'
  | 'other';

/** A value and the OCR line text it came from (shown on the review screen). */
export type Found<T> = { value: T; line: string };

/** Zulassungsbescheinigung Teil I (Zulassungsschein). */
export type RegistrationFields = {
  /** Normalised like "W-12345A" / "GU-123AB" / "S-ABC12". */
  plate?: Found<string>;
  /** 'YYYY-MM-DD' (field B). */
  firstRegistration?: Found<string>;
  /** D.1, e.g. "VW", "Skoda". */
  make?: Found<string>;
  /** D.3 Handelsbezeichnung, e.g. "Golf". */
  model?: Found<string>;
  /** E, 17 characters, A-Z0-9 without I O Q. */
  vin?: Found<string>;
  /** J, e.g. "M1", "N1", "L3e". */
  category?: Found<string>;
  /** P.1 Hubraum in cm³. */
  engineCc?: Found<number>;
  /** P.2 Nennleistung in kW. */
  powerKw?: Found<number>;
  /** P.3 Kraftstoff/Antriebsart. */
  fuel?: Found<Fuel>;
  /** R Farbe, the word as written, lower-cased. */
  colour?: Found<string>;
  /** Names and addresses (C.1.x) are never read: privacy. */
  keeper?: never;
};

/** §57a Gutachten ("Pickerl" report). */
export type InspectionFields = {
  /** 'YYYY-MM-DD'. */
  inspectedOn?: Found<string>;
  odometerKm?: Found<number>;
  /** 'YYYY-MM': the month punched on the new sticker / "nächste Begutachtung". */
  nextDueMonth?: Found<string>;
  plate?: Found<string>;
  vin?: Found<string>;
  /** False when the car did not pass (schwere Mängel, Gefahr im Verzug, "entspricht nicht"). */
  passed?: Found<boolean>;
};

/** Workshop invoice (Rechnung) or quote (Kostenvoranschlag). */
export type ServiceFields = {
  /** Invoice date 'YYYY-MM-DD'. */
  date?: Found<string>;
  odometerKm?: Found<number>;
  /** Gross total; never the net amount or the VAT line. */
  totalCents?: Found<number>;
  /** Business name from the letterhead. */
  workshop?: Found<string>;
  /** 'YYYY-MM-DD', or 'YYYY-MM' when only month/year is given. */
  nextServiceDate?: Found<string>;
  nextServiceKm?: Found<number>;
  plate?: Found<string>;
  /** True for Kostenvoranschlag / Angebot / KVA, false for a Rechnung. */
  isQuote?: Found<boolean>;
};

/** Kfz-Haftpflicht/Kasko policy (Polizze) or premium notice. */
export type InsuranceFields = {
  /** Canonical display name of a known Austrian insurer. */
  insurer?: Found<string>;
  policyNo?: Found<string>;
  /** Versicherungsbeginn 'YYYY-MM-DD'. */
  startDate?: Found<string>;
  /** Hauptfälligkeit 'YYYY-MM-DD'. */
  mainDueDate?: Found<string>;
  premiumCents?: Found<number>;
  premiumPeriod?: Found<'year' | 'half' | 'quarter' | 'month'>;
  hasKasko?: Found<boolean>;
  plate?: Found<string>;
};
