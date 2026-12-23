/** The pure parts behind the car screens: costs, the document form, chargers and reminder text. */
import { cleanDomain, inAustria, parsePlace, parseStations, pointStatus } from './chargers';
import { costSummary } from './costs';
import { applyDocument, DOC_FIELDS, fromFound } from './docForm';
import { reminderText } from './status';
import { parseDecimal, parseEuroText, parseWhole } from './ui/fields';

jest.mock('expo-secure-store', () => ({}));

const car = {
  first_registration: '2021-03-15',
  category: 'M1',
  odometer_km: 40_000,
  odometer_on: '2026-06-01',
};

describe('running costs', () => {
  const cost = (id: string, values: Record<string, unknown>) => ({
    id,
    kind: 'fuel' as const,
    spent_on: '2026-12-01',
    amount_cents: 0,
    odometer_km: null,
    litres: null,
    kwh: null,
    ...values,
  });

  it('sums by kind, per month, per km and the full-tank consumption', () => {
    const costs = [
      cost('a', { spent_on: '2026-06-20', amount_cents: 7000, odometer_km: 40_000, litres: 45 }),
      cost('b', { spent_on: '2026-09-20', amount_cents: 6000, odometer_km: 40_800, litres: 40 }),
      cost('c', { spent_on: '2026-12-10', amount_cents: 5000, odometer_km: 41_600, litres: 40 }),
      cost('d', { kind: 'service', spent_on: '2026-10-01', amount_cents: 32_000 }),
      cost('old', { spent_on: '2025-01-01', amount_cents: 99_999 }),
      cost('future', { spent_on: '2027-01-01', amount_cents: 1 }),
    ];
    const s = costSummary(costs, '2026-12-20', 12);
    expect(s.count).toBe(4);
    expect(s.totalCents).toBe(50_000);
    expect(s.byKind).toEqual([
      { kind: 'service', cents: 32_000 },
      { kind: 'fuel', cents: 18_000 },
    ]);
    expect(s.perMonthCents).toBe(Math.round(50_000 / 12));
    // 1,600 km between the lowest and highest readings.
    expect(s.perKmCents).toBeCloseTo(50_000 / 1600);
    // The first fill-up is before the measured stretch: 80 l over 1,600 km.
    expect(s.litresPer100).toBeCloseTo(5);
    expect(s.kwhPer100).toBeNull();
    expect(s.entries.map((e) => e.id)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('has no per-month, per-km or consumption figures without enough data', () => {
    const s = costSummary([cost('a', { amount_cents: 500 })], '2026-12-20', null);
    expect(s.perMonthCents).toBeNull();
    expect(s.perKmCents).toBeNull();
    expect(s.litresPer100).toBeNull();
    expect(costSummary([], '2026-12-20', 3).totalCents).toBe(0);
  });
});

describe('the document form', () => {
  it('takes the readers’ found values and their lines', () => {
    const { values, sources } = fromFound({
      plate: { value: 'W-12345A', line: 'A W-12345A' },
      powerKw: { value: 81, line: 'P.2 81' },
      nextServiceDate: { value: '2028-03', line: 'Nächstes Service 03/2028' },
      junk: 'not found',
    });
    expect(values).toEqual({ plate: 'W-12345A', powerKw: 81, nextServiceDate: '2028-03-31' });
    expect(sources.plate).toBe('A W-12345A');
    expect(sources.junk).toBeUndefined();
  });

  it('has a field for every key the readers give', () => {
    const keys = (kind: keyof typeof DOC_FIELDS) => DOC_FIELDS[kind].map((f) => f.key);
    expect(keys('registration')).toEqual(
      expect.arrayContaining(['plate', 'firstRegistration', 'vin', 'fuel', 'powerKw', 'colour']),
    );
    expect(keys('inspection')).toEqual(
      expect.arrayContaining(['inspectedOn', 'nextDueMonth', 'odometerKm', 'passed']),
    );
    expect(keys('insurance')).toEqual(
      expect.arrayContaining(['insurer', 'mainDueDate', 'premiumCents', 'premiumPeriod']),
    );
  });

  it('fills the car from the Zulassungsschein', () => {
    const r = applyDocument(
      'registration',
      {
        plate: 'w-12345a',
        firstRegistration: '2021-03-15',
        make: 'VW',
        vin: 'wvwzzz1kzaw000001',
        fuel: 'diesel',
        powerKw: 81.4,
        colour: 'blau',
      },
      car,
      '2026-12-20',
      true,
    );
    expect(r.carValues).toEqual({
      plate: 'W-12345A',
      first_registration: '2021-03-15',
      make: 'VW',
      vin: 'WVWZZZ1KZAW000001',
      fuel: 'diesel',
      power_kw: 81,
    });
    expect(r.cost).toBeNull();
  });

  it('takes the new Pickerl month, or works it out from a passed inspection', () => {
    const punched = applyDocument(
      'inspection',
      { inspectedOn: '2026-12-10', nextDueMonth: '2027-12', odometerKm: 52_000, amountCents: 7900 },
      car,
      '2026-12-20',
      true,
    );
    expect(punched.carValues).toEqual({
      pickerl_due: '2027-12',
      odometer_km: 52_000,
      odometer_on: '2026-12-10',
    });
    expect(punched.cost).toEqual({ kind: 'pickerl', amountCents: 7900, spentOn: '2026-12-10' });

    const worked = applyDocument(
      'inspection',
      { inspectedOn: '2026-12-10' },
      car,
      '2026-12-20',
      true,
    );
    expect(worked.carValues.pickerl_due).toMatch(/^\d{4}-\d{2}$/);

    const failed = applyDocument(
      'inspection',
      { inspectedOn: '2026-12-10', passed: false },
      car,
      '2026-12-20',
      true,
    );
    expect(failed.carValues.pickerl_due).toBeUndefined();
  });

  it('sets the next service and adds the invoice to running costs', () => {
    const r = applyDocument(
      'service',
      {
        workshop: 'Autohaus Muster',
        date: '2026-11-05',
        totalCents: 42_050,
        odometerKm: 50_000,
        nextServiceDate: '2027-11-05',
        nextServiceKm: 80_000,
      },
      car,
      '2026-12-20',
      true,
    );
    expect(r.title).toBe('Autohaus Muster');
    expect(r.carValues).toEqual({
      service_due_on: '2027-11-05',
      service_due_km: 80_000,
      odometer_km: 50_000,
      odometer_on: '2026-11-05',
    });
    expect(r.cost).toEqual({ kind: 'service', amountCents: 42_050, spentOn: '2026-11-05' });
  });

  it('keeps the car as it is for an old document, and never moves the odometer back', () => {
    const kept = applyDocument(
      'service',
      { date: '2020-01-01', totalCents: 100 },
      car,
      '2026-12-20',
      false,
    );
    expect(kept.carValues).toEqual({});
    expect(kept.cost).toEqual({ kind: 'service', amountCents: 100, spentOn: '2020-01-01' });
    const older = applyDocument(
      'service',
      { date: '2025-01-01', odometerKm: 30_000 },
      car,
      '2026-12-20',
      true,
    );
    expect(older.carValues.odometer_km).toBeUndefined();
  });

  it('takes the insurer and renewal date from the policy', () => {
    const r = applyDocument(
      'insurance',
      {
        insurer: 'Musterversicherung',
        policyNo: 'K-123',
        startDate: '2025-03-01',
        mainDueDate: '2027-03-01',
        premiumCents: 52_000,
        premiumPeriod: 'year',
      },
      car,
      '2026-12-20',
      true,
    );
    expect(r.carValues).toEqual({
      insurer: 'Musterversicherung',
      policy_no: 'K-123',
      insurance_renews_on: '2027-03-01',
      premium_cents: 52_000,
      premium_period: 'year',
    });
  });
});

describe('chargers', () => {
  it('reads coordinates from what people paste', () => {
    expect(parsePlace('48.2082, 16.3738')).toEqual({ lat: 48.2082, lon: 16.3738 });
    expect(parsePlace('48,2082; 16,3738')).toEqual({ lat: 48.2082, lon: 16.3738 });
    expect(parsePlace('geo:47.0707,15.4395?z=15')).toEqual({ lat: 47.0707, lon: 15.4395 });
    expect(
      parsePlace('https://www.google.com/maps/place/Stephansplatz/@48.2085,16.3731,17z/data=x'),
    ).toEqual({ lat: 48.2085, lon: 16.3731 });
    expect(parsePlace('https://maps.apple.com/?ll=47.2692,11.4041&q=Innsbruck')).toEqual({
      lat: 47.2692,
      lon: 11.4041,
    });
    const dms = parsePlace(`48°12'29.5"N 16°22'25.7"E`)!;
    expect(dms.lat).toBeCloseTo(48.2082, 3);
    expect(dms.lon).toBeCloseTo(16.3738, 3);
    expect(parsePlace('Vienna')).toBeNull();
    expect(parsePlace('91.0, 16.0')).toBeNull();
  });

  it('knows Austria roughly and cleans the domain', () => {
    expect(inAustria({ lat: 48.2, lon: 16.37 })).toBe(true);
    expect(inAustria({ lat: 52.52, lon: 13.4 })).toBe(false);
    expect(cleanDomain(' https://My.Home.Local/path ')).toBe('my.home.local');
  });

  it('turns the register’s answer into stations, nearest first', () => {
    const stations = parseStations([
      {
        stationId: 'S2',
        countryId: 'AT',
        operatorId: 'X',
        operatorName: 'Far Energy',
        label: 'Far',
        distance: 3.2,
        points: [{ evseId: 'p1', capacityKw: 22, status: 'OCCUPIED', connectorType: ['STYPE2'] }],
      },
      {
        stationId: 'S1',
        countryId: 'AT',
        operatorId: 'X',
        operatorName: 'Near Energy',
        label: 'Near',
        street: 'Hauptstraße 1',
        postCode: '1010',
        city: 'Wien',
        location: { lat: 48.2, lon: 16.37 },
        distance: 0.4,
        openingHours: [
          { fromWeekday: 'MONDAY', toWeekday: 'SUNDAY', fromTime: '00:00', toTime: '24:00' },
        ],
        points: [
          {
            evseId: 'p1',
            capacityKw: 150,
            status: 'AVAILABLE',
            connectorType: [{ key: 'CCCS2', description: 'CCS' }],
            priceCentKwh: 59,
          },
          { evseId: 'p2', capacityKw: 50, status: 'out_of_order', connectorType: ['CG105'] },
        ],
      },
      { stationId: 'S3', stationStatus: 'INACTIVE', points: [] },
      'junk',
    ]);
    expect(stations.map((s) => s.name)).toEqual(['Near', 'Far']);
    const near = stations[0]!;
    expect(near.address).toBe('Hauptstraße 1, 1010 Wien');
    expect(near.maxKw).toBe(150);
    expect(near.free).toBe(1);
    expect(near.open247).toBe(true);
    expect(near.points.map((p) => p.plugs)).toEqual([['CCS'], ['CHAdeMO']]);
    expect(near.points[0]!.price).toBe('€0,59/kWh');
    expect(near.points[1]!.status).toBe('out');
    expect(stations[1]!.points[0]!.status).toBe('busy');
    expect(parseStations({ error: 'x' })).toEqual([]);
  });

  it('normalises point status', () => {
    expect(pointStatus('Available')).toBe('free');
    expect(pointStatus('RESERVED')).toBe('busy');
    expect(pointStatus('FAULTED')).toBe('out');
    expect(pointStatus(undefined)).toBe('unknown');
  });
});

describe('car reminder text', () => {
  const pickerl = {
    title: 'Pickerl for Golf',
    detail: 'Can be done from 1 Feb 2027.',
    due_on: '2027-03-31',
    window_from: '2027-02-01',
  };

  it('says when the window opens, how long is left, and when it was due', () => {
    expect(reminderText(pickerl, '2027-02-01')).toEqual({
      title: 'Pickerl for Golf: can be done from today',
      body: 'Due by 31 Mar 2027. Can be done from 1 Feb 2027.',
    });
    expect(reminderText(pickerl, '2027-03-24').title).toBe('Pickerl for Golf: in 7 days');
    expect(reminderText(pickerl, '2027-03-30').title).toBe('Pickerl for Golf: tomorrow');
    expect(reminderText(pickerl, '2027-03-31').title).toBe('Pickerl for Golf: today');
    expect(reminderText(pickerl, '2027-07-17').title).toBe('Pickerl for Golf: was due 31 Mar 2027');
    expect(reminderText({ ...pickerl, detail: null }, '2026-10-01')).toEqual({
      title: 'Pickerl for Golf: on 31 Mar 2027',
      body: 'Due 31 Mar 2027.',
    });
  });
});

describe('typed numbers', () => {
  it('reads decimals with a comma or a point, also mid-typing', () => {
    expect(parseDecimal('3,5')).toBe(3.5);
    expect(parseDecimal('3.5')).toBe(3.5);
    expect(parseDecimal('3,')).toBe(3);
    expect(parseDecimal('4')).toBe(4);
    expect(parseDecimal('1,6 ')).toBe(1.6);
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('3,5,1')).toBeNull();
  });

  it('reads whole km and euro amounts', () => {
    expect(parseWhole('52.340')).toBe(52_340);
    expect(parseWhole('52 340 km')).toBe(52_340);
    expect(parseEuroText('1.234,56')).toBe(123_456);
    expect(parseEuroText('89,90')).toBe(8_990);
  });
});
