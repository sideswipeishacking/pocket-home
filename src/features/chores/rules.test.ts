import {
  afterWork,
  describeRule,
  duringWork,
  localTime,
  workHours,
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
  it('derives after-work airing from the work times plus one hour of travel', () => {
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
    expect(occ[0]?.reason).toBe('Work ends 15:35 (work times) + 60 min travel');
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

describe('work times', () => {
  const work: ScheduleContext = {
    ...ctx,
    timetable: [
      { weekday: 1, start_time: '08:00:00', finish_time: '16:30:00' },
      { weekday: 3, start_time: null, finish_time: '12:00:00' },
    ],
  };

  it('reads start and finish, and assumes 08:00 when no start was saved', () => {
    expect(workHours('2027-01-11', work)).toMatchObject({
      start: '08:00',
      finish: '16:30',
      startAssumed: false,
    });
    expect(workHours('2027-01-13', work)).toMatchObject({ start: '08:00', startAssumed: true });
    expect(workHours('2027-01-12', work)).toBeNull();
  });

  it('knows when an instant is during work (start inclusive, finish exclusive)', () => {
    expect(duringWork(at('2027-01-11T07:00:00Z'), work)).not.toBeNull(); // 08:00 local
    expect(duringWork(at('2027-01-11T15:29:00Z'), work)).not.toBeNull(); // 16:29
    expect(duringWork(at('2027-01-11T15:30:00Z'), work)).toBeNull(); // 16:30
    expect(duringWork(at('2027-01-11T06:59:00Z'), work)).toBeNull(); // 07:59
    expect(duringWork(at('2027-01-12T10:00:00Z'), work)).toBeNull(); // Tuesday: no work
  });

  it('moves a time inside work hours to finish + travel', () => {
    expect(afterWork(at('2027-01-11T09:00:00Z'), work)?.at.toISOString()).toBe(
      '2027-01-11T16:30:00.000Z', // 17:30 local
    );
    expect(afterWork(at('2027-01-11T17:00:00Z'), work)).toBeNull();
  });

  it('never schedules a chore during work', () => {
    const occ = occurrencesBetween(
      chore('vacuum', { type: 'weekdays', days: [1, 2], time: '10:00' }),
      at('2027-01-11T00:00:00Z'),
      at('2027-01-13T00:00:00Z'),
      work,
    );
    expect(occ.map((o) => `${o.date} ${localTime(o.dueAt, tz)}`)).toEqual([
      '2027-01-11 17:30',
      '2027-01-12 10:00',
    ]);
    expect(occ[0]?.reason).toBe(
      'Every Monday, Tuesday at 10:00, moved after work (ends 16:30 + 60 min travel)',
    );
  });

  it('leaves days off alone', () => {
    const off: ScheduleContext = {
      ...work,
      exceptions: [
        { starts_on: '2027-01-11', ends_on: '2027-01-11', kind: 'holiday', finish_time: null },
      ],
    };
    const occ = occurrencesBetween(
      chore('vacuum', { type: 'weekdays', days: [1], time: '10:00' }),
      at('2027-01-11T00:00:00Z'),
      at('2027-01-12T00:00:00Z'),
      off,
    );
    expect(occ.map((o) => localTime(o.dueAt, tz))).toEqual(['10:00']);
  });
});
