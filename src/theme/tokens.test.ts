import { contrastRatio } from './contrast';
import { colors } from './tokens';

const surfaces = Object.entries(colors.bg);

describe('colour contrast', () => {
  it.each(surfaces)('body text on %s meets 4.5:1', (_name, surface) => {
    expect(contrastRatio(colors.text.primary, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.text.secondary, surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(surfaces)('accent text and icons on %s meet 4.5:1', (_name, surface) => {
    for (const accent of Object.values(colors.accent)) {
      expect(contrastRatio(accent, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('text on filled accents meets 4.5:1', () => {
    for (const accent of Object.values(colors.accent)) {
      expect(contrastRatio(colors.text.onAccent, accent)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(surfaces)('control outlines on %s meet the 3:1 non-text minimum', (_name, surface) => {
    expect(contrastRatio(colors.border.control, surface)).toBeGreaterThanOrEqual(3);
  });

  it('computes the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});
