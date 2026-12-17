/**
 * Levels and what they unlock. Shared by the Today rewards (level-up celebration) and the
 * dollhouse on Home (which draws every unlocked decoration).
 */

export type HouseDecoration =
  | 'flowers'
  | 'mailbox'
  | 'cat'
  | 'string-lights'
  | 'tree'
  | 'bird-house'
  | 'flag'
  | 'pond'
  | 'solar-panels'
  | 'balloons'
  | 'telescope'
  | 'fireworks';

export type DecorationUnlock = { level: number; id: HouseDecoration; label: string };

/** In unlock order. Level 1 starts with nothing extra, so the first level-up already pays off. */
export const decorationUnlocks: readonly DecorationUnlock[] = [
  { level: 2, id: 'flowers', label: 'Flower boxes' },
  { level: 3, id: 'mailbox', label: 'Mailbox' },
  { level: 4, id: 'cat', label: 'A house cat' },
  { level: 5, id: 'string-lights', label: 'String lights' },
  { level: 6, id: 'tree', label: 'Garden tree' },
  { level: 7, id: 'bird-house', label: 'Bird house' },
  { level: 8, id: 'flag', label: 'Roof flag' },
  { level: 10, id: 'pond', label: 'Garden pond' },
  { level: 12, id: 'solar-panels', label: 'Solar panels' },
  { level: 15, id: 'balloons', label: 'Party balloons' },
  { level: 18, id: 'telescope', label: 'Roof telescope' },
  { level: 22, id: 'fireworks', label: 'Fireworks at night' },
];

export function unlockedDecorations(level: number): HouseDecoration[] {
  return decorationUnlocks.filter((d) => d.level <= level).map((d) => d.id);
}

/** The decoration a level unlocks, if any (for the level-up celebration). */
export function unlockAt(level: number): DecorationUnlock | null {
  return decorationUnlocks.find((d) => d.level === level) ?? null;
}

/** The next decoration still to unlock above this level. */
export function nextUnlock(level: number): DecorationUnlock | null {
  return decorationUnlocks.find((d) => d.level > level) ?? null;
}
