import { decideAlerts, type OpenAlert, type ProductSituation } from './engine';

const prefs = { belowMinimum: true, important: true, forecast: true };
const rice: ProductSituation = {
  productId: 'p1',
  name: 'Rice',
  isImportant: false,
  min: 2,
  minUnit: null,
  unopened: 3,
  open: 0,
  state: 'in_stock',
  daysLeft: null,
};

describe('decideAlerts', () => {
  it('stays quiet while stock is fine', () => {
    expect(decideAlerts(rice, [], prefs)).toEqual([]);
  });

  it('opens one alert when stock drops below the minimum, with the numbers in it', () => {
    const decisions = decideAlerts({ ...rice, unopened: 1, state: 'low' }, [], prefs);
    expect(decisions).toEqual([
      {
        type: 'open',
        kind: 'below_minimum',
        level: 'low',
        notify: true,
        message: 'Rice: 1 unopened recorded, below your minimum of 2.',
      },
    ]);
  });

  it('does not re-alert for the same shortage', () => {
    const open: OpenAlert[] = [{ id: 'a1', kind: 'below_minimum', level: 'low' }];
    expect(decideAlerts({ ...rice, unopened: 1, state: 'low' }, open, prefs)).toEqual([]);
  });

  it('rewrites the reason quietly when the numbers change but the level does not', () => {
    const open: OpenAlert[] = [
      {
        id: 'a1',
        kind: 'below_minimum',
        level: 'low',
        message: 'Rice: 1 unopened and an open pack recorded, below your minimum of 2.',
      },
    ];
    expect(decideAlerts({ ...rice, unopened: 1, open: 0, state: 'low' }, open, prefs)).toEqual([
      {
        type: 'update',
        id: 'a1',
        level: 'low',
        message: 'Rice: 1 unopened recorded, below your minimum of 2.',
      },
    ]);
    // The same text again is not a change.
    const current: OpenAlert[] = [
      {
        id: 'a1',
        kind: 'below_minimum',
        level: 'low',
        message: 'Rice: 1 unopened recorded, below your minimum of 2.',
      },
    ];
    expect(decideAlerts({ ...rice, unopened: 1, state: 'low' }, current, prefs)).toEqual([]);
  });

  it('escalates once from low to out, and updates quietly on the way back', () => {
    const open: OpenAlert[] = [{ id: 'a1', kind: 'below_minimum', level: 'low' }];
    const out = decideAlerts({ ...rice, unopened: 0, state: 'out' }, open, prefs);
    expect(out).toMatchObject([{ type: 'escalate', id: 'a1', level: 'out', notify: true }]);
    const back = decideAlerts(
      { ...rice, unopened: 1, state: 'low' },
      [{ ...open[0]!, level: 'out' }],
      prefs,
    );
    expect(back).toMatchObject([{ type: 'update', id: 'a1', level: 'low' }]);
  });

  it('resolves when restocked, so a later shortage alerts again', () => {
    const open: OpenAlert[] = [{ id: 'a1', kind: 'below_minimum', level: 'low' }];
    expect(decideAlerts({ ...rice, unopened: 4 }, open, prefs)).toEqual([
      { type: 'resolve', id: 'a1' },
    ]);
  });

  it('flags important items forecast to run out within 7 days', () => {
    const decisions = decideAlerts(
      { ...rice, isImportant: true, min: null, daysLeft: 5.5 },
      [],
      prefs,
    );
    expect(decisions).toMatchObject([
      { type: 'open', kind: 'important_low', level: 'forecast', notify: true },
      { type: 'open', kind: 'forecast_7d', level: 'forecast', notify: false },
    ]);
    expect(decisions[0]).toHaveProperty(
      'message',
      'Rice: 3 unopened recorded. Estimate: runs out in about 5 days at your usual pace.',
    );
  });

  it('pings once when an important item drops below its minimum', () => {
    const decisions = decideAlerts(
      { ...rice, isImportant: true, unopened: 1, state: 'low' },
      [],
      prefs,
    );
    const notifying = decisions.filter((d) => 'notify' in d && d.notify);
    expect(notifying).toHaveLength(1);
  });

  it('ignores items that were never counted and respects switched-off rules', () => {
    expect(decideAlerts({ ...rice, unopened: 0, state: 'unknown' }, [], prefs)).toEqual([]);
    expect(
      decideAlerts({ ...rice, unopened: 1, state: 'low' }, [], { ...prefs, belowMinimum: false }),
    ).toEqual([]);
  });
});
