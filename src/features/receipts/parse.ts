/**
 * Turns receipt text the user typed or pasted (for example copied with Live Text or Google Lens
 * from their own photo) into lines. No OCR runs in the app and nothing is guessed: lines that
 * don't parse are kept as text for the user to resolve.
 */
export type ParsedLine = {
  raw: string;
  name: string;
  quantity: number;
  unitPriceCents: number | null;
  totalCents: number;
  kind: 'item' | 'deposit' | 'discount';
};

export type ParsedReceipt = {
  lines: ParsedLine[];
  totalCents: number | null;
  depositCents: number;
  discountCents: number;
  date: string | null;
  /** Lines that had text but no price we could read. */
  skipped: string[];
  /** Sum of items + deposit − discount, to compare with the printed total. */
  computedCents: number;
};

const PRICE_AT_END = /(-?\s?\d{1,5}[.,]\d{2})\s*-?\s*(?:[A-Z]{1,2}|\*)?\s*$/;
const QTY_LINE =
  /^(\d+(?:[.,]\d+)?)\s*(?:stk\.?|st\.?|x)?\s*[x×*]\s*(\d{1,5}[.,]\d{2})(?:\s*(?:eur|€))?\s*$/i;
const WEIGHT_LINE = /^(\d+[.,]\d{1,3})\s*kg\s*[x×*]\s*(\d{1,5}[.,]\d{2})\s*(?:eur|€)?\s*\/\s*kg/i;
const TOTAL = /^(summe|gesamt(?:summe)?|total|zu zahlen|zahlbetrag|betrag)\b/i;
const DEPOSIT = /\b(pfand|leergut|einweg|mehrweg)\b/i;
const DISCOUNT =
  /\b(rabatt|aktion|nachlass|ersparnis|gutschein|coupon|sparen|minus|joker)\b|-\s?\d+\s?%/i;
const NOISE =
  /\b(mwst|ust|steuer|netto|brutto|bar|karte|kreditkarte|bankomat|maestro|visa|mastercard|r[üu]ckgeld|wechselgeld|gegeben|kassa|kasse|filiale|bon|beleg|danke|www\.|tel\.?|uid|atu\d|signatur|zahlung|kartenzahlung|terminal|trace|auth)\b/i;
const DATE = /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/;

export function toCents(text: string): number {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  return Math.round(Number(clean) * 100);
}

export function formatCents(cents: number, currency = 'EUR', locale = 'de-AT'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

function tidyName(text: string): string {
  return text
    .replace(PRICE_AT_END, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[*#]+/g, '')
    .trim();
}

export function parseReceiptText(text: string): ParsedReceipt {
  const rows = text
    .split(/\r?\n/)
    .map((r) => r.replace(/\t/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const lines: ParsedLine[] = [];
  const skipped: string[] = [];
  let totalCents: number | null = null;
  let date: string | null = null;
  let pendingQty: { quantity: number; unit: number } | null = null;

  for (const row of rows) {
    const dateMatch = DATE.exec(row);
    if (dateMatch && !date) {
      const [, d, m, y] = dateMatch;
      const year = y!.length === 2 ? `20${y}` : y!;
      date = `${year}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
    }

    const qty = QTY_LINE.exec(row) ?? WEIGHT_LINE.exec(row);
    if (qty) {
      const quantity = Number(qty[1]!.replace(',', '.'));
      const unit = toCents(qty[2]!);
      const previous = lines[lines.length - 1];
      // "2 x 0,99" after an item whose total is 1,98 belongs to it; otherwise to the next item.
      if (
        previous &&
        previous.kind === 'item' &&
        previous.quantity === 1 &&
        Math.abs(previous.totalCents - Math.round(quantity * unit)) <= 1
      ) {
        previous.quantity = quantity;
        previous.unitPriceCents = unit;
        previous.raw = `${previous.raw}\n${row}`;
      } else {
        pendingQty = { quantity, unit };
      }
      continue;
    }

    const price = PRICE_AT_END.exec(row);
    if (TOTAL.test(row)) {
      if (price) totalCents = toCents(price[1]!);
      continue;
    }
    if (!price) {
      if (!NOISE.test(row) && !DATE.test(row) && /[a-zäöü]{3,}/i.test(row)) skipped.push(row);
      continue;
    }
    if (NOISE.test(row)) continue;

    const cents = toCents(price[1]!);
    const name = tidyName(row);
    if (!name) continue;
    let kind: ParsedLine['kind'] = 'item';
    if (DEPOSIT.test(row)) kind = 'deposit';
    else if (cents < 0 || DISCOUNT.test(row)) kind = 'discount';

    const line: ParsedLine = {
      raw: row,
      name,
      quantity: 1,
      unitPriceCents: kind === 'item' ? cents : null,
      totalCents: kind === 'discount' ? -Math.abs(cents) : cents,
      kind,
    };
    if (
      pendingQty &&
      kind === 'item' &&
      Math.abs(cents - Math.round(pendingQty.quantity * pendingQty.unit)) <= 1
    ) {
      line.quantity = pendingQty.quantity;
      line.unitPriceCents = pendingQty.unit;
    }
    pendingQty = null;
    lines.push(line);
  }

  const sum = (kind: ParsedLine['kind']) =>
    lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.totalCents, 0);
  const depositCents = sum('deposit');
  const discountCents = -sum('discount');
  const computedCents = sum('item') + depositCents - discountCents;
  return { lines, totalCents, depositCents, discountCents, date, skipped, computedCents };
}
