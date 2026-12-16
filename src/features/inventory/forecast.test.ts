import { forecast, forecastText } from './forecast';

const now = new Date('2027-03-20T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const used = (d: number, amount = 1) => ({
  delta_unopened: -amount,
  delta_open: 0,
  reason: 'used',
  occurred_at: daysAgo(d),
});

describe('forecast', () => {
  it('refuses to guess with too little history', () => {
    const f = forecast([used(1), used(2)], 4, now);
    expect(f).toEqual({ kind: 'not_enough_history', events: 2, needed: 3 });
    expect(forecastText(f)).toMatch(/No estimate yet/);
  });

  it('estimates days left from the pace over the window', () => {
    // 10 packs used over 20 days = 0.5 a day; 3 on hand → 6 days.
    const events = Array.from({ length: 10 }, (_, i) => used(20 - i * 2));
    const f = forecast(events, 3, now);
    expect(f.kind).toBe('estimate');
    if (f.kind !== 'estimate') return;
    expect(f.perDay).toBeCloseTo(0.5);
    expect(f.daysLeft).toBeCloseTo(6);
    expect(forecastText(f)).toMatch(/^Estimate: about 6 days left/);
  });

  it('ignores corrections, purchases and events outside the window', () => {
    const events = [
      used(1),
      used(2),
      used(3),
      { delta_unopened: -10, delta_open: 0, reason: 'correction', occurred_at: daysAgo(1) },
      { delta_unopened: 5, delta_open: 0, reason: 'purchase', occurred_at: daysAgo(1) },
      used(90, 50),
    ];
    const f = forecast(events, 7, now);
    expect(f.kind === 'estimate' && f.events).toBe(3);
    // Span is at least 7 days, so 3 uses → 3/7 a day.
    expect(f.kind === 'estimate' && f.perDay).toBeCloseTo(3 / 7);
  });

  it('counts opening as no consumption and finishing an open pack as consumption', () => {
    const events = [
      { delta_unopened: -1, delta_open: 1, reason: 'opened', occurred_at: daysAgo(9) },
      { delta_unopened: 0, delta_open: -0.5, reason: 'adjust_open', occurred_at: daysAgo(6) },
      { delta_unopened: 0, delta_open: -0.5, reason: 'used', occurred_at: daysAgo(3) },
      used(2),
      used(1),
    ];
    const f = forecast(events, 2, now);
    expect(f.kind === 'estimate' && f.events).toBe(4);
  });
});
