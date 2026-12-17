import { decorationUnlocks } from './levels';
import {
  DAILY_CAPS,
  emptyHistory,
  levelForXp,
  levelSpan,
  shouldCelebrateLevel,
  summariseXp,
  XP_RULES,
  xpForLevel,
} from './xp';

const at = (day: number, hour = 12) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`;
const times = (n: number, day = 1) => Array.from({ length: n }, (_, i) => at(day, i % 24));

describe('level curve', () => {
  it('starts at level 1 with nothing earned', () => {
    expect(levelForXp(0)).toEqual({
      level: 1,
      intoLevel: 0,
      levelXp: 40,
      nextLevelXp: 40,
      toNextLevel: 40,
      progress: 0,
    });
  });

  it('needs 40 × level XP for each next level', () => {
    expect([1, 2, 3, 10].map(levelSpan)).toEqual([40, 80, 120, 400]);
    expect([1, 2, 3, 4, 5].map(xpForLevel)).toEqual([0, 40, 120, 240, 400]);
  });

  it('changes level exactly at the thresholds', () => {
    for (let level = 1; level <= 40; level += 1) {
      const start = xpForLevel(level);
      expect(levelForXp(start).level).toBe(level);
      expect(levelForXp(start).intoLevel).toBe(0);
      if (start > 0) expect(levelForXp(start - 1).level).toBe(level - 1);
    }
  });

  it('reports progress inside the level', () => {
    const info = levelForXp(150); // level 3 starts at 120 and spans 120
    expect(info).toMatchObject({ level: 3, intoLevel: 30, levelXp: 120, nextLevelXp: 240 });
    expect(info.toNextLevel).toBe(90);
    expect(info.progress).toBeCloseTo(0.25);
  });

  it('treats bad input as zero', () => {
    expect(levelForXp(-5).level).toBe(1);
    expect(levelForXp(Number.NaN).level).toBe(1);
  });

  it('makes early levels quick and later ones slower', () => {
    const tasksFor = (level: number) => Math.ceil(xpForLevel(level) / XP_RULES.task);
    expect(tasksFor(2)).toBe(4);
    expect(tasksFor(5)).toBe(40);
    // Every decoration is reachable, and the last one takes real time (hundreds of tasks).
    const last = decorationUnlocks[decorationUnlocks.length - 1]!.level;
    expect(tasksFor(last)).toBeGreaterThan(500);
  });
});

describe('XP from history', () => {
  it('is zero for an empty history', () => {
    const s = summariseXp(emptyHistory);
    expect(s.xp).toBe(0);
    expect(s.level).toBe(1);
    expect(s.latestAt).toBeNull();
  });

  it('adds every source with its own amount', () => {
    const s = summariseXp({
      tasks: [at(1), at(2)],
      checklistSteps: 3,
      meals: [at(3)],
      foods: [at(3), at(3, 13)],
      receipts: [at(4)],
      products: [at(5)],
    });
    expect(s.breakdown).toEqual({
      task: 20,
      checklistStep: 15,
      meal: 5,
      food: 6,
      receipt: 15,
      product: 4,
    });
    expect(s.xp).toBe(65);
    expect(s.level).toBe(2);
    expect(s.latestAt).toBe(at(5));
  });

  it('caps the high-volume sources per day', () => {
    const s = summariseXp({
      ...emptyHistory,
      products: [...times(30, 1), ...times(2, 2)],
      foods: times(40, 3),
    });
    expect(s.breakdown.product).toBe((DAILY_CAPS.product + 2) * XP_RULES.product);
    expect(s.breakdown.food).toBe(DAILY_CAPS.food * XP_RULES.food);
  });

  it('does not cap finished tasks', () => {
    expect(summariseXp({ ...emptyHistory, tasks: times(50) }).breakdown.task).toBe(500);
  });
});

describe('level-up celebration', () => {
  const now = Date.parse('2026-12-17T10:00:00.000Z');

  it('stays quiet the first time (nothing seen yet) and when the level did not rise', () => {
    const base = { latestAt: new Date(now).toISOString(), lastLocalXpAt: now, now };
    expect(shouldCelebrateLevel({ ...base, level: 4, lastSeen: null })).toBe(false);
    expect(shouldCelebrateLevel({ ...base, level: 4, lastSeen: 4 })).toBe(false);
    expect(shouldCelebrateLevel({ ...base, level: 3, lastSeen: 4 })).toBe(false);
  });

  it('celebrates a rise caused by something just earned', () => {
    expect(
      shouldCelebrateLevel({
        level: 5,
        lastSeen: 4,
        latestAt: null,
        lastLocalXpAt: now - 2_000,
        now,
      }),
    ).toBe(true);
    expect(
      shouldCelebrateLevel({
        level: 5,
        lastSeen: 4,
        latestAt: new Date(now - 60_000).toISOString(),
        lastLocalXpAt: null,
        now,
      }),
    ).toBe(true);
  });

  it('records old synced history quietly', () => {
    expect(
      shouldCelebrateLevel({
        level: 9,
        lastSeen: 1,
        latestAt: new Date(now - 3 * 86_400_000).toISOString(),
        lastLocalXpAt: null,
        now,
      }),
    ).toBe(false);
  });
});
