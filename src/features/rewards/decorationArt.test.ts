import { DECORATION_PALETTE, decorationArt, decorationRuns } from './decorationArt';
import { decorationUnlocks, nextUnlock, unlockAt } from './levels';

describe('decoration art', () => {
  it('has a 12×12 sprite for every unlockable decoration', () => {
    for (const { id } of decorationUnlocks) {
      const art = decorationArt[id];
      expect(art).toHaveLength(12);
      for (const row of art) expect(row).toHaveLength(12);
    }
  });

  it('uses only palette colours', () => {
    for (const art of Object.values(decorationArt)) {
      for (const ch of art.join('')) {
        if (ch !== '.') expect(DECORATION_PALETTE[ch]).toBeDefined();
      }
    }
  });

  it('merges same-coloured pixels into runs', () => {
    expect(decorationRuns(['.rr.gg', 'r.....'])).toEqual([
      { x: 1, y: 0, width: 2, colour: DECORATION_PALETTE.r },
      { x: 4, y: 0, width: 2, colour: DECORATION_PALETTE.g },
      { x: 0, y: 1, width: 1, colour: DECORATION_PALETTE.r },
    ]);
  });

  it('shows what a level unlocks, or the next unlock', () => {
    expect(unlockAt(4)?.id).toBe('cat');
    expect(unlockAt(9)).toBeNull();
    expect(nextUnlock(9)?.level).toBe(10);
  });
});
