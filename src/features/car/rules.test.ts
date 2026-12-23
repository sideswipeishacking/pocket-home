import { autoDeadlines, reminderDates, type CarFacts } from './deadlines';
import {
  addMonths,
  austauschHint,
  checkQuote,
  dateForKm,
  insuranceCancelBy,
  licenceDue,
  nextPickerlDue,
  nextRenewal,
  pickerlWindow,
  suggestPickerlDue,
  treadVerdict,
  tyreAgeYears,
  vignetteBuyOnlineBy,
} from './rules';

describe('Pickerl window', () => {
  it('old rules: from the month before to the end of the 4th month after', () => {
    expect(pickerlWindow('2026-12')).toEqual({
      earliest: '2026-11-01',
      dueEnd: '2026-12-31',
      latest: '2027-04-30',
      rule: 'old',
    });
  });

  it('stickers due January to October 2027 keep the overrun, but only until November', () => {
    // ÖAMTC's example: October 2027 can be inspected 1 June to 30 November 2027.
    expect(pickerlWindow('2027-10')).toEqual({
      earliest: '2027-06-01',
      dueEnd: '2027-10-31',
      latest: '2027-11-30',
      rule: 'transition',
    });
    expect(pickerlWindow('2027-03')).toMatchObject({
      earliest: '2027-02-01',
      latest: '2027-07-31',
    });
    // Four months early is only possible once the new rules are in force.
    expect(pickerlWindow('2027-08').earliest).toBe('2027-05-19');
  });

  it('from November 2027: up to 4 months early and no overrun', () => {
    expect(pickerlWindow('2028-03')).toEqual({
      earliest: '2027-11-01',
      dueEnd: '2028-03-31',
      latest: '2028-03-31',
      rule: 'new',
    });
  });
});

describe('Pickerl schedule', () => {
  it('a car moves from 3-2-1 to 4-2-2-2-1 after 19 May 2027', () => {
    // First registered March 2024: the first sticker would have been 2027-03 (old rules).
    expect(suggestPickerlDue('2024-03-15', 'M1', '2026-12-20')).toBe('2027-03');
    // Registered June 2024: due 2028-06 at age 4 under the new rules.
    expect(suggestPickerlDue('2024-06-15', 'M1', '2026-12-20')).toBe('2028-06');
    // After age 10 it is every year.
    expect(nextPickerlDue('2016-04-01', '2028-04', 'M1')).toBe('2029-04');
    expect(nextPickerlDue('2020-04-01', '2028-04', 'M1')).toBe('2030-04');
    expect(nextPickerlDue('2010-04-01', '2026-04', 'M1')).toBe('2027-04');
  });

  it('light vans stay on 3-2-1, other classes need the sticker date', () => {
    expect(nextPickerlDue('2023-05-01', '2026-05', 'N1')).toBe('2028-05');
    expect(nextPickerlDue('2023-05-01', '2028-05', 'N1')).toBe('2029-05');
    expect(suggestPickerlDue('2023-05-01', 'N3', '2026-12-20')).toBeNull();
  });

  it('points out the free replacement sticker for ages the new schedule skips', () => {
    expect(austauschHint('2022-07-01', '2027-07', 'M1')).toBe(true); // age 5
    expect(austauschHint('2021-07-01', '2027-07', 'M1')).toBe(false); // age 6 stays
    expect(austauschHint('2024-03-01', '2027-03', 'M1')).toBe(false); // due before the change
    expect(austauschHint('2022-07-01', '2027-07', 'N1')).toBe(false);
  });
});

describe('dates and limits', () => {
  it('month arithmetic keeps the day or falls back to the last one', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-03-31', -1)).toBe('2028-02-29');
  });

  it('insurance: cancel a month before the insurance year ends', () => {
    expect(nextRenewal('2023-03-01', '2026-12-20')).toBe('2027-03-01');
    expect(insuranceCancelBy('2027-03-01')).toBe('2027-01-28');
  });

  it('vignette: online purchases start 18 days later', () => {
    expect(vignetteBuyOnlineBy('2028-01-31')).toBe('2028-01-14');
  });

  it('licences: 15 years for cards from 2013, older ones by 19 January 2033', () => {
    expect(licenceDue('2015-06-10')).toBe('2030-06-10');
    expect(licenceDue('2009-02-01')).toBe('2033-01-19');
    expect(licenceDue(null)).toBe('2033-01-19');
  });

  it('tyres: tread limits and DOT age', () => {
    expect(treadVerdict('winter', 3.5)).toBe('too_low');
    expect(treadVerdict('winter', 4.5)).toBe('low');
    expect(treadVerdict('summer', 3)).toBe('ok');
    expect(tyreAgeYears('2321', '2026-12-20')).toBe(5);
    expect(tyreAgeYears('5999', '2026-12-20')).toBeNull();
    expect(tyreAgeYears('0130', '2026-12-20')).toBeNull();
  });

  it('estimates when a km limit is reached from the usual driving', () => {
    const readings = [
      { on: '2026-01-01', km: 40_000 },
      { on: '2026-12-01', km: 52_000 },
    ];
    // 12,000 km in 334 days: about 36 km a day, so 3,000 more km take ~84 days.
    expect(dateForKm(55_000, readings)).toBe('2027-02-23');
    expect(dateForKm(55_000, readings.slice(0, 1))).toBeNull();
  });

  it('quotes: up to 10 % is fine, over 15 % the workshop should have asked', () => {
    expect(checkQuote(100_00, 109_00)?.level).toBe('within');
    expect(checkQuote(100_00, 112_00)?.level).toBe('note');
    expect(checkQuote(100_00, 120_00)).toEqual({ overrunPercent: 20, level: 'over' });
    expect(checkQuote(0, 50_00)).toBeNull();
  });
});

describe('a car’s deadlines', () => {
  const car: CarFacts = {
    id: 'c1',
    name: 'Golf',
    plate: 'W-12345A',
    category: 'M1',
    first_registration: '2019-03-14',
    pickerl_due: '2027-03',
    service_due_on: '2027-06-01',
    service_due_km: 60_000,
    insurer: 'Example Versicherung',
    insurance_renews_on: '2024-03-01',
    vignette_kind: 'annual',
    vignette_until: '2027-01-31',
    plate_kind: 'normal',
    wunsch_until: null,
    plates_deposited_on: null,
    tyres: { on_car: 'winter' },
    kit: { vest: true, first_aid_until: '2027-08' },
    warranties: [
      { id: 'w1', label: 'Battery warranty', until_on: '2027-03-14', until_km: 160_000 },
    ],
    archived_at: null,
  };
  const readings = [
    { on: '2026-01-01', km: 50_000 },
    { on: '2026-12-01', km: 58_000 },
  ];
  const list = autoDeadlines(car, readings, '2026-12-20');
  const by = (key: string) => list.find((d) => d.key === key);

  it('works out each deadline from the details', () => {
    expect(list.map((d) => d.key)).toEqual([
      'pickerl',
      'service',
      'insurance',
      'vignette',
      'tyres',
      'first_aid',
      'warranty:w1',
    ]);
    expect(by('pickerl')).toMatchObject({ due_on: '2027-03-31', window_from: '2027-02-01' });
    expect(by('pickerl')!.detail).toContain('31 Jul 2027');
    // 2,000 km to go at ~24 km a day comes before 1 June.
    expect(by('service')!.due_on < '2027-06-01').toBe(true);
    expect(by('service')!.due_km).toBe(60_000);
    expect(by('insurance')!.due_on).toBe('2027-01-28');
    expect(by('vignette')!.detail).toContain('14 Jan 2027');
    expect(by('tyres')).toMatchObject({ kind: 'tyres_summer', due_on: '2027-04-16' });
    expect(by('first_aid')!.due_on).toBe('2027-08-31');
    expect(by('warranty:w1')!.due_on).toBe('2027-03-14');
  });

  it('reminds on the chosen days before, never in the past', () => {
    expect(reminderDates(by('pickerl')!, '2026-12-20')).toEqual([
      '2027-02-01',
      '2027-03-01',
      '2027-03-24',
      '2027-03-31',
      '2027-07-17',
    ]);
    expect(reminderDates({ due_on: '2026-12-25', remind_days: [30, 7, 0] }, '2026-12-20')).toEqual([
      '2026-12-25',
    ]);
  });

  it('a car taken off the list has no deadlines', () => {
    expect(
      autoDeadlines({ ...car, archived_at: '2026-12-01T00:00:00.000Z' }, [], '2026-12-20'),
    ).toEqual([]);
  });

  it('summer tyres in winter are due at once', () => {
    const summer = autoDeadlines({ ...car, tyres: { on_car: 'summer' } }, [], '2026-12-20');
    expect(summer.find((d) => d.key === 'tyres')).toMatchObject({
      kind: 'tyres_winter',
      due_on: '2026-12-20',
    });
  });
});
