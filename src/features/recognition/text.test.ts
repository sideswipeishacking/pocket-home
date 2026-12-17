import { checksumValid, gs1CheckDigitValid, upcEToUpcA } from './barcodes';
import {
  cleanText,
  fixNumericNoise,
  fold,
  joinWrapped,
  parseDecimal,
  similarity,
  titleCaseShouting,
} from './text';

describe('text helpers', () => {
  it('folds umlauts, ß and accents for matching', () => {
    expect(fold('Eiweiß GRIESS Ingrédients Nährwerte')).toBe(
      'eiweiss griess ingredients nahrwerte',
    );
  });

  it('cleans dashes, quotes and spacing', () => {
    expect(cleanText('  Rote–Bete   „Saft“ ')).toBe('Rote-Bete "Saft"');
  });

  it('fixes digit look-alikes only inside numbers', () => {
    expect(fixNumericNoise('Fett O,5g')).toBe('Fett 0,5g');
    expect(fixNumericNoise('Eiweiss l3 g')).toBe('Eiweiss 13 g');
    expect(fixNumericNoise('1O46 kJ')).toBe('1046 kJ');
    expect(fixNumericNoise('Inhalt 1,5I')).toBe('Inhalt 1,5l');
    // Words stay words.
    expect(fixNumericNoise('Oliven Ol lI')).toBe('Oliven Ol lI');
  });

  it('parses decimal commas, points and thousands', () => {
    expect(parseDecimal('0,5')).toBe(0.5);
    expect(parseDecimal('0.5')).toBe(0.5);
    expect(parseDecimal('1.046,5')).toBe(1046.5);
    expect(parseDecimal('12')).toBe(12);
    expect(parseDecimal('abc')).toBeNull();
  });

  it('rejoins words hyphenated at line ends, keeps real hyphens', () => {
    expect(joinWrapped(['Zutaten: Weizen-', 'grieß, Salz'])).toBe('Zutaten: Weizengrieß, Salz');
    expect(joinWrapped(['Weizen-', 'und Roggenmehl'])).toBe('Weizen- und Roggenmehl');
    expect(joinWrapped(['Vollkorn-', 'Weizenmehl'])).toBe('Vollkorn-Weizenmehl');
    expect(joinWrapped(['Zucker,', 'Salz'])).toBe('Zucker, Salz');
  });

  it('turns shouted names into title case and leaves styled ones alone', () => {
    expect(titleCaseShouting('SPAGHETTI MIT TOMATEN')).toBe('Spaghetti mit Tomaten');
    expect(titleCaseShouting('BIO Vollmilch UHT')).toBe('Bio Vollmilch UHT');
    expect(titleCaseShouting('McVit Kekse')).toBe('McVit Kekse');
  });

  it('scores similar strings', () => {
    expect(similarity('Vollmilch', 'VOLLMILCH')).toBe(1);
    expect(similarity('Vollmilch', 'Spaghetti')).toBeLessThan(0.2);
  });
});

describe('barcode check digits', () => {
  it('accepts valid GS1 codes and rejects misreads', () => {
    expect(gs1CheckDigitValid('4006381333931')).toBe(true);
    expect(gs1CheckDigitValid('4006381333932')).toBe(false);
    expect(gs1CheckDigitValid('96385074')).toBe(true);
    expect(gs1CheckDigitValid('036000291452')).toBe(true);
    expect(gs1CheckDigitValid('10012345678902')).toBe(true);
    expect(gs1CheckDigitValid('12ab')).toBe(false);
  });

  it('expands UPC-E to UPC-A', () => {
    expect(upcEToUpcA('01234565')).toBe('012345000065');
    expect(upcEToUpcA('11234565')).toBe('112345000065');
    expect(upcEToUpcA('21234565')).toBeNull();
  });

  it('checks per symbology', () => {
    expect(checksumValid('ean13', '4006381333931')).toBe(true);
    expect(checksumValid('ean13', '400638133393')).toBe(false);
    expect(checksumValid('ean8', '96385074')).toBe(true);
    expect(checksumValid('upc_a', '036000291452')).toBe(true);
    expect(checksumValid('upc_e', '01234565')).toBe(true);
    expect(checksumValid('upc_e', '01234566')).toBe(false);
    expect(checksumValid('itf', '10012345678902')).toBe(true);
    expect(checksumValid('itf', '123456')).toBeNull();
    expect(checksumValid('code128', 'ABC-123')).toBeNull();
  });
});
