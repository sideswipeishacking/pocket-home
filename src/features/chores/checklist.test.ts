import { checklistCompletedAt } from './repo';

describe('checklist ticks and completion', () => {
  const items = ['Bins out', 'Bedding'];
  const now = '2026-12-17T10:00:00.000Z';
  const earlier = '2026-12-17T08:00:00.000Z';
  const set = (...xs: string[]) => new Set(xs);

  it('completes the task when the last step is ticked', () => {
    expect(
      checklistCompletedAt(items, set('Bins out'), set('Bins out', 'Bedding'), null, now),
    ).toBe(now);
  });

  it('keeps a task finished with Done while steps are ticked', () => {
    expect(checklistCompletedAt(items, set(), set('Bins out'), earlier, now)).toBe(earlier);
    expect(checklistCompletedAt(items, set('Bins out'), set(), earlier, now)).toBe(earlier);
  });

  it('reopens a task that the steps completed when one is unticked', () => {
    expect(checklistCompletedAt(items, set('Bins out', 'Bedding'), set('Bins out'), now, now)).toBe(
      null,
    );
  });

  it('stays open while steps are partly ticked', () => {
    expect(checklistCompletedAt(items, set(), set('Bedding'), null, now)).toBe(null);
  });
});
