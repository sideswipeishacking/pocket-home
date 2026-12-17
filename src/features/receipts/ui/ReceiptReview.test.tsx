/**
 * Receipt review flow on a real (in-memory) database: read typed lines, see matches with their
 * confidence, keep deposit and discount apart, confirm once, and stock changes exactly once.
 */
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { getDb } from '@/db/client';
import { receipts } from '@/db/schema';
import {
  addManualLine,
  confirmReceipt,
  createReceipt,
  queryReceipt,
  updateReceipt,
} from '@/features/receipts/repo';
import { confirmAction } from '@/lib/confirm';
import { formatCents } from '@/lib/money';
import { addItem, addPlace, db } from '@/test/fixtures';

import { ReceiptReview } from './ReceiptReview';

jest.mock('@/lib/user', () => ({ currentUserId: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/lib/confirm', () => ({ confirmAction: jest.fn(async () => true) }));
jest.mock('@/features/receipts/images', () => ({
  receiptImageUri: async () => null,
  saveReceiptPhoto: () => null,
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
}));

const TEXT = [
  'HOFER KG Filiale 12',
  'VOLLMILCH                1,49 A',
  'Mineralwasser            0,59 B',
  'PFAND                    0,25 B',
  'RABATT                  -0,20',
  'ZAUBERTRANK              3,00 A',
  'SUMME EUR                5,13',
].join('\n');

describe('ReceiptReview', () => {
  const user = userEvent.setup();

  it('reads lines, flags what it cannot match and applies stock once', async () => {
    const fridge = addPlace('Kitchen', 'Fridge');
    const milk = addItem({ name: 'Vollmilch', locationId: fridge, unopened: 1 });
    const water = addItem({ name: 'Mineralwasser', locationId: fridge, unopened: 2 });
    const receiptId = createReceipt(null, 'Hofer');

    await render(<ReceiptReview receiptId={receiptId} />);
    await fireEvent.changeText(screen.getByTestId('receipt-text'), TEXT);
    await user.press(screen.getByTestId('receipt-read'));

    expect(await screen.findByText(/Read \d+ lines/)).toBeOnTheScreen();
    // Two matches, the unknown product is flagged, nothing is guessed.
    await waitFor(() => expect(screen.getAllByText('Matched')).toHaveLength(2));
    expect(screen.getByText('No match')).toBeOnTheScreen();
    expect(screen.getByText('ZAUBERTRANK')).toBeOnTheScreen();

    // Deposit and discount are kept apart from the items.
    expect(screen.getByText('Items')).toBeOnTheScreen();
    expect(screen.getByText(formatCents(149 + 59 + 300))).toBeOnTheScreen();
    expect(screen.getByText('Deposit (Pfand)')).toBeOnTheScreen();
    expect(screen.getByText('Discount')).toBeOnTheScreen();
    expect(screen.getByText(formatCents(513))).toBeOnTheScreen();

    await user.press(screen.getByTestId('receipt-confirm'));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Confirm purchase?' }),
    );
    expect(await screen.findByText('Added 2 purchases to stock. 1 unresolved.')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('receipt-confirm')).not.toBeOnTheScreen());

    expect(db.item(milk.itemId).unopened).toBe(2);
    expect(db.item(water.itemId).unopened).toBe(3);
    const purchases = db.events().filter((e) => e.reason === 'purchase');
    expect(purchases).toHaveLength(2);
    // Each purchase carries a client id derived from the receipt line: replaying it is a no-op
    // on the server (stock_events.client_id is unique).
    expect(purchases.every((e) => e.client_id?.startsWith(`receipt:${receiptId}:`))).toBe(true);

    // A second confirm (double tap, second device) changes nothing.
    expect(confirmReceipt(receiptId)).toBe('already');
    expect(db.events().filter((e) => e.reason === 'purchase')).toHaveLength(2);
    expect(getDb().select().from(receipts).all()[0]?.parse_state).toBe('confirmed');
  });

  it('fills the total from lines added by hand, and keeps a total the user set', async () => {
    addItem({ name: 'Seife', unopened: 0 });
    const receiptId = createReceipt(null, null);
    await render(<ReceiptReview receiptId={receiptId} />);
    expect(screen.getByTestId('receipt-confirm')).toBeDisabled();

    await fireEvent.changeText(screen.getByTestId('receipt-manual-name'), 'Seife');
    await fireEvent.changeText(screen.getByTestId('receipt-manual-price'), '1,99');
    await user.press(screen.getByTestId('receipt-manual-add'));

    // One typed line is enough to confirm: the total follows the lines.
    await waitFor(() => expect(screen.getByTestId('receipt-confirm')).toBeEnabled());
    expect(queryReceipt(receiptId)?.total_cents).toBe(199);
    addManualLine(receiptId, 'Zahnpasta', 1, 250);
    expect(queryReceipt(receiptId)?.total_cents).toBe(449);

    // A total the user typed (say, after a coupon) is theirs and is not overwritten.
    updateReceipt(receiptId, { total_cents: 400 });
    addManualLine(receiptId, 'Kerzen', 1, 300);
    expect(queryReceipt(receiptId)?.total_cents).toBe(400);
  });

  it('does not confirm when the user cancels', async () => {
    jest.mocked(confirmAction).mockResolvedValueOnce(false);
    addItem({ name: 'Semmeln', unopened: 0 });
    const receiptId = createReceipt(null, 'Spar');
    await render(<ReceiptReview receiptId={receiptId} />);
    await fireEvent.changeText(screen.getByTestId('receipt-text'), 'SEMMELN 0,98\nSUMME 0,98');
    await user.press(screen.getByTestId('receipt-read'));
    await waitFor(() => expect(screen.getByTestId('receipt-confirm')).toBeEnabled());

    const before = db.events().length;
    await user.press(screen.getByTestId('receipt-confirm'));
    expect(screen.getByTestId('receipt-confirm')).toBeOnTheScreen();
    expect(db.events()).toHaveLength(before);
  });
});
