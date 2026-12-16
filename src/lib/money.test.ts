import { centsInput, parseMoney } from './money';

describe('parseMoney', () => {
  it('reads comma and dot decimals', () => {
    expect(parseMoney('1,89')).toBe(189);
    expect(parseMoney('1.89')).toBe(189);
    expect(parseMoney('€ 2')).toBe(200);
    expect(parseMoney('12,5')).toBe(1250);
  });
  it('rejects junk', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1,899')).toBeNull();
  });
  it('round-trips for inputs', () => {
    expect(centsInput(189)).toBe('1,89');
    expect(centsInput(null)).toBe('');
  });
});
