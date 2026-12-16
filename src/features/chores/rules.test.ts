import {
  describeRule,
  localTime,
  occurrencesBetween,
  parseRule,
  scheduleBetween,
  type ChoreLike,
  type ScheduleContext,
} from './rules';

const tz = 'Europe/Vienna';
const ctx: ScheduleContext = {
  timeZone: tz,
  timetable: [
    { weekday: 1, finish_time: '15:35:00' },
    { weekday: 2, finish_time: '16:20:00' },
    { weekday: 3, finish_time: '13:15:00' },
    { weekday: 4, finish_time: '16:20:00' },
    { weekday: 5, finish_time: '13:15:00' },
  ],
  exceptions: [],
  travelOffsetMinutes: 60,
  wake: { weekday: '06:00', weekend: '08:00' },
  collections: [],
};

function chore(id: string, rule: unknown, extra: Partial<ChoreLike> = {}): ChoreLike {
  return {
    id,
    title: id,
    kind: id,
    rule,
    anchor_date: null,
    window_minutes: 30,
    is_active: true,
    ...extra,
  };
}

const at = (iso: string) => new Date(iso);
const local = (occ: { dueAt: Date }[]) =>
  occ.map((o) => `${o.dueAt.toISOString()} ${localTime(o.dueAt, tz)}`);

describe('seeded schedule (as specified)', () => {
  it('derives after-school airing from the timetable plus one hour of travel', () => {
    const occ = occurrencesBetween(
      chore('school', { type: 'school' }),
      at('2027-01-11T00:00:00Z'),
      at('2027-01-18T00:00:00Z'),
      ctx,
    );
    expect(occ.map((o) => `${o.date} ${localTime(o.dueAt, tz)}`)).toEqual([
      '2027-01-11 16:35',
      '2027-01-12 17:20',
      '2027-01-13 14:15',
      '2027-01-14 17:20',
      '2027-01-15 14:15',
    ]);
    expect(occ[0]?.reason).toBe('School ends 15:35 (timetable) + 60 min travel');
  });

  it('skips holidays and applies one-off finish times', () => {
    const withExceptions: ScheduleContext = {
      ...ctx,
      exceptions: [
        { starts_on: '2027-01-12', ends_on: '2027-01-13', kind: 'holiday', finish_time: null },
        {
          starts_on: '2027-01-15',
          ends_on: '2027-01-15',
          kind: 'override',
          finish_time: '11:50:00',
        },
      ],
    };
    const occ = occurrencesBetween(
      chore('school', { type: 'school' }),
      at('2027-01-11T00:00:00Z'),
      at('2027-01-18T00:00:00Z'),
      withExceptions,
    );
    expect(occ.map((o) => `${o.date} ${localTime(o.dueAt, tz)}`)).toEqual([
      '2027-01-11 16:35',
      '2027-01-14 17:20',
      '2027-01-15 12:50',
    ]);
  });

  it('puts bins on Wednesday and Sunday at 18:00 only', () => {
    const occ = occurrencesBetween(
      chore('bins', { type: 'weekdays', days: [3, 7], time: '18:00' }),
      at('2027-01-11T00:00:00Z'),
      at('2027-01-25T00:00:00Z'),
      ctx,
    );
    expect(occ.map((o) => o.date)).toEqual([
      '2027-01-13',
      '2027-01-17',
      '2027-01-20',
      '2027-01-24',
    ]);
    expect(occ.every((o) => localTime(o.dueAt, tz) === '18:00')).toBe(true);
  });

  it('changes bed sheets every second Saturday from the configured start', () => {
    const occ = occurrencesBetween(
      chore(
        'sheets',
        { type: 'every_n_weeks', weeks: 2, weekday: 6, time: '11:00' },
        { anchor_date: '2027-01-02' },
      ),
      at('2027-01-01T00:00:00Z'),
      at('2027-02-15T00:00:00Z'),
      ctx,
    );
    expect(occ.map((o) => o.date)).toEqual([
      '2027-01-02',
      '2027-01-16',
      '2027-01-30',
      '2027-02-13',
    ]);
  });

  it('mops on the first Sunday of each month', () => {
    const occ = occurrencesBetween(
      chore('mop', {
        type: 'nth_weekday',
        nth: 1,
        weekday: 7,
        time: '10:00',
        everyMonths: 1,
        startMonth: 1,
      }),
      at('2027-01-01T00:00:00Z'),
      at('2027-04-30T00:00:00Z'),
      ctx,
    );
    expect(occ.map((o) => o.date)).toEqual([
      '2027-01-03',
      '2027-02-07',
      '2027-03-07',
      '2027-04-04',
    ]);
  });

  it('cleans windows on the second Sunday every third month from the start month', () => {
    const occ = occurrencesBetween(
      chore('windows', {
        type: 'nth_weekday',
        nth: 2,
        weekday: 7,
        time: '10:00',
        everyMonths: 3,
        startMonth: 2,
      }),
      at('2027-01-01T00:00:00Z'),
      at('2028-01-01T00:00:00Z'),
      ctx,
    );
    expect(occ.map((o) => o.date)).toEqual([
      '2027-02-14',
      '2027-05-09',
      '2027-08-08',
      '2027-11-14',
    ]);
  });

  it('reminds the evening before a collection and that morning only if not ready', () => {
    const collections = [
      { id: 'c1', collection_date: '2027-01-14', ready_at: null, name: 'Restmüll' },
      { id: 'c2', collection_date: '2027-01-14', ready_at: '2027-01-13T19:00:00Z', name: 'Papier' },
    ];
    const occ = occurrencesBetween(
      chore('collection', { type: 'collection', eveningTime: '18:00', morningTime: '06:15' }),
      at('2027-01-12T00:00:00Z'),
      at('2027-01-16T00:00:00Z'),
      { ...ctx, collections },
    );
    expect(
      occ.map(
        (o) =>
          `${o.date} ${localTime(o.dueAt, tz)} ${o.collection?.phase} ${o.collection?.names.join('+')}`,
      ),
    ).toEqual(['2027-01-13 18:00 evening Restmüll+Papier', '2027-01-14 06:15 morning Restmüll']);
    const allReady = collections.map((c) => ({ ...c, ready_at: '2027-01-13T19:00:00Z' }));
    const after = occurrencesBetween(
      chore('collection', { type: 'collection', eveningTime: '18:00', morningTime: '06:15' }),
      at('2027-01-14T00:00:00Z'),
      at('2027-01-15T00:00:00Z'),
      { ...ctx, collections: allReady },
    );
    expect(after).toEqual([]);
  });
});

describe('daylight saving time (Europe/Vienna)', () => {
  const morning = chore('air', {
    type: 'weekdays',
    days: [1, 2, 3, 4, 5],
    time: '06:00',
    respectWake: true,
  });
  const weekend = chore('air-weekend', {
    type: 'weekdays',
    days: [6, 7],
    time: '08:30',
    respectWake: true,
  });

  it('keeps 06:00 local when clocks go forward (28 March 2027)', () => {
    const occ = scheduleBetween(
      [morning, weekend],
      at('2027-03-26T00:00:00Z'),
      at('2027-03-30T00:00:00Z'),
      ctx,
    );
    expect(local(occ)).toEqual([
      '2027-03-26T05:00:00.000Z 06:00',
      '2027-03-27T07:30:00.000Z 08:30',
      '2027-03-28T06:30:00.000Z 08:30',
      '2027-03-29T04:00:00.000Z 06:00',
    ]);
  });

  it('keeps 06:00 local when clocks go back (31 October 2027)', () => {
    const occ = scheduleBetween(
      [morning, weekend],
      at('2027-10-29T00:00:00Z'),
      at('2027-11-02T00:00:00Z'),
      ctx,
    );
    expect(local(occ)).toEqual([
      '2027-10-29T04:00:00.000Z 06:00',
      '2027-10-30T06:30:00.000Z 08:30',
      '2027-10-31T07:30:00.000Z 08:30',
      '2027-11-01T05:00:00.000Z 06:00',
    ]);
  });

  it('follows a different time zone without changing local times', () => {
    const occ = occurrencesBetween(
      morning,
      at('2027-03-08T00:00:00Z'),
      at('2027-03-16T00:00:00Z'),
      { ...ctx, timeZone: 'America/New_York' },
    );
    // US clocks change on 14 March 2027; the reminder stays at 06:00 local.
    expect(occ.map((o) => localTime(o.dueAt, 'America/New_York'))).toEqual(Array(6).fill('06:00'));
    expect(occ[0]?.dueAt.toISOString()).toBe('2027-03-08T11:00:00.000Z');
    expect(occ[5]?.dueAt.toISOString()).toBe('2027-03-15T10:00:00.000Z');
  });

  it('moves morning airing to the wake time when it is later', () => {
    const late = { ...ctx, wake: { weekday: '06:45', weekend: '09:00' } };
    const occ = scheduleBetween(
      [morning, weekend],
      at('2027-01-15T00:00:00Z'),
      at('2027-01-17T00:00:00Z'),
      late,
    );
    expect(occ.map((o) => localTime(o.dueAt, tz))).toEqual(['06:45', '09:00']);
    expect(occ[0]?.reason).toMatch(/moved to your wake time 06:45/);
  });
});

describe('rules as data', () => {
  it('rejects broken rules instead of crashing', () => {
    expect(parseRule({ type: 'weekdays', days: [8], time: '06:00' })).toBeNull();
    expect(parseRule({ type: 'weekdays', days: [1], time: '25:00' })).toBeNull();
    expect(parseRule('nope')).toBeNull();
    expect(
      occurrencesBetween(
        chore('x', { type: 'mystery' }),
        at('2027-01-01T00:00:00Z'),
        at('2027-02-01T00:00:00Z'),
        ctx,
      ),
    ).toEqual([]);
  });

  it('describes rules in plain words', () => {
    expect(describeRule(parseRule({ type: 'weekdays', days: [3, 7], time: '18:00' }))).toBe(
      'Wed, Sun at 18:00',
    );
    expect(
      describeRule(
        parseRule({
          type: 'nth_weekday',
          nth: 2,
          weekday: 7,
          time: '10:00',
          everyMonths: 3,
          startMonth: 1,
        }),
      ),
    ).toBe('Second Sunday every 3 months at 10:00');
  });
});
