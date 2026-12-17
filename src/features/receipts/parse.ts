/**
 * Turns receipt text into lines. The text comes from the phone's own text reader (see
 * receiptTextFromOcr in src/features/recognition) or was typed/pasted by the user, always from
 * their own receipt. Nothing is guessed: rows that don't parse are kept as text for the user to
 * resolve, and lines the parser isn't sure of are flagged `needsReview` with a reason.
 *
 * Handles the usual Austrian layouts (Hofer, Spar, Billa, Lidl and similar): "2 x 1,29" quantity
 * rows before or after the item or on the item's own row, "1,29 x 2", "0,456 kg x 2,99 EUR/kg"
 * weight rows (with or without the line total), Pfand/Leergut, Rabatt rows, bare "-0,50" and
 * "0,50-" discounts, tax-class letters after prices, SUMME / Summe EUR / ZU ZAHLEN totals (also
 * when the amount is on the next row), and common OCR slips ("O,99", "l,49", "1, 29").
 */
export type ParsedLine = {
  raw: string;
  name: string;
  quantity: number;
  unitPriceCents: number | null;
  totalCents: number;
  kind: 'item' | 'deposit' | 'discount';
  /** True when the parser isn't sure about this line; the user should check it. */
  needsReview: boolean;
  reviewReason: string | null;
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
  /** Whether computedCents matches the printed total (null when no total was read). */
  balanced: boolean | null;
};

const LETTER = 'A-Za-zÄÖÜäöüß';
/** Currency and tax-class marks printed after a price: "1,49 A", "1,49 EUR B", "1,49 *". */
const TAX = String.raw`(?:€|EUR|eur)?\s*(?:[A-Z]{1,2}\*?|\*[A-Z]?)?`;
/** A price, with an optional trailing minus ("0,50-"). Groups: amount, trailing minus. */
const PRICE = String.raw`(-?\s?\d{1,5}[.,]\d{2})\s*(-?)`;
const PRICE_AT_END = new RegExp(String.raw`${PRICE}\s*${TAX}\s*$`);
const NAME = String.raw`(?:(.*?[${LETTER}].*?)\s+)?`;
const END_TOTAL = String.raw`(?:\s+${PRICE}\s*${TAX})?\s*$`;
/**
 * "2 x 0,99", "Semmel 3 x 0,35 1,05 A", "0,456 kg x 2,99 EUR/kg 1,36".
 * Groups: name, quantity, kg, unit price, total, total's trailing minus.
 */
const COUNT_FIRST = new RegExp(
  String.raw`^${NAME}(\d{1,4}(?:[.,]\d{1,3})?)\s*(kg)?\s*(?:stk\.?|st\.?)?\s*[x×*à]\s*(\d{1,5}[.,]\d{2})\s*(?:eur|€)?\s*(?:\/\s*(?:kg|stk?\.?))?${END_TOTAL}`,
  'i',
);
/** "Joghurt 0,59 x 2 1,18 A". Groups: name, unit price, quantity, total, trailing minus. */
const PRICE_FIRST = new RegExp(
  String.raw`^${NAME}(\d{1,5}[.,]\d{2})\s*(?:eur|€)?\s*[x×*]\s*(\d{1,3})(?![\d.,])${END_TOTAL}`,
  'i',
);
/** "2 x Semmel 0,70". */
const PREFIX_QTY = new RegExp(
  String.raw`^(\d{1,3})\s*(?:stk\.?|st\.?)?\s*[x×]\s+(?=[${LETTER}])`,
  'i',
);
const TOTAL = /^(zu zahlen|zahlbetrag|summe|gesamt(?:summe|betrag)?|endsumme|total|betrag)\b/i;
const SUBTOTAL = /^(zwischensumme|zw\.?\s*summe|subtotal)\b/i;
const DEPOSIT = /\b(pfand|leergut|einweg|mehrweg)/i;
/** Discount words that mean a discount even when the amount was printed without a minus. */
const DISCOUNT =
  /\b(rabatt|nachlass|ersparnis|gutschein|coupon|preisvorteil|abzug|joker)\b|-\s?\d+\s?%/i;
/** Promotion words: a discount only when the amount is negative. */
const PROMOTION = /\b(aktion|sparen|minus|vorteil)\b/i;
const NOISE =
  /\b(mwst|ust|steuer|netto|brutto|bar|karte|kreditkarte|bankomat|maestro|visa|mastercard|r[üu]ckgeld|wechselgeld|gegeben|kassa|kasse|filiale|bon|beleg|danke|www\.|tel\.?|uid|atu\d|signatur|zahlung|kartenzahlung|terminal|trace|auth)\b/i;
/** "A 10% …" / "B 20,00 % …" tax summary rows. */
const TAX_ROW = /^[A-D]\s*[:=]?\s*\d{1,2}(?:[.,]\d{1,2})?\s*%/;
const MONEY = /-?\d{1,5}[.,]\d{2}\b/g;
const ONLY_PRICE = new RegExp(String.raw`^${PRICE}\s*${TAX}$`);
const CURRENCY_ONLY = /^(eur|€)$/i;
const DATE = /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/;
const LETTERS = /[^A-Za-zÄÖÜäöüß]/g;

export function toCents(text: string): number {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  return Math.round(Number(clean) * 100);
}

export function formatCents(cents: number, currency = 'EUR', locale = 'de-AT'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

/** Amount with its trailing minus applied ("0,50-" → -50). */
function priceCents(amount: string, trailingMinus: string | undefined): number {
  const cents = toCents(amount);
  return trailingMinus ? -Math.abs(cents) : cents;
}

const toNumber = (text: string) => Number(text.replace(',', '.'));

/** Fix what OCR does to prices: "O,99" → "0,99", "l,49" → "1,49", "1, 29" → "1,29". */
export function normaliseReceiptRow(row: string): string {
  return row
    .replace(/\t/g, ' ')
    .replace(/(\d)\s*([.,])\s(\d{2})(?!\d)/g, '$1$2$3')
    .split(/\s+/)
    .map((token) => {
      // Cents only get O → 0: "1,5l" is 1.5 litres, not 1,51.
      const m = /^(-?)([0-9OoIl|]{1,5})([.,])([0-9Oo]{2})(-?[A-Z*]?)$/.exec(token);
      if (!m || !/\d/.test(m[2]! + m[4]!)) return token;
      const fix = (s: string) => s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
      return `${m[1]}${fix(m[2]!)}${m[3]}${fix(m[4]!)}${m[5]}`;
    })
    .join(' ')
    .trim();
}

function tidyName(text: string): string {
  return text
    .replace(PRICE_AT_END, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[*#]+/g, '')
    .trim();
}

function totalPriority(row: string): number {
  if (/^(zu zahlen|zahlbetrag)/i.test(row)) return 3;
  if (/^betrag/i.test(row)) return 1;
  return 2;
}

type QuantityRow = {
  name: string | null;
  quantity: number;
  unit: number;
  total: number | null;
};

function readQuantityRow(row: string): QuantityRow | null {
  const count = COUNT_FIRST.exec(row);
  if (count) {
    const quantity = toNumber(count[2]!);
    // Only weights (kg) have decimals; "1,5 x 0,99" is more likely a misread.
    if (!count[3] && !Number.isInteger(quantity)) return null;
    return {
      name: count[1]?.trim() || null,
      quantity,
      unit: toCents(count[4]!),
      total: count[5] ? priceCents(count[5], count[6]) : null,
    };
  }
  const priceFirst = PRICE_FIRST.exec(row);
  if (priceFirst) {
    return {
      name: priceFirst[1]?.trim() || null,
      quantity: Number(priceFirst[3]),
      unit: toCents(priceFirst[2]!),
      total: priceFirst[4] ? priceCents(priceFirst[4], priceFirst[5]) : null,
    };
  }
  return null;
}

const sameAmount = (a: number, b: number) => Math.abs(a - b) <= 1;

/** A quantity row waiting for its item; `name` when the name was on the row above it. */
type PendingQty = {
  quantity: number;
  unit: number;
  raw: string;
  name?: { name: string; raw: string };
};

export function parseReceiptText(text: string): ParsedReceipt {
  const rows = text.split(/\r?\n/).map(normaliseReceiptRow).filter(Boolean);

  const lines: ParsedLine[] = [];
  const skipped: string[] = [];
  const state: {
    total: { cents: number; priority: number } | null;
    awaitingTotal: number | null;
    pendingQty: PendingQty | null;
    /** A row with a name but no price, waiting for its "0,456 kg x 2,99 EUR/kg  1,36" row. */
    pendingName: { name: string; raw: string } | null;
    afterTotal: boolean;
  } = { total: null, awaitingTotal: null, pendingQty: null, pendingName: null, afterTotal: false };
  let date: string | null = null;

  const item = (
    raw: string,
    name: string,
    quantity: number,
    unit: number | null,
    totalCents: number,
  ): ParsedLine => ({
    raw,
    name,
    quantity,
    unitPriceCents: unit,
    totalCents,
    kind: 'item',
    needsReview: false,
    reviewReason: null,
  });
  const flag = (line: ParsedLine, reason: string) => {
    line.needsReview = true;
    line.reviewReason = line.reviewReason ? `${line.reviewReason} ${reason}` : reason;
  };
  const dropPendingQty = () => {
    if (state.pendingQty) {
      if (state.pendingQty.name) skipped.push(state.pendingQty.name.raw);
      skipped.push(state.pendingQty.raw);
    }
    state.pendingQty = null;
  };
  const setTotal = (cents: number, priority: number) => {
    if (!state.total || priority > state.total.priority) state.total = { cents, priority };
    if (priority >= 2) state.afterTotal = true;
  };
  const takePendingName = () => {
    const pending = state.pendingName;
    if (pending) skipped.splice(skipped.lastIndexOf(pending.raw), 1);
    state.pendingName = null;
    return pending;
  };
  const absorbInto = (
    previous: ParsedLine | undefined,
    q: QuantityRow,
    row: string,
    cents: number,
  ) => {
    if (!previous || previous.kind === 'discount' || previous.quantity !== 1) return false;
    if (!sameAmount(previous.totalCents, cents)) return false;
    previous.quantity = q.quantity;
    if (previous.kind === 'item') previous.unitPriceCents = q.unit;
    previous.raw = `${previous.raw}\n${row}`;
    return true;
  };

  const handleQuantityRow = (q: QuantityRow, row: string) => {
    const expected = Math.round(q.quantity * q.unit);
    const previous = lines[lines.length - 1];

    if (q.name) {
      const line = item(row, tidyName(q.name), q.quantity, q.unit, q.total ?? expected);
      if (DEPOSIT.test(q.name)) {
        line.kind = 'deposit';
        line.unitPriceCents = null;
      }
      if (q.total == null) flag(line, 'No line total printed; worked out from quantity × price.');
      else if (!sameAmount(q.total, expected))
        flag(line, 'Quantity × price doesn’t match the line total.');
      lines.push(line);
      state.pendingName = null;
      dropPendingQty();
      return;
    }

    if (q.total != null) {
      // A quantity or weight row that prints the line total itself.
      const pending = takePendingName();
      if (pending) {
        const line = item(`${pending.raw}\n${row}`, pending.name, q.quantity, q.unit, q.total);
        if (DEPOSIT.test(pending.name)) {
          line.kind = 'deposit';
          line.unitPriceCents = null;
        }
        if (!sameAmount(q.total, expected))
          flag(line, 'Quantity × price doesn’t match the line total.');
        lines.push(line);
      } else if (!absorbInto(previous, q, row, q.total)) {
        const line = item(row, row, q.quantity, q.unit, q.total);
        flag(line, 'No item name was found for this quantity row.');
        lines.push(line);
      }
      dropPendingQty();
      return;
    }

    // "2 x 0,99" alone: belongs to the item above when the amounts agree, else to the next one.
    const pending = takePendingName();
    if (!pending && absorbInto(previous, q, row, expected)) return;
    dropPendingQty();
    state.pendingQty = {
      quantity: q.quantity,
      unit: q.unit,
      raw: row,
      ...(pending ? { name: pending } : {}),
    };
  };

  const handlePricedRow = (row: string, price: RegExpExecArray) => {
    const cents = priceCents(price[1]!, price[2]);
    let name = tidyName(row);
    if (!name.replace(LETTERS, '')) {
      const qty = state.pendingQty;
      if (qty?.name && cents > 0) {
        // Name row, then "1,234 kg x 1,99 EUR/kg", then the line total on its own row.
        const line = item(
          `${qty.name.raw}\n${qty.raw}\n${row}`,
          qty.name.name,
          qty.quantity,
          qty.unit,
          cents,
        );
        if (!sameAmount(cents, Math.round(qty.quantity * qty.unit)))
          flag(line, 'Quantity × price doesn’t match the line total.');
        state.pendingQty = null;
        lines.push(line);
      } else if (cents < 0) {
        // A bare "-0,50" under an item: a discount, but the receipt doesn't say what for.
        const line: ParsedLine = { ...item(row, 'Rabatt', 1, null, cents), kind: 'discount' };
        flag(line, 'Discount without a description.');
        lines.push(line);
      } else {
        skipped.push(row);
      }
      return;
    }

    let kind: ParsedLine['kind'] = 'item';
    if (DEPOSIT.test(row)) kind = 'deposit';
    else if (cents < 0 || DISCOUNT.test(row)) kind = 'discount';

    let quantity = 1;
    let unit: number | null = kind === 'item' ? cents : null;
    const prefix = kind === 'item' ? PREFIX_QTY.exec(name) : null;
    if (prefix) {
      quantity = Number(prefix[1]);
      name = name.slice(prefix[0].length).trim();
      unit = Math.round(cents / quantity);
    }

    const line: ParsedLine = {
      ...item(row, name, quantity, unit, kind === 'discount' ? -Math.abs(cents) : cents),
      kind,
    };
    if (prefix && unit != null && unit * quantity !== cents) {
      flag(line, 'The total doesn’t divide evenly by the quantity.');
    }
    if (kind === 'discount' && cents > 0) {
      flag(line, 'Read as a discount, but the minus sign is missing.');
    }
    if (
      kind === 'item' &&
      PROMOTION.test(name) &&
      name.replace(PROMOTION, '').replace(LETTERS, '').length < 3
    ) {
      flag(line, 'Marked as a promotion; check whether this is a discount.');
    }
    if (kind === 'item' && name.replace(LETTERS, '').length < 2) {
      flag(line, 'The item name is unreadable.');
    }
    const qty = state.pendingQty;
    if (qty && kind === 'item' && !prefix) {
      if (sameAmount(cents, Math.round(qty.quantity * qty.unit))) {
        // "2 x 1,29" printed above the item. A name row above that wasn't this item's.
        if (qty.name) skipped.push(qty.name.raw);
        line.quantity = qty.quantity;
        line.unitPriceCents = qty.unit;
        line.raw = `${qty.raw}\n${row}`;
        state.pendingQty = null;
      } else {
        flag(line, `The quantity row “${qty.raw}” doesn’t match this price.`);
        dropPendingQty();
      }
    } else {
      dropPendingQty();
    }
    lines.push(line);
  };

  for (const row of rows) {
    const dateMatch = DATE.exec(row);
    if (dateMatch && !date) {
      const [, d, m, y] = dateMatch;
      const year = y!.length === 2 ? `20${y}` : y!;
      date = `${year}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
    }

    const price = PRICE_AT_END.exec(row);
    if (TOTAL.test(row)) {
      if (price) setTotal(priceCents(price[1]!, price[2]), totalPriority(row));
      else state.awaitingTotal = totalPriority(row);
      continue;
    }
    if (state.awaitingTotal != null) {
      // "SUMME" with its amount on the next row.
      const only = ONLY_PRICE.exec(row);
      const priority = state.awaitingTotal;
      state.awaitingTotal = null;
      if (only) {
        setTotal(priceCents(only[1]!, only[2]), priority);
        continue;
      }
    }
    // Everything after the total is payment, tax and footer.
    if (state.afterTotal || CURRENCY_ONLY.test(row)) continue;
    if (SUBTOTAL.test(row) || TAX_ROW.test(row) || (row.match(MONEY)?.length ?? 0) >= 3) continue;

    const quantityRow = readQuantityRow(row);
    if (quantityRow && !(quantityRow.name && NOISE.test(quantityRow.name))) {
      handleQuantityRow(quantityRow, row);
      continue;
    }

    if (!price) {
      state.pendingName = null;
      if (!NOISE.test(row) && !DATE.test(row) && /[a-zäöü]{3,}/i.test(row)) {
        skipped.push(row);
        state.pendingName = { name: tidyName(row), raw: row };
      }
      continue;
    }
    state.pendingName = null;
    if (NOISE.test(row)) continue;
    handlePricedRow(row, price);
  }
  dropPendingQty();

  const sum = (kind: ParsedLine['kind']) =>
    lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.totalCents, 0);
  const depositCents = sum('deposit');
  const discountCents = -sum('discount');
  const computedCents = sum('item') + depositCents - discountCents;
  const totalCents = state.total?.cents ?? null;
  return {
    lines,
    totalCents,
    depositCents,
    discountCents,
    date,
    skipped,
    computedCents,
    balanced: totalCents == null ? null : Math.abs(totalCents - computedCents) <= 1,
  };
}
