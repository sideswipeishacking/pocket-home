/**
 * XP and levels, derived only from history: nothing is stored as a score, so undoing something
 * takes its XP away again and every device computes the same number from the same rows.
 *
 * Sources and amounts (XP_RULES): a finished task 10, a ticked checklist step (weekend prep) 5,
 * a logged meal 5, a logged food 3, a confirmed receipt 15, a new product 4. The high-volume
 * sources count only up to a daily cap (UTC day), so importing 40 products or a long food diary
 * doesn't jump five levels at once.
 *
 * Level curve: level L needs 40 × L XP to reach L + 1 (40, 80, 120, …), so reaching level L takes
 * 20 × L × (L − 1) XP in total. With a few tasks a day, level 2 comes on the first day, level 5
 * within the first week, level 10 in about a month and level 22 (the last decoration) after
 * roughly half a year.
 */

export const XP_RULES = {
  task: 10,
  checklistStep: 5,
  meal: 5,
  food: 3,
  receipt: 15,
  product: 4,
} as const;

/** At most this many of each source count per day (UTC). Sources not listed have no cap. */
export const DAILY_CAPS = {
  meal: 5,
  food: 15,
  receipt: 3,
  product: 10,
} as const;

export type XpSource = keyof typeof XP_RULES;

/** What the XP is computed from: one ISO timestamp per event (or a plain count). */
export type XpHistory = {
  /** completed_at of each finished task occurrence. */
  tasks: readonly string[];
  /** Number of ticked checklist steps (weekend prep), across all occurrences. */
  checklistSteps: number;
  /** eaten_at of each meal. */
  meals: readonly string[];
  /** eaten_at of each food log entry. */
  foods: readonly string[];
  /** confirmed_at (or created_at) of each confirmed receipt. */
  receipts: readonly string[];
  /** created_at of each product. */
  products: readonly string[];
};

export type XpBreakdown = Record<XpSource, number>;

export type LevelInfo = {
  /** Current level, from 1. */
  level: number;
  /** XP earned inside the current level. */
  intoLevel: number;
  /** XP the current level spans (from this level to the next): 40 × level. */
  levelXp: number;
  /** Total XP at which the next level starts. */
  nextLevelXp: number;
  /** XP still missing for the next level. */
  toNextLevel: number;
  /** 0..1 through the current level. */
  progress: number;
};

export type XpSummary = LevelInfo & {
  /** Total XP. */
  xp: number;
  breakdown: XpBreakdown;
  /** Latest timestamped event (ISO), or null. Used to tell fresh level-ups from synced history. */
  latestAt: string | null;
};

const PER_LEVEL = 40;

/** XP needed to go from `level` to `level + 1`. */
export function levelSpan(level: number): number {
  return PER_LEVEL * Math.max(1, Math.floor(level));
}

/** Total XP at which `level` starts (level 1 starts at 0). */
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.floor(level));
  return (PER_LEVEL / 2) * l * (l - 1);
}

export function levelForXp(xp: number): LevelInfo {
  const total = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  // Closed form of 20·L·(L−1) ≤ xp, then nudged for floating point at the boundaries.
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + total / 5)) / 2));
  while (xpForLevel(level + 1) <= total) level += 1;
  while (level > 1 && xpForLevel(level) > total) level -= 1;
  const start = xpForLevel(level);
  const span = levelSpan(level);
  const intoLevel = total - start;
  return {
    level,
    intoLevel,
    levelXp: span,
    nextLevelXp: start + span,
    toNextLevel: start + span - total,
    progress: intoLevel / span,
  };
}

/** How many of the events count once each day keeps at most `cap`. */
function cappedCount(timestamps: readonly string[], cap: number | undefined): number {
  if (cap === undefined) return timestamps.length;
  const perDay = new Map<string, number>();
  let counted = 0;
  for (const at of timestamps) {
    const day = at.slice(0, 10);
    const n = perDay.get(day) ?? 0;
    if (n < cap) counted += 1;
    perDay.set(day, n + 1);
  }
  return counted;
}

export function xpBreakdown(history: XpHistory): XpBreakdown {
  return {
    task: history.tasks.length * XP_RULES.task,
    checklistStep: Math.max(0, history.checklistSteps) * XP_RULES.checklistStep,
    meal: cappedCount(history.meals, DAILY_CAPS.meal) * XP_RULES.meal,
    food: cappedCount(history.foods, DAILY_CAPS.food) * XP_RULES.food,
    receipt: cappedCount(history.receipts, DAILY_CAPS.receipt) * XP_RULES.receipt,
    product: cappedCount(history.products, DAILY_CAPS.product) * XP_RULES.product,
  };
}

function latest(history: XpHistory): string | null {
  let max: string | null = null;
  for (const list of [
    history.tasks,
    history.meals,
    history.foods,
    history.receipts,
    history.products,
  ]) {
    for (const at of list) if (max === null || at > max) max = at;
  }
  return max;
}

export function summariseXp(history: XpHistory): XpSummary {
  const breakdown = xpBreakdown(history);
  const xp = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return { xp, breakdown, latestAt: latest(history), ...levelForXp(xp) };
}

export const emptyHistory: XpHistory = {
  tasks: [],
  checklistSteps: 0,
  meals: [],
  foods: [],
  receipts: [],
  products: [],
};

/**
 * Whether a rise to `level` deserves the level-up celebration. History that arrives by sync
 * (a fresh sign-in, another device) also raises the level; that is recorded quietly unless
 * something was earned in the last few minutes.
 */
export function shouldCelebrateLevel({
  level,
  lastSeen,
  latestAt,
  lastLocalXpAt,
  now,
}: {
  level: number;
  /** Level stored in meta, or null the first time. */
  lastSeen: number | null;
  latestAt: string | null;
  /** Date.now() of the last XP earned on this device in this session, or null. */
  lastLocalXpAt: number | null;
  now: number;
}): boolean {
  if (lastSeen === null || level <= lastSeen) return false;
  if (lastLocalXpAt !== null && now - lastLocalXpAt < 60_000) return true;
  if (latestAt === null) return false;
  const at = Date.parse(latestAt);
  return Number.isFinite(at) && now - at < 5 * 60_000;
}
