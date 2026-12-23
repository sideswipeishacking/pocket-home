/**
 * Which kind of car document a photo shows, from keyword scores. 'other' when nothing scores
 * enough; a workshop paper that calls itself a Kostenvoranschlag or Angebot is a 'quote'.
 */
import type { OcrResult } from '../../recognition/types';
import { docRows } from './layout';
import { fieldCodes } from './registration';
import type { CarDocKind } from './types';

type Weights = [RegExp, number][];

const REGISTRATION: Weights = [
  [/zulassungsbescheinigung/, 3],
  [/zulassungsschein/, 3],
  [/teil\s+i\b/, 1],
  [/erstzulassung/, 1],
  [/identifizierungsnummer/, 1],
];
const INSPECTION: Weights = [
  [/gutachten/, 3],
  [/§\s*57\s?a\b/, 2],
  [/\b57\s?a\b/, 1],
  [/begutachtung/, 1],
  [/plakette/, 1],
  [/wiederkehrende/, 1],
  [/pickerl/, 1],
  [/prufstelle|begutachtungsstelle/, 1],
  [/mangel/, 1],
];
const SERVICE: Weights = [
  [/\brechnung\b|rechnungsnummer|rechnungsdatum/, 3],
  [/\bust\b|mwst|netto|brutto|gesamtbetrag|zu zahlen/, 2],
  [/arbeitszeit|arbeitswert|\blohn\b/, 2],
  [/olwechsel|motorol|olfilter/, 2],
  [/ersatzteil/, 1],
  [/werkstatt|werkstatte/, 1],
  [/\bservice\b/, 1],
  [/km-?\s?stand|kilometerstand/, 1],
  [/inspektion/, 1],
];
const QUOTE: Weights = [
  [/kostenvoranschlag/, 3],
  [/\bangebot\b/, 2],
  [/\bkva\b/, 2],
];
const INSURANCE: Weights = [
  [/polizze/, 3],
  [/hauptfalligkeit/, 3],
  [/versicherung/, 2],
  [/haftpflicht/, 2],
  [/pramie/, 2],
  [/kasko/, 2],
  [/versicherungsnehmer/, 1],
  [/bonus.?malus/, 1],
];

export function guessDocKind(ocr: OcrResult): CarDocKind {
  const rows = docRows(ocr);
  const text = rows.map((r) => r.folded).join('\n');
  const score = (weights: Weights) =>
    weights.reduce((sum, [re, weight]) => sum + (re.test(text) ? weight : 0), 0);

  const codes = fieldCodes(rows).size;
  const quote = score(QUOTE);
  const scores: [CarDocKind, number][] = [
    ['registration', score(REGISTRATION) + (codes >= 2 ? Math.min(4, codes * 0.5) : 0)],
    ['inspection', score(INSPECTION)],
    ['insurance', score(INSURANCE)],
    ['service', score(SERVICE) + quote],
  ];
  const [kind, best] = scores.reduce((a, b) => (b[1] > a[1] ? b : a));
  if (best < 2) return 'other';
  return kind === 'service' && quote >= 2 ? 'quote' : kind;
}
