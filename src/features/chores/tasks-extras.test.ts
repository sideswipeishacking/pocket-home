import { frequencyRows } from './frequency';
import { describeOffset, dueWhen, nagTimes, reminderOffsets } from './reminders';
import {
  describeRule,
  localTime,
  occurrencesBetween,
  parseRule,
  type ChoreLike,
  type ScheduleContext,
} from './rules';
import { compareStock, planTake } from './supplies';

const tz = 'Europe/Vienna';
const ctx: ScheduleContext = {
  timeZone: tz,
  timetable: [],
  exceptions: [],
  travelOffsetMinutes: 60,
  wake: { weekday: '06:00', weekend: '08:00' },
  collections: [],
};

function chore(id: string, rule: unknown, extra: Partial<ChoreLike> = {}): ChoreLike {
  return {
    id,
    title: id,
    kind: 'custom',
    rule,
    anchor_date: null,
    window_minutes: 30,
    is_active: true,
    ...extra,
  };
}

const days = (occ: { date: string; dueAt: Date }[]) =>
  occ.map((o) => `${o.date} ${localTime(o.dueAt, tz)}`);

describe('one-off and day-of-month repeats', () => {
  it('a one-off task happens on its date only', () => {
    const c = chore('once', { type: 'once', date: '2027-01-09', time: '10:00' });
    expect(
      days(
        occurrencesBetween(c, new Date('2027-01-01T00:00Z'), new Date('2027-02-01T00:00Z'), ctx),
      ),
    ).toEqual(['2027-01-09 10:00']);
    expect(describeRule(parseRule(c.rule))).toBe('Once, 2027-01-09 at 10:00');
  });

  it('rejects a one-off task without a proper date', () => {
    expect(parseRule({ type: 'once', date: '9.1.2027', time: '10:00' })).toBeNull();
  });

  it('a day past the month end falls on the last day', () => {
    const c = chore('rent', {
      type: 'monthly_day',
      day: 31,
      time: '18:00',
      everyMonths: 1,
      startMonth: 1,
    });
    expect(
      days(
        occurrencesBetween(c, new Date('2027-01-01T00:00Z'), new Date('2027-04-01T00:00Z'), ctx),
      ),
    ).toEqual(['2027-01-31 18:00', '2027-02-28 18:00', '2027-03-31 18:00']);
  });

  it('every second month from the starting month', () => {
    const c = chore('filter', {
      type: 'monthly_day',
      day: 15,
      time: '18:00',
      everyMonths: 2,
      startMonth: 1,
    });
    expect(
      days(
        occurrencesBetween(c, new Date('2027-01-01T00:00Z'), new Date('2027-07-01T00:00Z'), ctx),
      ),
    ).toEqual(['2027-01-15 18:00', '2027-03-15 18:00', '2027-05-15 18:00']);
    expect(describeRule(parseRule(c.rule))).toBe('The 15th every 2 months at 18:00');
  });
});

describe('own reminders', () => {
  it('a task saved before own reminders reminds at the due time', () => {
    expect(reminderOffsets(null)).toEqual([0]);
    expect(reminderOffsets([])).toEqual([]);
  });

  it('drops duplicates and sorts the earliest reminder first', () => {
    expect(reminderOffsets([0, 1440, 60, 1440, -5])).toEqual([1440, 60, 0]);
  });

  it('describes the offsets in words', () => {
    expect(describeOffset(0)).toBe('At the time');
    expect(describeOffset(10)).toBe('10 min before');
    expect(describeOffset(120)).toBe('2 hours before');
    expect(describeOffset(1440)).toBe('1 day before');
    expect(describeOffset(2880)).toBe('2 days before');
    expect(describeOffset(10080)).toBe('1 week before');
  });

  it('repeats until done at the chosen interval, six times at most', () => {
    const due = new Date('2027-01-09T09:00:00Z');
    const times = nagTimes(due, 30);
    expect(times).toHaveLength(6);
    expect(times[0]!.toISOString()).toBe('2027-01-09T09:30:00.000Z');
    expect(times[5]!.toISOString()).toBe('2027-01-09T12:00:00.000Z');
    expect(nagTimes(due, null)).toEqual([]);
  });

  it('says when the task is due from the reminder', () => {
    const due = new Date('2027-01-09T09:00:00Z');
    expect(
      dueWhen(due, new Date('2027-01-09T07:00:00Z'), '2027-01-09', '2027-01-09', '10:00'),
    ).toBe('in 2 hours');
    expect(
      dueWhen(due, new Date('2027-01-08T09:00:00Z'), '2027-01-09', '2027-01-08', '10:00'),
    ).toBe('tomorrow at 10:00');
    expect(
      dueWhen(due, new Date('2027-01-02T09:00:00Z'), '2027-01-09', '2027-01-02', '10:00'),
    ).toBe('on Sat 9 Jan at 10:00');
  });
});

describe('items a task needs', () => {
  const counted = (unopened: number, open_fraction: number) => ({
    unopened,
    open_fraction,
    state: 'in_stock' as const,
  });

  it('compares what is at home across places', () => {
    expect(compareStock(1, [counted(0, 0.5), counted(1, 0)])).toEqual({
      havePacks: 1.5,
      state: 'enough',
    });
    expect(compareStock(2, [counted(1, 0)])).toEqual({ havePacks: 1, state: 'short' });
    expect(compareStock(1, [])).toEqual({ havePacks: 0, state: 'short' });
  });

  it('does not call an uncounted item missing', () => {
    expect(compareStock(1, [{ unopened: 0, open_fraction: 0, state: 'unknown' }]).state).toBe(
      'unknown',
    );
    expect(compareStock(null, [counted(3, 0)]).state).toBe('unknown');
  });

  it('takes from the open pack first, then opens one from the fullest place', () => {
    const rows = [
      { id: 'cellar', ...counted(3, 0) },
      { id: 'kitchen', ...counted(1, 0.25) },
    ];
    expect(planTake(rows, 0.5)).toEqual({
      uses: [{ stock_item_id: 'kitchen', delta_unopened: -1, delta_open: 0.5 }],
      shortfall: 0,
    });
  });

  it('moves on to the next place and reports what was not there', () => {
    const rows = [
      { id: 'a', ...counted(1, 0) },
      { id: 'b', ...counted(0, 0.5) },
    ];
    const take = planTake(rows, 2);
    expect(take.uses).toEqual([
      { stock_item_id: 'b', delta_unopened: 0, delta_open: -0.5 },
      { stock_item_id: 'a', delta_unopened: -1, delta_open: 0 },
    ]);
    expect(take.shortfall).toBe(0.5);
  });
});

describe('how often', () => {
  // Saturdays at 10:00 in January 2027: the 2nd, 9th, 16th, 23rd and 30th.
  const weekly = chore('Vacuum', { type: 'weekdays', days: [6], time: '10:00' });
  const at10 = (date: string) => new Date(`${date}T09:00:00.000Z`).toISOString();

  it('counts done and skipped against what was planned', () => {
    const records = [
      { chore_id: 'Vacuum', due_at: at10('2027-01-02'), completed_at: 'x', skipped_at: null },
      { chore_id: 'Vacuum', due_at: at10('2027-01-09'), completed_at: 'x', skipped_at: null },
      { chore_id: 'Vacuum', due_at: at10('2027-01-16'), completed_at: null, skipped_at: 'x' },
    ];
    const from = new Date('2027-01-01T00:00:00Z');
    const to = new Date('2027-02-01T00:00:00Z');
    const now = new Date('2027-01-25T12:00:00Z');
    const out = frequencyRows([weekly], records, from, to, now, ctx);
    expect(out.rows).toEqual([
      { choreId: 'Vacuum', title: 'Vacuum', planned: 4, done: 2, skipped: 1, upcoming: 1 },
    ]);
    expect(out).toMatchObject({ planned: 4, done: 2 });
  });

  it('plans a task added during the period only from when it was added', () => {
    const added = { ...weekly, created_at: '2027-01-12T08:00:00.000Z' };
    const out = frequencyRows(
      [added],
      [],
      new Date('2027-01-01T00:00:00Z'),
      new Date('2027-02-01T00:00:00Z'),
      new Date('2027-01-25T12:00:00Z'),
      ctx,
    );
    // The 16th and 23rd were due after it was added; the 30th is still to come.
    expect(out.rows).toEqual([
      { choreId: 'Vacuum', title: 'Vacuum', planned: 2, done: 0, skipped: 0, upcoming: 1 },
    ]);
  });

  it('leaves out bin reminders and tasks with nothing in the period', () => {
    const bins = chore(
      'Bins',
      { type: 'collection', eveningTime: '18:00', morningTime: '06:15' },
      {
        kind: 'collection',
      },
    );
    const paused = chore(
      'Windows',
      { type: 'weekdays', days: [6], time: '10:00' },
      { is_active: false },
    );
    const out = frequencyRows(
      [bins, paused],
      [],
      new Date('2027-01-01T00:00:00Z'),
      new Date('2027-02-01T00:00:00Z'),
      new Date('2027-01-25T12:00:00Z'),
      ctx,
    );
    expect(out.rows).toEqual([]);
  });
});
