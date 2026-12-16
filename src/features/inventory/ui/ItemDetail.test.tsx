/**
 * Item detail flow on a real (in-memory) database: the four actions write stock events through
 * the outbox and the screen follows the database.
 */
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { quantityText } from '@/features/inventory/stock-state';
import { addItem, addPlace, db, TEST_USER } from '@/test/fixtures';

import { ItemDetail } from './ItemDetail';

jest.mock('@/lib/user', () => ({ currentUserId: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/lib/confirm', () => ({ confirmAction: jest.fn(async () => true) }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
}));

describe('ItemDetail', () => {
  const user = userEvent.setup();

  it('shows the item, its place and the open pack', async () => {
    const shelf = addPlace('Kitchen', 'Pantry', 'Shelf 1');
    const { itemId } = addItem({
      name: 'Basmati rice',
      brand: 'Spar',
      packSize: '1 kg',
      locationId: shelf,
      unopened: 3,
      min: 2,
    });
    await render(<ItemDetail itemId={itemId} />);

    expect(screen.getByTestId('item-name')).toHaveTextContent('Basmati rice');
    expect(screen.getByText(/Spar · 1 kg/)).toBeTruthy();
    expect(screen.getByTestId('item-quantity')).toHaveTextContent(quantityText(3, 0));
    expect(screen.getByText('Kitchen › Pantry › Shelf 1')).toBeTruthy();
    expect(screen.getByText('Alert below 2 unopened')).toBeTruthy();
  });

  it('records Used one and Opened as stock events, once each', async () => {
    const { itemId } = addItem({ name: 'Dish soap', unopened: 2 });
    await render(<ItemDetail itemId={itemId} />);

    await user.press(screen.getByTestId('item-opened'));
    await waitFor(() => expect(screen.getByText('Recorded: opened a new pack.')).toBeTruthy());
    expect(db.item(itemId)).toMatchObject({ unopened: 1, open_fraction: 1 });

    await user.press(screen.getByTestId('item-used'));
    await waitFor(() => expect(screen.getByText('Recorded: used one.')).toBeTruthy());
    await waitFor(() =>
      expect(screen.getByTestId('item-quantity')).toHaveTextContent(
        quantityText(db.item(itemId).unopened, db.item(itemId).open_fraction),
      ),
    );

    const events = db.events().filter((e) => e.stock_item_id === itemId);
    expect(events.map((e) => e.reason).sort()).toEqual(['opened', 'stocktake', 'used'].sort());
    // Every event is queued for the server exactly once, with its own idempotency key.
    const queued = db.outbox().filter((o) => o.entity === 'stock_events');
    const ids = queued.map((o) => o.entity_id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(events.map((e) => e.id)));
  });

  it('corrects the count from the sheet', async () => {
    const { itemId } = addItem({ name: 'Paper towels', unopened: 1 });
    await render(<ItemDetail itemId={itemId} />);

    await user.press(screen.getByTestId('item-correct'));
    await user.press(screen.getByTestId('correct-unopened-plus'));
    await user.press(screen.getByTestId('correct-unopened-plus'));
    await user.press(screen.getByTestId('correct-save'));

    await waitFor(() => expect(db.item(itemId).unopened).toBe(3));
    await waitFor(() =>
      expect(screen.getByTestId('item-quantity')).toHaveTextContent(quantityText(3, 0)),
    );
    expect(
      db
        .events()
        .filter((e) => e.stock_item_id === itemId)
        .map((e) => e.reason),
    ).toContain('correction');
  });

  it('keeps an uncounted item unknown until it is counted', async () => {
    const { itemId } = addItem({ name: 'Mystery jar', unopened: null, needsReview: true });
    await render(<ItemDetail itemId={itemId} />);

    expect(screen.getByTestId('item-quantity')).toHaveTextContent('Not counted yet');
    expect(screen.getByText('Review later')).toBeTruthy();
    expect(screen.getByTestId('item-used')).toBeDisabled();
    expect(screen.getByTestId('item-correct')).toHaveTextContent(/Count now/);
    await user.press(screen.getByTestId('item-used'));
    expect(db.events().filter((e) => e.stock_item_id === itemId)).toHaveLength(0);
    expect(db.item(itemId).state).toBe('unknown');

    await user.press(screen.getByTestId('item-correct'));
    await user.press(screen.getByTestId('correct-save'));
    await waitFor(() => expect(db.item(itemId).state).not.toBe('unknown'));
  });

  it('says so when the item is gone', async () => {
    await render(<ItemDetail itemId="missing" />);
    expect(screen.getByText('Item not found')).toBeTruthy();
    expect(TEST_USER).toBeTruthy();
  });
});
