/**
 * Every document below is a made-up example: invented businesses, fake plates and fake VINs
 * (e.g. WVWZZZ1KZAW000001), no real people. Names in keeper/customer fields exist only to prove
 * they are never read.
 */
import { column, ocr, shuffle, tilt, table } from '../../recognition/fixtures/build';
import {
  guessDocKind,
  normalisePlate,
  normaliseVin,
  parseDate,
  parseEuroCents,
  parseMonthYear,
  readInspection,
  readInsurance,
  readRegistration,
  readService,
  validVin,
} from './index';
import { fuelFrom } from './registration';

/** A made-up document: one OCR line per entry, stacked down the page. */
function doc(lines: string[]) {
  return ocr(column(lines, { x: 0.06, y: 0.03, h: 0.016 }));
}

/** A made-up two-column document: cells at the given x positions, slightly uneven like a photo. */
function grid(rows: string[][], x: number[]) {
  return ocr(table(rows, { x, y: 0.04, h: 0.016, jitter: 0.12 }));
}

const values = (fields: object) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, (v as { value: unknown }).value]));

// Made-up Zulassungsschein: two columns, missing dots in codes, "D.3" read as "0.3" with its value
// on the next row, an O read in place of a 0 in the VIN, and a keeper block that must not be read.
const registration = grid(
  [
    ['REPUBLIK ÖSTERREICH', ''],
    ['ZULASSUNGSBESCHEINIGUNG TEIL I', ''],
    ['A W-12345A', 'B 12.03.2019'],
    ['C.1.1 MUSTERFRAU', 'C.1.2 ERIKA'],
    ['C.1.3 BEISPIELGASSE 1, 1010 WIEN', ''],
    ['D1 VOLKSWAGEN', 'D.2 AU'],
    ['0.3', 'J M1'],
    ['GOLF', ''],
    ['E WVWZZZ1KZAW0O0001', ''],
    ['P1 1598', 'P. 2 85'],
    ['P.3 DIESEL', 'R SCHWARZ'],
  ],
  [0.05, 0.5],
);

// Made-up electric car: no P.1, the plate on the line under "A".
const electric = doc([
  'Zulassungsschein',
  'A',
  'G-123AB',
  'B 01.07.2023',
  'D.1 TESLA',
  'D.3 MODEL 3',
  'E 5YJ3E7EB0NF000002',
  'J M1',
  'P.2 208',
  'P.3 ELEKTRO',
  'R WEISS',
]);

describe('readRegistration', () => {
  it('reads a two-column Zulassungsschein with OCR noise', () => {
    expect(values(readRegistration(registration))).toEqual({
      plate: 'W-12345A',
      firstRegistration: '2019-03-12',
      make: 'Volkswagen',
      model: 'Golf',
      vin: 'WVWZZZ1KZAW000001',
      category: 'M1',
      engineCc: 1598,
      powerKw: 85,
      fuel: 'diesel',
      colour: 'schwarz',
    });
  });

  it('keeps the source line and never reads the keeper', () => {
    const fields = readRegistration(registration);
    expect(fields.make?.line).toContain('VOLKSWAGEN');
    expect(fields.model?.line).toContain('GOLF');
    expect(JSON.stringify(fields)).not.toMatch(/MUSTER|ERIKA|BEISPIELGASSE/);
    expect('keeper' in fields).toBe(false);
  });

  it('reads the same photo with lines out of order and tilted', () => {
    expect(values(readRegistration(shuffle(tilt(registration, 2))))).toEqual(
      values(readRegistration(registration)),
    );
  });

  it('reads an electric car without a displacement', () => {
    const fields = readRegistration(electric);
    expect(values(fields)).toEqual({
      plate: 'G-123AB',
      firstRegistration: '2023-07-01',
      make: 'Tesla',
      model: 'Model 3',
      vin: '5YJ3E7EB0NF000002',
      category: 'M1',
      powerKw: 208,
      fuel: 'electric',
      colour: 'weiss',
    });
    expect(fields.engineCc).toBeUndefined();
  });

  it('takes a value from a separate box to the right of its code', () => {
    const photo = ocr([
      { text: 'D.1', x: 0.05, y: 0.2, h: 0.02 },
      { text: 'SKODA', x: 0.16, y: 0.202, h: 0.02 },
      { text: 'P.2', x: 0.5, y: 0.199, h: 0.02 },
      { text: '110', x: 0.61, y: 0.201, h: 0.02 },
      { text: 'P.1', x: 0.05, y: 0.25, h: 0.02 },
      { text: 'P.3 BENZIN', x: 0.5, y: 0.25, h: 0.02 },
      { text: 'E 200 CDI', x: 0.05, y: 0.3, h: 0.02 },
    ]);
    const fields = readRegistration(photo);
    expect(values(fields)).toEqual({ make: 'Skoda', powerKw: 110, fuel: 'petrol' });
  });

  it('reads power from a combined "P.2/P.4" field and hyphenated makes', () => {
    const fields = readRegistration(doc(['D.1 MERCEDES-BENZ', 'P.2/P.4 81/5000']));
    expect(values(fields)).toEqual({ make: 'Mercedes-Benz', powerKw: 81 });
  });

  it('maps fuel wording', () => {
    expect(fuelFrom('BENZIN')).toBe('petrol');
    expect(fuelFrom('Hybrid (Benzin/Elektro)')).toBe('hybrid');
    expect(fuelFrom('BENZIN/ELEKTRO EXTERN AUFLADBAR')).toBe('plugin_hybrid');
    expect(fuelFrom('FLÜSSIGGAS (LPG)')).toBe('lpg');
    expect(fuelFrom('ERDGAS (CNG)')).toBe('cng');
    expect(fuelFrom('WASSERSTOFF')).toBe('hydrogen');
    expect(fuelFrom('UNBEKANNT')).toBeNull();
  });
});

// Made-up §57a report that passed, with a legend line that names every defect category.
const inspectionPassed = doc([
  'Prüfstelle: Beispiel KFZ Technik GmbH',
  'GUTACHTEN',
  'gemäß § 57a Abs. 4 KFG 1967',
  'Kennzeichen: L-1234AB',
  'Fahrzeugidentifizierungsnummer: TMBJJ7NE0K0000003',
  'Kilometerstand: 87.654 km',
  'Begutachtungsdatum: 14.05.2026',
  'LM = leichte Mängel, SM = schwere Mängel, GV = Gefahr im Verzug',
  'Mängel: keine',
  'Das Fahrzeug entspricht den Erfordernissen der Verkehrs- und Betriebssicherheit.',
  'Nächste wiederkehrende Begutachtung: 05/2027',
  'Begutachtungsplakette Nr. 1234567 gelocht: 05/2027',
  'Wien, am 14.05.2026',
]);

// Made-up failed report: labels with their values underneath, the km value in a box to the right.
const inspectionFailed = grid(
  [
    ['Prüfgutachten § 57a KFG', ''],
    ['Kennzeichen', 'Datum der Begutachtung'],
    ['GU-456CD', '02.11.2026'],
    ['Km-Stand', '154 321'],
    ['Schwere Mängel: Bremsanlage, Bremsscheiben vorne verschlissen', ''],
    ['Das Fahrzeug entspricht nicht den Erfordernissen.', ''],
    ['Keine Plakette ausgefolgt.', ''],
  ],
  [0.05, 0.45],
);

describe('readInspection', () => {
  it('reads a passed §57a report', () => {
    expect(values(readInspection(inspectionPassed))).toEqual({
      inspectedOn: '2026-05-14',
      odometerKm: 87654,
      nextDueMonth: '2027-05',
      plate: 'L-1234AB',
      vin: 'TMBJJ7NE0K0000003',
      passed: true,
    });
  });

  it('reads a failed report with values under their labels', () => {
    const fields = readInspection(inspectionFailed);
    expect(values(fields)).toEqual({
      inspectedOn: '2026-11-02',
      odometerKm: 154321,
      plate: 'GU-456CD',
      passed: false,
    });
    expect(fields.passed?.line).toMatch(/Schwere Mängel/);
  });

  it('does not read a bare defect heading or a denial as a failure', () => {
    expect(readInspection(doc(['Schwere Mängel: keine', 'Gutachten'])).passed?.value).toBe(true);
    expect(readInspection(doc(['Schwere Mängel', 'Gutachten'])).passed).toBeUndefined();
  });
});

// Made-up workshop invoice: net, VAT and gross lines, a customer block that must not be read.
const invoice = doc([
  'Autohaus Beispiel GmbH',
  'Musterstraße 12, 8010 Graz',
  'Tel. +43 316 000000',
  'Herrn',
  'Max Muster',
  'Rechnung Nr. 2026-0815',
  'Rechnungsdatum: 18.03.2026',
  'Kennzeichen: G-777XY',
  'Km-Stand: 45.230 km',
  'Pos Bezeichnung Menge Gesamt',
  '1 Ölwechsel inkl. Filter 1 89,90',
  '2 Arbeitszeit 1,5 Std 180,00',
  'Summe netto 269,90',
  'zzgl. 20 % USt 53,98',
  'Gesamtbetrag brutto EUR 323,88',
  'Nächstes Service: 03/2028 oder bei 60.000 km',
  'Zahlbar innerhalb von 14 Tagen ohne Abzug.',
]);

// Made-up quote: amounts in a right-hand column with "€", net and VAT before the total.
const quote = grid(
  [
    ['Reifen & Service Beispiel OG', ''],
    ['KOSTENVORANSCHLAG', ''],
    ['Datum', '05.12.2026'],
    ['Kennzeichen', 'BN-12AB'],
    ['Winterreifen 205/55 R16 (4 Stk.)', '€ 396,00'],
    ['Montage und Wuchten', '€ 64,00'],
    ['Nettobetrag', '€ 383,33'],
    ['USt 20 %', '€ 76,67'],
    ['zu zahlen', '€ 460,00'],
  ],
  [0.05, 0.7],
);

describe('readService', () => {
  it('reads an invoice and picks the gross total', () => {
    const fields = readService(invoice);
    expect(values(fields)).toEqual({
      date: '2026-03-18',
      odometerKm: 45230,
      totalCents: 32388,
      workshop: 'Autohaus Beispiel GmbH',
      nextServiceDate: '2028-03',
      nextServiceKm: 60000,
      plate: 'G-777XY',
      isQuote: false,
    });
    expect(fields.totalCents?.line).toBe('Gesamtbetrag brutto EUR 323,88');
    expect(JSON.stringify(fields)).not.toMatch(/Max Muster/);
  });

  it('reads a quote with amounts to the right of their labels', () => {
    expect(values(readService(quote))).toEqual({
      date: '2026-12-05',
      totalCents: 46000,
      workshop: 'Reifen & Service Beispiel OG',
      plate: 'BN-12AB',
      isQuote: true,
    });
  });

  it('leaves the total out when only net and VAT are printed', () => {
    const fields = readService(doc(['Rechnung', 'Summe netto 100,00', 'USt 20 % 20,00']));
    expect(fields.totalCents).toBeUndefined();
  });

  it('skips a relative distance for the next service', () => {
    const fields = readService(doc(['Rechnung', 'Nächstes Service in 15.000 km']));
    expect(fields.nextServiceKm).toBeUndefined();
  });
});

// Made-up policy: two labels on one line, Hauptfälligkeit without a year, quarterly payment.
const policy = doc([
  'UNIQA Österreich Versicherungen AG',
  'Kfz-Versicherung – Polizze',
  'Polizzennummer: 1234567-89',
  'Kennzeichen: W-98765B',
  'Versicherungsbeginn: 15.06.2025      Hauptfälligkeit: 01.03.',
  'Haftpflicht: Versicherungssumme EUR 10.000.000,00',
  'Teilkasko mit Selbstbehalt EUR 300,00',
  'Zahlungsweise: vierteljährlich',
  'Jahresprämie inkl. Versicherungssteuer 745,60',
  'Prämie vierteljährlich EUR 186,40',
  'Wien, 10.06.2025',
]);

// Made-up premium notice: monthly, no Kasko, policy number in digit groups.
const notice = doc([
  'DONAU Versicherung AG',
  'Prämienvorschreibung',
  'Vertragsnummer 55 123 456',
  'Kasko: nein',
  'Zahlungsweise: monatlich',
  'zu zahlen: € 52,30',
]);

describe('readInsurance', () => {
  it('reads a policy with a quarterly premium', () => {
    expect(values(readInsurance(policy))).toEqual({
      insurer: 'UNIQA',
      policyNo: '1234567-89',
      startDate: '2025-06-15',
      mainDueDate: '2026-03-01',
      premiumCents: 18640,
      premiumPeriod: 'quarter',
      hasKasko: true,
      plate: 'W-98765B',
    });
  });

  it('reads a monthly notice without Kasko', () => {
    expect(values(readInsurance(notice))).toEqual({
      insurer: 'DONAU Versicherung',
      policyNo: '55 123 456',
      premiumCents: 5230,
      premiumPeriod: 'month',
      hasKasko: false,
    });
  });

  it('leaves the Hauptfälligkeit out when no year can be known', () => {
    expect(readInsurance(doc(['Polizze', 'Hauptfälligkeit: 01.03.'])).mainDueDate).toBeUndefined();
  });
});

// A made-up page with nothing car-related on it.
const unrelated = doc(['Liebe Grüße aus dem Urlaub', 'Das Wetter ist schön', 'Bis bald!']);

describe('guessDocKind', () => {
  it('tells the documents apart', () => {
    expect(guessDocKind(registration)).toBe('registration');
    expect(guessDocKind(electric)).toBe('registration');
    expect(guessDocKind(inspectionPassed)).toBe('inspection');
    expect(guessDocKind(inspectionFailed)).toBe('inspection');
    expect(guessDocKind(invoice)).toBe('service');
    expect(guessDocKind(quote)).toBe('quote');
    expect(guessDocKind(policy)).toBe('insurance');
    expect(guessDocKind(notice)).toBe('insurance');
    expect(guessDocKind(unrelated)).toBe('other');
  });

  it('finds no fields on an unrelated page', () => {
    expect(readRegistration(unrelated)).toEqual({});
    expect(readInspection(unrelated)).toEqual({});
    expect(readService(unrelated)).toEqual({});
    expect(readInsurance(unrelated)).toEqual({});
  });
});

describe('normalisePlate', () => {
  it.each([
    ['W 12345 A', 'W-12345A'],
    ['W-12345 A', 'W-12345A'],
    ['W12345A', 'W-12345A'],
    ['gu-123ab', 'GU-123AB'],
    ['GU123AB', 'GU-123AB'],
    ['S-ABC12', 'S-ABC12'],
    ['W-HAPPY1', 'W-HAPPY1'],
    ['WHAPPY1', 'W-HAPPY1'],
    ['MD·12AB', 'MD-12AB'],
    ['AM-123AB', 'AM-123AB'],
  ])('%s → %s', (input, expected) => {
    expect(normalisePlate(input)).toBe(expected);
  });

  it.each(['XY-123AB', 'W-ABCDEF', 'W-1234567', 'W-12A34', 'SLABC1', '12.03.2019', '', 'Golf'])(
    'rejects %p',
    (input) => {
      expect(normalisePlate(input)).toBeNull();
    },
  );
});

describe('VINs', () => {
  it('validates', () => {
    expect(validVin('WVWZZZ1KZAW000001')).toBe(true);
    expect(validVin('wvwzzz1kzaw000001')).toBe(true);
    expect(validVin('WVWZZZ1KZAW00000')).toBe(false);
    expect(validVin('WVWZZZ1KZAWO00001')).toBe(false);
    expect(validVin('ABCDEFGHJKLMNPRST')).toBe(false);
  });

  it('fixes O, Q and I read in place of digits', () => {
    expect(normaliseVin('WVWZZZ1KZAW0O0001')).toBe('WVWZZZ1KZAW000001');
    expect(normaliseVin('WVWZZZ 1KZ AW000001')).toBe('WVWZZZ1KZAW000001');
    expect(normaliseVin('FAHRZEUGIDENTNUMM')).toBeNull();
  });
});

describe('parseEuroCents', () => {
  it.each([
    ['1.234,56', 123456],
    ['€ 89,90', 8990],
    ['89,90 €', 8990],
    ['EUR 1234.56', 123456],
    ['1 234,56', 123456],
    ['€ 89,-', 8900],
    ['€ 1.234', 123400],
    ['EUR 450', 45000],
    ['1O,50', 1050],
  ])('%s → %d', (input, expected) => {
    expect(parseEuroCents(input)).toBe(expected);
  });

  it.each(['1.234', '1234', '12,5', 'abc', ''])('rejects %p', (input) => {
    expect(parseEuroCents(input)).toBeNull();
  });
});

describe('parseDate', () => {
  it.each([
    ['12.03.2019', '2019-03-12'],
    ['12.3.19', '2019-03-12'],
    ['2019-03-12', '2019-03-12'],
    ['1.1.70', '1970-01-01'],
    ['29.2.24', '2024-02-29'],
    ['12. März 2019', '2019-03-12'],
    ['12.03.2019.', '2019-03-12'],
  ])('%s → %s', (input, expected) => {
    expect(parseDate(input)).toBe(expected);
  });

  it.each(['31.02.2020', '12.03.', 'Rechnung 12.03.2019', '2019-13-01', '03/2028'])(
    'rejects %p',
    (input) => {
      expect(parseDate(input)).toBeNull();
    },
  );
});

describe('parseMonthYear', () => {
  it.each([
    ['03/2028', '2028-03'],
    ['3/28', '2028-03'],
    ['03.2028', '2028-03'],
    ['März 2028', '2028-03'],
    ['Mai 27', '2027-05'],
    ['2028-03', '2028-03'],
  ])('%s → %s', (input, expected) => {
    expect(parseMonthYear(input)).toBe(expected);
  });

  it.each(['13/2028', '12.03.2028', '60.000', 'März'])('rejects %p', (input) => {
    expect(parseMonthYear(input)).toBeNull();
  });
});
