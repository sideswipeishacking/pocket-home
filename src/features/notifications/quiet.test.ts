import { afterQuietHours, inQuietHours } from './quiet';

const tz = 'Europe/Vienna';

describe('quiet hours 21:30–06:00', () => {
  it('knows what is inside the window across midnight', () => {
    expect(inQuietHours(new Date('2027-01-13T21:00:00Z'), '21:30', '06:00', tz)).toBe(true); // 22:00 local
    expect(inQuietHours(new Date('2027-01-14T04:59:00Z'), '21:30', '06:00', tz)).toBe(true); // 05:59
    expect(inQuietHours(new Date('2027-01-14T05:00:00Z'), '21:30', '06:00', tz)).toBe(false); // 06:00
    expect(inQuietHours(new Date('2027-01-13T17:00:00Z'), '21:30', '06:00', tz)).toBe(false); // 18:00
  });

  it('moves a reminder to the end of quiet hours', () => {
    expect(
      afterQuietHours(new Date('2027-01-13T21:00:00Z'), '21:30', '06:00', tz).toISOString(),
    ).toBe('2027-01-14T05:00:00.000Z');
    expect(
      afterQuietHours(new Date('2027-01-14T03:00:00Z'), '21:30', '06:00', tz).toISOString(),
    ).toBe('2027-01-14T05:00:00.000Z');
    const free = new Date('2027-01-13T17:00:00Z');
    expect(afterQuietHours(free, '21:30', '06:00', tz)).toBe(free);
  });
});
