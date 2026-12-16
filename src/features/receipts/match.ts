/**
 * Match receipt lines to the household's products. The score is a similarity between the
 * (often abbreviated) receipt text and a product's name and brand, shown to the user as the
 * match confidence. Earlier confirmed matches of the same receipt text win outright.
 */
export type MatchCandidate = { id: string; name: string; brand: string | null; aliases?: string[] };
export type Match = { productId: string; confidence: number } | null;

export const AUTO_ACCEPT = 0.8;
export const SUGGEST = 0.45;

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/\d+[.,]?\d*\s?(%|g|kg|ml|l|stk|st|x)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\b(kg|g|l|ml|stk|st|x|eur)\b/g, ' ')
    .replace(/\b(bio|ja|natuerlich|naturlich|spar|hofer|billa|clever|s budget|aktion)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bigrams(text: string): Map<string, number> {
  const out = new Map<string, number>();
  const s = text.replace(/\s/g, '');
  for (let i = 0; i < s.length - 1; i += 1) {
    const gram = s.slice(i, i + 2);
    out.set(gram, (out.get(gram) ?? 0) + 1);
  }
  return out;
}

function dice(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  let overlap = 0;
  let total = 0;
  A.forEach((n, gram) => {
    overlap += Math.min(n, B.get(gram) ?? 0);
    total += n;
  });
  B.forEach((n) => (total += n));
  return total === 0 ? 0 : (2 * overlap) / total;
}

/** Receipt abbreviations: "VOLLM" matches "vollmilch", "SEMM" matches "semmel". */
function prefixScore(receipt: string, product: string): number {
  const r = receipt.split(' ').filter((t) => t.length >= 3);
  const p = product.split(' ').filter((t) => t.length >= 3);
  if (r.length === 0 || p.length === 0) return 0;
  const hits = p.filter((pt) => r.some((rt) => pt.startsWith(rt) || rt.startsWith(pt))).length;
  return hits / Math.max(p.length, 1);
}

export function similarity(receiptText: string, productText: string): number {
  const r = normalise(receiptText);
  const p = normalise(productText);
  if (!r || !p) return 0;
  if (r === p) return 1;
  return Math.max(dice(r, p), 0.9 * prefixScore(r, p));
}

export function bestMatch(
  receiptText: string,
  candidates: MatchCandidate[],
  learned: Map<string, string> = new Map(),
): Match {
  const known = learned.get(normalise(receiptText));
  if (known && candidates.some((c) => c.id === known))
    return { productId: known, confidence: 0.98 };
  let best: Match = null;
  for (const c of candidates) {
    const texts = [c.name, c.brand ? `${c.brand} ${c.name}` : null, ...(c.aliases ?? [])].filter(
      (t): t is string => !!t,
    );
    const score = Math.max(...texts.map((t) => similarity(receiptText, t)));
    if (!best || score > best.confidence)
      best = { productId: c.id, confidence: Math.round(score * 100) / 100 };
  }
  return best && best.confidence >= SUGGEST ? best : null;
}
