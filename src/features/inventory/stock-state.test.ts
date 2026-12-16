import { applyDelta, computeStockState, deltasFor, quantityText, totalState } from './stock-state';

describe('computeStockState (same cases as public.compute_stock_state)', () => {
  it.each([
    [0, 0, null, 'out'],
    [0, 0, 2, 'out'],
    [0, 0.5, null, 'in_stock'],
    [0, 0.5, 1, 'low'],
    [1, 0, 2, 'low'],
    [2, 0, 2, 'in_stock'],
    [3, 0.25, 2, 'in_stock'],
    [5, 0, null, 'in_stock'],
  ] as const)('unopened %d, open %d, min %s → %s', (u, o, min, expected) => {
    expect(computeStockState(u, o, min)).toBe(expected);
  });
});

describe('applyDelta', () => {
  const item = { unopened: 3, open_fraction: 0, state: 'in_stock' as const };

  it('moves through low to out and never below zero', () => {
    const low = applyDelta(item, -2, 0, 2);
    expect(low).toEqual({ unopened: 1, open_fraction: 0, state: 'low' });
    const out = applyDelta(low, -5, -3, 2);
    expect(out).toEqual({ unopened: 0, open_fraction: 0, state: 'out' });
  });

  it('keeps open fraction in 0..1 without float drift', () => {
    let q = { unopened: 0, open_fraction: 1, state: 'in_stock' as const } as ReturnType<
      typeof applyDelta
    >;
    for (let i = 0; i < 10; i += 1) q = applyDelta(q, 0, -0.1, null);
    expect(q.open_fraction).toBe(0);
    expect(applyDelta(q, 0, 4, null).open_fraction).toBe(1);
  });

  it('leaves a never-counted item unknown when nothing changes', () => {
    const unknown = { unopened: 0, open_fraction: 0, state: 'unknown' as const };
    expect(applyDelta(unknown, 0, 0, 1).state).toBe('unknown');
    expect(applyDelta(unknown, 2, 0, 1).state).toBe('in_stock');
    // A count that finds nothing is still a count.
    expect(applyDelta(unknown, 0, 0, 1, true).state).toBe('out');
    expect(applyDelta(unknown, 0, 0.5, 1, true).state).toBe('low');
  });
});

describe('item actions', () => {
  it('"used one" finishes the open pack first', () => {
    expect(deltasFor('used', { unopened: 2, open_fraction: 0.5 })).toEqual({
      delta_unopened: 0,
      delta_open: -0.5,
    });
    expect(deltasFor('used', { unopened: 2, open_fraction: 0 })).toEqual({
      delta_unopened: -1,
      delta_open: 0,
    });
    expect(deltasFor('used', { unopened: 0, open_fraction: 0 })).toBeNull();
  });

  it('"opened" turns one unopened pack into a full open pack', () => {
    expect(deltasFor('opened', { unopened: 2, open_fraction: 0.25 })).toEqual({
      delta_unopened: -1,
      delta_open: 0.75,
    });
    expect(deltasFor('opened', { unopened: 0, open_fraction: 0.25 })).toBeNull();
  });
});

describe('totalState', () => {
  it('adds counted locations and ignores uncounted ones', () => {
    expect(
      totalState(
        [
          { unopened: 1, open_fraction: 0, state: 'low' },
          { unopened: 1, open_fraction: 0.5, state: 'in_stock' },
          { unopened: 0, open_fraction: 0, state: 'unknown' },
        ],
        2,
      ),
    ).toEqual({ unopened: 2, open: 0.5, state: 'in_stock' });
    expect(totalState([{ unopened: 0, open_fraction: 0, state: 'unknown' }], 2).state).toBe(
      'unknown',
    );
  });

  it('writes quantities people can read', () => {
    expect(quantityText(2, 0.5)).toBe('2 unopened + ½ open');
    expect(quantityText(0, 0)).toBe('0 unopened');
  });
});
