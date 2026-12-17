/**
 * Brand and product name from the front of the pack. Text size is the main cue: the product
 * name is the biggest print, the brand is a prominent short word near the top (or one the
 * household already knows, or one marked ®/™). shortName is the generic word for what it is
 * ("Vollmilch", "Spaghetti"); fullName keeps brand, name, variant and quantity so later receipts
 * can be matched.
 */
import { placeLines, type PlacedLine } from './geometry';
import { cleanText, fold, similarity, titleCaseShouting } from './text';
import type { OcrResult } from './types';

export type NamesRead = {
  brand: string | null;
  brandConfidence: number;
  shortName: string | null;
  shortNameConfidence: number;
  fullName: string | null;
  fullNameConfidence: number;
};

const words = (list: string) => list.split(' ');

/** Generic product words (folded). Matched as the end of a compound: "Vollmilch" → milch. */
const PRODUCT_WORDS = [
  // dairy
  ...words('milch joghurt jogurt yoghurt topfen quark butter kase sahne obers'),
  ...words('rahm kefir skyr mozzarella frischkase pudding'),
  // pasta, grains, bakery
  ...words('spaghetti spaghettini penne fusilli farfalle tagliatelle linguine lasagne'),
  ...words('makkaroni maccheroni rigatoni tortellini gnocchi nudeln pasta spatzle'),
  ...words('reis mehl griess musli muesli granola cornflakes flakes flocken'),
  ...words('porridge brot toast semmel gebacke kekse keks cracker zwieback'),
  ...words('waffeln knackebrot'),
  // pantry
  ...words('zucker salz pfeffer ol olivenol essig honig marmelade konfiture'),
  ...words('aufstrich tomaten passata ketchup senf mayonnaise sauce sosse pesto'),
  ...words('suppe bruhe linsen bohnen erbsen mais oliven thunfisch apfelmus'),
  ...words('eier tofu hummus chips schokolade riegel bonbons gummibarchen nusse'),
  // drinks
  ...words('kaffee espresso tee kakao saft nektar limonade limo eistee cola'),
  ...words('wasser sirup bier wein smoothie drink getrank'),
  // household and care
  ...words('spulmittel waschmittel weichspuler reiniger entkalker tabs shampoo'),
  ...words('duschgel seife zahnpasta zahncreme deodorant deo spulung toilettenpapier'),
  ...words('kuchenrolle taschentucher mullbeutel schwamme'),
  // English
  ...words('milk yogurt cheese cream rice flour sugar cereal oats juice'),
  ...words('water lemonade coffee chocolate biscuits cookies bread soup beans'),
  ...words('detergent cleaner toothpaste'),
].sort((a, b) => b.length - a.length);

/** Describing words that are part of a name but never a brand on their own. */
const DESCRIPTORS =
  /^(frisch|frische|fein|feine|feiner|zart|zarte|cremig|cremige|knusprig|natur|naturtrub|classic|klassisch|klassik|original|mild|milde|extra|leicht|light|zero|fettarm|hell|dunkel|bio|traditionell|hausgemacht|premium|gold|ganz|ganze|echte|echt|beste|fresh|fine|natural|pure|rein|reine)$/;

/** Lines that are claims, seals or marketing, not part of the name. */
const CLAIM =
  /^(neu|new|bio|organic|vegan|vegetarisch|glutenfrei|gluten free|laktosefrei|lactose free|ohne .*|frei von .*|aktion|vorteilspack|sparpack|gratis|mehr inhalt|qualitat .*|seit \d{4}|since \d{4}|aus osterreich|aus .* osterreich|osterreich|austria|made in .*|[a-z]{2}-(bio|oko)-\d+|(nicht-)?eu-landwirtschaft|.*landwirtschaft|ama gutesiegel|gutesiegel|.*garantiert.*|.*% weniger.*|.*mehr .*%|nutri-score.*|fur (alle|jeden|die) .*|ideal (fur|zum|zur) .*|perfekt (fur|zum|zur) .*|.*empfohlen.*|[a-e]$)$/;

const QUANTITY_ONLY =
  /^(℮\s*)?(\d{1,2}\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(kg|g|ml|cl|l|stk\.?|stuck)\s*(℮|e)?$/;

type Scored = { p: PlacedLine; folded: string; words: string[]; relative: number };

function isNameish(s: Scored): boolean {
  const f = s.folded
    .replace(/[^a-z0-9%,.\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (f.replace(/[^a-z]/g, '').length < 2) return false;
  if (CLAIM.test(f)) return false;
  if (QUANTITY_ONLY.test(f)) return false;
  if (/kcal|kj\b|www\.|\.(at|de|com)\b|mindestens|haltbar|zutaten|ingredients/.test(f))
    return false;
  return true;
}

/** Words that end like a product word but are prices or claims ("Tiefpreis" ends in "reis"). */
const NOT_PRODUCT = /preis$|^gratis$|^aktion/;

function productWord(token: string): string | null {
  const f = fold(token).replace(/[^a-z]/g, '');
  if (f.length < 2 || NOT_PRODUCT.test(f)) return null;
  for (const w of PRODUCT_WORDS) {
    if (f === w) return w;
    if (f.endsWith(w) && f.length > w.length && (w.length >= 4 || w === 'tee')) return w;
  }
  return null;
}

function tidy(text: string): string {
  return titleCaseShouting(cleanText(text.replace(/[®™©]/g, ' ')));
}

export function readNames(
  front: OcrResult | null,
  back: OcrResult | null,
  options: { knownBrands?: string[]; quantityText?: string | null } = {},
): NamesRead {
  const empty: NamesRead = {
    brand: null,
    brandConfidence: 0,
    shortName: null,
    shortNameConfidence: 0,
    fullName: null,
    fullNameConfidence: 0,
  };
  const source = front ?? back;
  if (!source) return empty;
  const sideFactor = front ? 1 : 0.6; // names read from the back are weaker
  const placed = placeLines(source);
  if (!placed.length) return empty;
  const maxHeight = Math.max(...placed.map((p) => p.height));
  const imageHeight = source.height > 0 ? source.height : 1000;

  const scored: Scored[] = placed
    .map((p) => {
      const folded = fold(p.text);
      return {
        p,
        folded,
        words: p.text.split(/[\s/]+/).filter((w) => /[A-Za-zÄÖÜäöüß]/.test(w)),
        relative: p.height / maxHeight,
      };
    })
    .filter(isNameish);
  if (!scored.length) return empty;

  // Brand: a known brand, a ®/™ mark, or a prominent short non-product word near the top.
  let brand: { text: string; line: Scored | null; confidence: number } | null = null;
  const allText = fold([front, back].flatMap((o) => o?.lines.map((l) => l.text) ?? []).join(' '));
  for (const known of options.knownBrands ?? []) {
    const k = fold(known).trim();
    if (k.length < 2) continue;
    const re = new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`);
    if (re.test(allText)) {
      const line = scored.find((s) => s.folded.includes(k)) ?? null;
      brand = { text: known, line, confidence: 0.9 };
      break;
    }
  }
  if (!brand) {
    const marked = scored.find((s) => /[®™]/.test(s.p.text));
    if (marked) {
      const word = marked.p.text.split(/[®™]/)[0]!.trim().split(' ').slice(-2).join(' ');
      if (word.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length >= 2) {
        brand = { text: tidy(word), line: marked, confidence: 0.8 * marked.p.confidence };
      }
    }
  }
  if (!brand && front) {
    // The brand usually sits above the product name (the biggest print), the variant below it.
    const biggest = scored.reduce((a, b) => (b.relative > a.relative ? b : a));
    let best: { s: Scored; score: number } | null = null;
    for (const s of scored) {
      if (s === biggest) continue;
      if (s.words.length > 3 || s.p.text.length > 24) continue;
      if (s.words.some((w) => productWord(w))) continue;
      if (s.words.every((w) => DESCRIPTORS.test(fold(w)))) continue;
      if (/\d/.test(s.p.text)) continue;
      const top = s.p.centerY / imageHeight < 0.4 ? 0.25 : 0;
      const short = s.words.length <= 2 ? 0.3 : 0;
      const place = s.p.centerY < biggest.p.centerY ? 0.3 : -0.4;
      const score = s.relative + top + short + place;
      if (!best || score > best.score) best = { s, score };
    }
    if (best && best.score >= 0.75 && best.s.relative >= 0.3) {
      brand = { text: tidy(best.s.p.text), line: best.s, confidence: 0.55 * best.s.p.confidence };
    }
  }

  // Name: the big print that isn't the brand, in reading order.
  const nameLines = scored
    .filter((s) => s !== brand?.line && s.relative >= 0.45)
    .sort((a, b) => a.p.centerY - b.p.centerY || a.p.left - b.p.left);
  // Variant: smaller print next to the name ("3,5% Fett", "Erdbeere", "No. 5").
  const nameBottom = Math.max(0, ...nameLines.map((s) => s.p.centerY + s.p.height));
  const nameTop = Math.min(imageHeight, ...nameLines.map((s) => s.p.centerY - s.p.height));
  const variants = scored.filter(
    (s) =>
      s !== brand?.line &&
      !nameLines.includes(s) &&
      s.relative >= 0.2 &&
      s.words.length <= 4 &&
      s.p.centerY >= nameTop - 2 * s.p.height &&
      s.p.centerY <= nameBottom + 3 * s.p.height &&
      (/\d+(?:[.,]\d+)?\s*%\s*fett/.test(s.folded) || !/\d/.test(s.p.text)),
  );

  // shortName: the product word in the biggest print, else in any line.
  let shortName: string | null = null;
  let shortConfidence = 0;
  const byHeight = [...nameLines, ...variants, ...scored].sort((a, b) => b.relative - a.relative);
  for (const s of byHeight) {
    const token = s.p.text
      .split(/[\s/,-]+/)
      .map((t) => t.replace(/[^A-Za-zÄÖÜäöüß]/g, ''))
      .filter((t) => productWord(t))
      .sort((a, b) => b.length - a.length)[0];
    if (token) {
      shortName = tidy(token.charAt(0).toUpperCase() + token.slice(1));
      shortConfidence = 0.8 * s.p.confidence * sideFactor;
      break;
    }
  }
  if (!shortName && nameLines.length) {
    const words = nameLines[0]!.words.filter(
      (w) => !DESCRIPTORS.test(fold(w)) && /^[A-Za-zÄÖÜäöüß-]{3,}$/.test(w),
    );
    const last = words[words.length - 1];
    if (last) {
      shortName = tidy(last);
      shortConfidence = 0.45 * nameLines[0]!.p.confidence * sideFactor;
    }
  }

  const parts: string[] = [];
  const push = (text: string | null | undefined) => {
    if (!text) return;
    const t = tidy(text);
    const present = fold(parts.join(' '));
    if (!t || (present && similarity(present, t) > 0.95)) return;
    if (present.includes(fold(t))) return;
    parts.push(t);
  };
  push(brand?.text);
  for (const s of nameLines) {
    // Drop the brand if it is repeated inside the name line.
    const text = brand ? s.p.text.replace(new RegExp(escape(brand.text), 'i'), '') : s.p.text;
    push(text);
  }
  for (const s of variants) push(s.p.text);
  if (!nameLines.length && shortName) push(shortName);
  push(options.quantityText);

  const fullName = parts.length >= 2 || (parts.length === 1 && shortName) ? parts.join(' ') : null;
  const used = [...nameLines, ...(brand?.line ? [brand.line] : [])];
  const meanConf = used.length ? used.reduce((s, x) => s + x.p.confidence, 0) / used.length : 0.5;

  return {
    brand: brand?.text ?? null,
    brandConfidence: round2((brand?.confidence ?? 0) * sideFactor),
    shortName,
    shortNameConfidence: round2(shortConfidence),
    fullName,
    fullNameConfidence: fullName ? round2(0.7 * meanConf * sideFactor) : 0,
  };
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
