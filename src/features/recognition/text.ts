/**
 * Small text helpers for OCR output: whitespace, look-alike characters in numbers, decimal
 * commas, words hyphenated across lines, and accent-insensitive matching.
 */

/** Unicode-normalise, unify dashes/quotes and collapse whitespace. */
export function cleanText(text: string): string {
  return nfc(text)
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u00A0\u2009\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lower-case and fold accents so "Nährwerte", "Nahrwerte" and "NÄHRWERTE" compare equal, and
 * "ß" matches "ss". Use for keyword tests only, never for text shown to the user.
 */
export function fold(text: string): string {
  return nfc(text)
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[äàáâã]/g, 'a')
    .replace(/[ëèéê]/g, 'e')
    .replace(/[ïìíî]/g, 'i')
    .replace(/[öòóôõ]/g, 'o')
    .replace(/[üùúû]/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/ñ/g, 'n');
}

/**
 * Like fold, but keeps every character position (ß becomes "s"), so an index found in the folded
 * text can cut the original text.
 */
export function foldKeepLength(text: string): string {
  const out = fold(text.replace(/ß/g, 's'));
  return out.length === text.length ? out : text.toLowerCase();
}

/** Compose "a" + combining diaeresis into "ä" (some OCR engines return decomposed text). */
function nfc(text: string): string {
  return typeof text.normalize === 'function' ? text.normalize('NFC') : text;
}

const UNIT_AFTER_NUMBER = /^(.+?)(kcal|kj|mg|kg|ml|cl|g|l|%)?$/i;
const NUMERIC_LOOKALIKE = /^[0-9OoIl|]+(?:[.,][0-9OoIl|]+)?$/;

/**
 * Fix letters OCR reads in place of digits inside number tokens: "O,5g" → "0,5g",
 * "1O46" → "1046", "l2,5" → "12,5". Only tokens that already contain a real digit and nothing
 * but digits, look-alikes and one separator are touched, so words stay as they are.
 */
export function fixNumericNoise(text: string): string {
  return text
    .split(' ')
    .map((token) => {
      // "1,5I" is almost always 1,5 l (litre) with a capital I.
      if (/^\d+(?:[.,]\d+)?I$/.test(token)) return `${token.slice(0, -1)}l`;
      const lead = /^[<>(]?/.exec(token)![0];
      const rest = token.slice(lead.length);
      const trail = /[),.;:]?$/.exec(rest)![0];
      const core = trail ? rest.slice(0, -trail.length) : rest;
      const match = UNIT_AFTER_NUMBER.exec(core);
      if (!match) return token;
      const [, numberPart, unit = ''] = match;
      if (!/\d/.test(numberPart!) || !NUMERIC_LOOKALIKE.test(numberPart!)) return token;
      if (/^[0-9.,]+$/.test(numberPart!)) return token;
      const fixed = numberPart!.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
      return `${lead}${fixed}${unit}${trail}`;
    })
    .join(' ');
}

/** "1,5" → 1.5, "1.046,5" → 1046.5, "0.5" → 0.5. Null when it isn't a number. */
export function parseDecimal(text: string): number | null {
  let t = text.trim().replace(/\s/g, '');
  if (!/^\d+(?:[.,]\d+)*$/.test(t)) return null;
  const separators = t.match(/[.,]/g) ?? [];
  if (separators.length > 1) {
    // Thousands separators plus a decimal one: keep only the last as the decimal point.
    const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
    t = t.slice(0, last).replace(/[.,]/g, '') + '.' + t.slice(last + 1);
  } else {
    t = t.replace(',', '.');
  }
  const value = Number(t);
  return Number.isFinite(value) ? value : null;
}

const SMALL_WORDS = new Set(['und', 'mit', 'ohne', 'von', 'in', 'aus', 'and', 'with', 'of']);

/**
 * Packs often print names in capitals ("SPAGHETTI"). Turn shouted words into title case and leave
 * mixed-case words (brand styling like "McVit") and short codes ("UHT", "XL") alone.
 */
export function titleCaseShouting(text: string): string {
  return text
    .split(' ')
    .map((word, index) => {
      const letters = word.replace(/[^A-Za-zÄÖÜäöüß]/g, '');
      const lower = word.toLowerCase();
      if (letters !== letters.toUpperCase()) return word;
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      if (letters.length < 4 && letters.toUpperCase() !== 'BIO') return word;
      return lower.replace(/^([^a-zäöüß]*)([a-zäöüß])/, (_, pre: string, first: string) => {
        return pre + first.toUpperCase();
      });
    })
    .join(' ');
}

/**
 * Join lines of running text (an ingredients list). A word split with a hyphen at the end of a
 * line is rejoined ("Weizen-" + "grieß" → "Weizengrieß"), but "Weizen-" + "und Roggenmehl"
 * keeps its hyphen.
 */
export function joinWrapped(lines: string[]): string {
  let out = '';
  for (const raw of lines) {
    const line = cleanText(raw);
    if (!line) continue;
    if (!out) {
      out = line;
      continue;
    }
    const nextWord = line.split(' ')[0] ?? '';
    if (/[A-Za-zÄÖÜäöüß]-$/.test(out)) {
      if (/^(und|oder|and|or|bzw\.?)$/i.test(nextWord)) out = `${out} ${line}`;
      else if (/^[a-zäöüß]/.test(line)) out = `${out.slice(0, -1)}${line}`;
      else out = `${out}${line}`; // "Vollkorn-" + "Weizenmehl": keep the hyphen, no space
    } else {
      out = `${out} ${line}`;
    }
  }
  return cleanText(out);
}

/** Similarity of two short strings (Dice coefficient over letter pairs), 0..1. */
export function similarity(a: string, b: string): number {
  const pairs = (s: string) => {
    const t = fold(s).replace(/[^a-z0-9]/g, '');
    const out: string[] = [];
    for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
    return out;
  };
  const pa = pairs(a);
  const pb = pairs(b);
  if (!pa.length || !pb.length) return fold(a) === fold(b) ? 1 : 0;
  const counts = new Map<string, number>();
  for (const p of pa) counts.set(p, (counts.get(p) ?? 0) + 1);
  let hits = 0;
  for (const p of pb) {
    const n = counts.get(p) ?? 0;
    if (n > 0) {
      hits++;
      counts.set(p, n - 1);
    }
  }
  return (2 * hits) / (pa.length + pb.length);
}
