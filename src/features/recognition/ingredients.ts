/**
 * The ingredients list: from "Zutaten:" / "Ingredients:" up to the next section ("Kann Spuren",
 * "Allergene", "Nährwerte", "Mindestens haltbar", "Hergestellt", …), following the paragraph down
 * its column and rejoining words hyphenated across lines.
 */
import { medianHeight, placeLines, type PlacedLine } from './geometry';
import { cleanText, fold, foldKeepLength, joinWrapped } from './text';
import type { OcrResult } from './types';

export type IngredientsRead = { text: string; confidence: number; language: 'de' | 'en' | 'other' };

/** Headings in order of preference (German first: these are mostly Austrian packs). */
const HEADS: { pattern: RegExp; language: IngredientsRead['language'] }[] = [
  { pattern: /\bzutat(?:en)?\s*[:.]?/i, language: 'de' },
  { pattern: /\b(?:inhaltsstoffe|zusammensetzung)\s*[:.]?/i, language: 'de' },
  { pattern: /\bingredients?\s*[:.]?/i, language: 'en' },
  {
    pattern: /\b(?:ingr[ée]dients|ingredienti|ingredi[eë]nten|sk[łl]adniki|sastojci)\s*[:.]?/i,
    language: 'other',
  },
];

/** Where the ingredients list ends (searched in folded text). */
const SECTION_END =
  /kann (auch )?spuren|kann .{0,40}enthalten|spuren von|allergen|allergiehinweis|nahrwert|durchschnittliche|mindestens haltbar|zu verbrauchen|hergestellt|vertrieb|nettof|fullmenge|nettogewicht|aufbewahr|lagerung|kuhl lagern|trocken lagern|nach dem offnen|zubereitung|may contain|nutrition|best before|store in|produced|packed|ursprung|herkunftsland|e-mail|www\.|(?:^|\s)tel\.|zutaten\s*:|ingredients?\s*:|ingredients\s|ingredienti|ingrediens|ingredienten|inhaltsstoffe\s*:|(?:^|\s)(achtung|gefahr|warnung|sicherheitshinweis|dosierung|anwendung|gebrauchsanweisung|erste hilfe)\b/;

export function readIngredients(ocr: OcrResult | null): IngredientsRead | null {
  if (!ocr) return null;
  const placed = placeLines(ocr).sort((a, b) => a.centerY - b.centerY || a.left - b.left);
  if (!placed.length) return null;

  for (const head of HEADS) {
    const anchorIndex = placed.findIndex((p) => head.pattern.test(p.text));
    if (anchorIndex < 0) continue;
    const read = followParagraph(placed, anchorIndex, head.pattern);
    if (read) return { ...read, language: head.language };
  }
  return null;
}

function followParagraph(
  placed: PlacedLine[],
  anchorIndex: number,
  head: RegExp,
): Omit<IngredientsRead, 'language'> | null {
  const anchor = placed[anchorIndex]!;
  const h = Math.max(1, medianHeight(placed));
  const parts: string[] = [];
  const used: PlacedLine[] = [anchor];

  const match = head.exec(anchor.text)!;
  parts.push(anchor.text.slice(match.index + match[0].length));

  // Text continuing the heading's row (a separate OCR line close to its right). Text further
  // right is another column.
  const sameRow: PlacedLine[] = [];
  let rowRight = anchor.right;
  const rightOfAnchor = placed
    .filter(
      (p) =>
        p !== anchor &&
        p.left > anchor.left &&
        Math.abs(p.centerY - anchor.centerY) < Math.min(p.height, anchor.height) * 0.5,
    )
    .sort((a, b) => a.left - b.left);
  for (const p of rightOfAnchor) {
    if (p.left - rowRight > 2 * Math.max(p.height, anchor.height)) break;
    sameRow.push(p);
    parts.push(p.text);
    used.push(p);
    rowRight = p.right;
  }

  let blockLeft = anchor.left;
  let blockRight = Math.max(anchor.right, ...sameRow.map((p) => p.right));
  let lastBottom = anchor.centerY + anchor.height / 2;
  const block = anchor.line.block;

  for (let i = anchorIndex + 1; i < placed.length; i++) {
    const p = placed[i]!;
    if (used.includes(p)) continue;
    const top = p.centerY - p.height / 2;
    if (top - lastBottom > 1.6 * h) break; // paragraph ended
    const sameBlock = block != null && p.line.block === block;
    const overlap = Math.min(blockRight, p.right) - Math.max(blockLeft, p.left);
    const narrower = Math.min(blockRight - blockLeft, p.right - p.left);
    const inColumn =
      sameBlock || Math.abs(p.left - blockLeft) < 2.5 * h || overlap > 0.5 * Math.max(1, narrower);
    if (!inColumn) continue; // another column at the same height
    if (Math.abs(p.height - h) > 1.5 * h) break; // a heading or big print, not the list
    parts.push(p.text);
    used.push(p);
    lastBottom = Math.max(lastBottom, p.centerY + p.height / 2);
    blockLeft = Math.min(blockLeft, p.left);
    blockRight = Math.max(blockRight, p.right);
    if (SECTION_END.test(fold(p.text))) break;
  }

  let text = joinWrapped(parts);
  const end = SECTION_END.exec(foldKeepLength(text));
  if (end && end.index > 0) text = text.slice(0, end.index);
  text = cleanText(text)
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/[\s,;:.-]+$/, '')
    .replace(/^[\s,;:.-]+/, '');
  if (text.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length < 3) return null;
  const confidence = used.reduce((s, p) => s + p.confidence, 0) / used.length;
  return { text, confidence: Math.round(confidence * 0.9 * 100) / 100 };
}
