import { AWAY_MS, finishedYesterday, greetingFor, isNewOpen, takeGreeting } from './greeting';

describe('daily greeting', () => {
  it('counts a cold start once', () => {
    expect(takeGreeting()).toBe(true);
    expect(takeGreeting()).toBe(false);
  });

  it('treats 15 minutes or more away as a new open', () => {
    expect(isNewOpen(null)).toBe(false);
    expect(isNewOpen(AWAY_MS - 1)).toBe(false);
    expect(isNewOpen(AWAY_MS)).toBe(true);
  });

  it('greets by the time of day', () => {
    expect(greetingFor(7)).toBe('Good morning');
    expect(greetingFor(13)).toBe('Good afternoon');
    expect(greetingFor(20)).toBe('Good evening');
    expect(greetingFor(2)).toBe('Hello');
  });

  it('counts what was finished on the local day before', () => {
    const now = new Date('2026-12-17T09:00:00.000Z');
    const done = [
      '2026-12-16T08:00:00.000Z',
      '2026-12-16T22:30:00.000Z', // 23:30 in Berlin: still the 16th
      '2026-12-16T23:30:00.000Z', // 00:30 on the 17th in Berlin
      '2026-12-17T07:00:00.000Z',
      '2026-12-10T08:00:00.000Z',
    ];
    expect(finishedYesterday(done, now, 'Europe/Berlin')).toBe(2);
    expect(finishedYesterday(done, now, 'UTC')).toBe(3);
  });
});
