/**
 * Nutrition charts. Colours were checked with the dataviz palette validator against the card
 * surface (#161E42): protein/carbs/fat pass every pair for colour-blind and normal vision, and
 * all marks clear 3:1. Text always uses text colours; a swatch next to it carries the identity.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, Line, Path, Pattern, Rect, Text as SvgText } from 'react-native-svg';

import { AppText, PixelIcon } from '@/components';
import type { Nutrition } from '@/db/schema';
import { colors, radius, space } from '@/theme';

import {
  energySplit,
  formatNutrient,
  NUTRIENT_SHORT,
  NUTRIENTS,
  type EnergyPart,
  type NutrientKey,
  type NutritionTotal,
} from '../nutrition';
import type { DayTotal } from '../periods';

export const chartColors = {
  protein: '#00a888',
  carbs: '#e76624',
  fat: '#9887ef',
  energy: '#338ced',
  /** Calories from nutrients someone didn't choose: a neutral grey, checked against the three above. */
  rest: '#6b6b6b',
  surface: colors.bg.raised,
  grid: colors.border.subtle,
  meterTrack: colors.border.subtle,
  meterFill: colors.accent.cyan,
} as const;

const FAMILY_COLOUR: Record<EnergyPart['family'], string> = {
  protein: chartColors.protein,
  carbs: chartColors.carbs,
  fat: chartColors.fat,
  rest: chartColors.rest,
};

const BAR_HEIGHT = 28;
const BAR_GAP = 2;
/** The narrowest block that prints its share inside. */
const LABEL_MIN_WIDTH = 36;

function Swatch({ colour }: { colour: string }) {
  return <View style={[styles.swatch, { backgroundColor: colour }]} />;
}

/**
 * Sugar and saturates are parts of carbs and fat: they wear the same colour with 45° stripes,
 * so colour-blind readers never have to tell more than three hues apart.
 */
function Stripes({ family }: { family: 'carbs' | 'fat' }) {
  return (
    <Pattern
      id={`stripes-${family}`}
      patternUnits="userSpaceOnUse"
      width={6}
      height={6}
      patternTransform="rotate(45)">
      <Rect x={0} y={0} width={6} height={6} fill={FAMILY_COLOUR[family]} />
      <Rect x={0} y={0} width={2} height={6} fill={chartColors.surface} />
    </Pattern>
  );
}

function striped(p: EnergyPart): p is EnergyPart & { family: 'carbs' | 'fat' } {
  return p.part && (p.family === 'carbs' || p.family === 'fat');
}

function partFill(p: EnergyPart): string {
  return striped(p) ? `url(#stripes-${p.family})` : FAMILY_COLOUR[p.family];
}

function PartSwatch({ part }: { part: EnergyPart }) {
  if (!striped(part)) return <Swatch colour={FAMILY_COLOUR[part.family]} />;
  return (
    <Svg width={12} height={12}>
      <Defs>
        <Stripes family={part.family} />
      </Defs>
      <Rect x={0} y={0} width={12} height={12} rx={3} fill={partFill(part)} />
    </Svg>
  );
}

function share(p: EnergyPart): string {
  return p.pct === 0 ? '<1%' : `${String(p.pct)}%`;
}

/**
 * Tall segmented bar: where the calories come from, split by the nutrients someone chose (see
 * energySplit). A solid block wide enough prints its share; the legend names the blocks in
 * order and gives the share only for blocks that could not print it. Nothing when none of the
 * chosen nutrients carries calories.
 */
export function CalorieSplitBar({
  total,
  keys,
}: {
  total: Pick<Nutrition, 'protein' | 'carbs' | 'sugars' | 'fat' | 'saturated_fat'>;
  keys: readonly NutrientKey[];
}) {
  const [width, setWidth] = useState(0);
  const parts = energySplit(total, keys);
  if (!parts) return null;
  if (parts.length === 0) {
    return (
      <AppText variant="caption" tone="secondary">
        No protein, carbohydrate or fat values yet.
      </AppText>
    );
  }
  const kcal = parts.reduce((sum, p) => sum + p.kcal, 0);
  const usable = Math.max(0, width - BAR_GAP * (parts.length - 1));
  const blocks: (EnergyPart & { x: number; w: number; printed: boolean })[] = [];
  for (const p of parts) {
    const prev = blocks.at(-1);
    const w = (usable * p.kcal) / kcal;
    blocks.push({
      ...p,
      x: prev ? prev.x + prev.w + BAR_GAP : 0,
      w,
      printed: !p.part && w >= LABEL_MIN_WIDTH,
    });
  }
  const stripeFamilies = [...new Set(parts.filter(striped).map((p) => p.family))];
  const label = parts
    .map(
      (p) =>
        `${p.label} ${share(p)}${p.grams === undefined ? '' : ` (${formatNutrient(p.grams, 'g')})`}`,
    )
    .join(', ');
  return (
    <View style={styles.macroWrap} accessible accessibilityLabel={`Calories from ${label}`}>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={BAR_HEIGHT}>
            {stripeFamilies.length > 0 ? (
              <Defs>
                {stripeFamilies.map((f) => (
                  <Stripes key={f} family={f} />
                ))}
              </Defs>
            ) : null}
            {blocks.map((b) => (
              <Rect
                key={b.key}
                x={b.x}
                y={0}
                width={Math.max(b.w, 1)}
                height={BAR_HEIGHT}
                rx={Math.min(4, b.w / 2)}
                fill={partFill(b)}
              />
            ))}
            {blocks.map((b) =>
              b.printed ? (
                <SvgText
                  key={`${b.key}-t`}
                  x={b.x + 6}
                  y={18}
                  fontSize={12}
                  fontWeight="700"
                  fill={b.family === 'rest' ? colors.text.primary : colors.text.onAccent}
                  textAnchor="start">
                  {share(b)}
                </SvgText>
              ) : null,
            )}
          </Svg>
        ) : (
          <View style={{ height: BAR_HEIGHT }} />
        )}
      </View>
      <View style={styles.legend}>
        {blocks.map((b) => (
          <View key={b.key} style={styles.legendItem}>
            <PartSwatch part={b} />
            <AppText variant="caption">
              {`${b.label}${b.grams === undefined ? '' : ` ${formatNutrient(b.grams, 'g')}`}${
                b.printed ? '' : ` · ${share(b)}`
              }`}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The nutrient each "of which" row belongs under. */
const PARENT_OF: Partial<Record<NutrientKey, NutrientKey>> = {
  saturated_fat: 'fat',
  sugars: 'carbs',
};

/**
 * One row per nutrient (only `keys` when given): amount against the target, the bar capped at
 * the target. "Of which" rows are indented only under their parent.
 */
export function MeterList({
  total,
  targets,
  keys,
}: {
  total: NutritionTotal;
  targets: Nutrition | null;
  keys?: readonly NutrientKey[];
}) {
  const shown = keys ? NUTRIENTS.filter((n) => keys.includes(n.key)) : NUTRIENTS;
  return (
    <View style={styles.meters}>
      {shown.map((n) => {
        const parent = PARENT_OF[n.key];
        const nested = !!n.sub && !!parent && shown.some((m) => m.key === parent);
        const value =
          n.key === 'energy_kcal' ? total.energy_kcal : total[n.key as keyof NutritionTotal];
        const target = targets?.[n.key];
        const v = typeof value === 'number' ? value : undefined;
        const ratio = v !== undefined && target ? v / target : null;
        const over = ratio !== null && ratio > 1.0001;
        return (
          <View key={n.key} style={[styles.meterRow, nested ? styles.sub : null]}>
            <View style={styles.meterHead}>
              <AppText variant={nested ? 'caption' : 'bodyStrong'} style={styles.flex}>
                {nested ? n.label : NUTRIENT_SHORT[n.key]}
              </AppText>
              <AppText variant="numeric" tone={over ? 'warning' : 'primary'}>
                {`${formatNutrient(v, n.unit)}${target ? ` / ${formatNutrient(target, n.unit)}` : ''}`}
              </AppText>
            </View>
            {ratio !== null ? (
              <View
                style={styles.track}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={`${n.label}: ${Math.round(ratio * 100)}% of target${over ? ', over target' : ''}`}
                accessibilityValue={{
                  min: 0,
                  max: 100,
                  now: Math.min(100, Math.round(ratio * 100)),
                }}>
                <View style={[styles.fill, { width: `${Math.min(100, ratio * 100)}%` }]} />
              </View>
            ) : null}
            {over ? (
              <View style={styles.overRow}>
                <PixelIcon name="warning" size={12} color={colors.accent.peach} />
                <AppText variant="caption" tone="warning">
                  {`${formatNutrient(v! - target!, n.unit)} over target`}
                </AppText>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Energy per day as columns, a dashed target line, tap a column to see its numbers. */
export function DailyBars({
  days,
  target,
  onOpenDay,
}: {
  days: readonly DayTotal[];
  target: number | null;
  onOpenDay: (key: string) => void;
}) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const height = 168;
  const top = 14;
  const bottom = 22;
  const left = 34;
  const plotH = height - top - bottom;
  const max = Math.max(target ?? 0, ...days.map((d) => d.total.energy_kcal), 100) * 1.08;
  const plotW = Math.max(0, width - left);
  const slot = days.length > 0 ? plotW / days.length : 0;
  const barW = Math.max(2, Math.min(24, slot - 2));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const sel = days.find((d) => d.key === selected) ?? null;
  const tickEvery = days.length <= 7 ? 1 : days.length <= 14 ? 2 : 7;

  const barPath = (x: number, v: number) => {
    const yTop = y(v);
    const base = top + plotH;
    const h = base - yTop;
    if (h <= 0.5) return '';
    const r = Math.min(4, barW / 2, h);
    return `M${x},${base} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${base} Z`;
  };

  return (
    <View style={styles.barsWrap}>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <View>
            {/* The drawing is decorative for screen readers (the columns below carry the
                labels); hidden on a View, which every platform understands. */}
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Svg width={width} height={height}>
                <Line
                  x1={left}
                  x2={width}
                  y1={top + plotH}
                  y2={top + plotH}
                  stroke={chartColors.grid}
                  strokeWidth={1}
                />
                <SvgText
                  x={left - 6}
                  y={top + plotH + 4}
                  fontSize={10}
                  fill={colors.text.secondary}
                  textAnchor="end">
                  0
                </SvgText>
                <SvgText
                  x={left - 6}
                  y={y(max / 1.08) + 4}
                  fontSize={10}
                  fill={colors.text.secondary}
                  textAnchor="end">
                  {String(Math.round(max / 1.08))}
                </SvgText>
                {days.map((d, i) => {
                  const x = left + i * slot + (slot - barW) / 2;
                  const isSel = d.key === selected;
                  return (
                    <Path
                      key={d.key}
                      d={barPath(x, d.total.energy_kcal)}
                      fill={chartColors.energy}
                      opacity={selected && !isSel ? 0.45 : 1}
                    />
                  );
                })}
                {target ? (
                  <>
                    <Line
                      x1={left}
                      x2={width}
                      y1={y(target)}
                      y2={y(target)}
                      stroke={colors.text.secondary}
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                    />
                    <SvgText
                      x={width}
                      y={y(target) - 4}
                      fontSize={10}
                      fill={colors.text.secondary}
                      textAnchor="end">
                      {`Target ${Math.round(target)}`}
                    </SvgText>
                  </>
                ) : null}
                {days.map((d, i) =>
                  i % tickEvery === 0 ? (
                    <SvgText
                      key={`${d.key}-l`}
                      x={left + i * slot + slot / 2}
                      y={height - 6}
                      fontSize={10}
                      fill={colors.text.secondary}
                      textAnchor="middle">
                      {days.length <= 7
                        ? d.date.toLocaleDateString(undefined, { weekday: 'narrow' })
                        : String(d.date.getDate())}
                    </SvgText>
                  ) : null,
                )}
              </Svg>
            </View>
            {/* Hit targets: the whole column, wider than the bar. */}
            <View style={[StyleSheet.absoluteFill, styles.hitRow, { left }]}>
              {days.map((d) => (
                <Pressable
                  key={d.key}
                  style={styles.hit}
                  onPress={() => setSelected((s) => (s === d.key ? null : d.key))}
                  accessibilityRole="button"
                  accessibilityLabel={`${d.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}: ${
                    d.total.entries > 0
                      ? `${Math.round(d.total.energy_kcal)} kcal`
                      : 'nothing logged'
                  }`}
                />
              ))}
            </View>
          </View>
        ) : (
          <View style={{ height }} />
        )}
      </View>
      {sel ? (
        <Pressable
          style={styles.tooltip}
          onPress={() => onOpenDay(sel.key)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${sel.key}`}>
          <View style={styles.flex}>
            <AppText variant="bodyStrong">
              {sel.date.toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'short',
              })}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {sel.total.entries === 0
                ? 'Nothing logged'
                : `${Math.round(sel.total.energy_kcal)} kcal · P ${formatNutrient(sel.total.protein, 'g')} · C ${formatNutrient(sel.total.carbs, 'g')} · F ${formatNutrient(sel.total.fat, 'g')}`}
            </AppText>
          </View>
          <AppText variant="caption" tone="info">
            Open day
          </AppText>
          <PixelIcon name="chevron" size={12} color={colors.accent.cyan} />
        </Pressable>
      ) : (
        <AppText variant="caption" tone="secondary">
          Tap a column for that day’s numbers.
        </AppText>
      )}
    </View>
  );
}

/** The same numbers as a table (screen readers, exact values). */
export function DailyTable({
  days,
  onOpenDay,
}: {
  days: readonly DayTotal[];
  onOpenDay: (key: string) => void;
}) {
  return (
    <View>
      <View style={[styles.tr, styles.th]}>
        <AppText variant="caption" tone="secondary" style={styles.tdDate}>
          Day
        </AppText>
        {['kcal', 'Protein', 'Carbs', 'Fat'].map((h) => (
          <AppText key={h} variant="caption" tone="secondary" style={styles.td}>
            {h}
          </AppText>
        ))}
      </View>
      {days.map((d) => (
        <Pressable
          key={d.key}
          onPress={() => onOpenDay(d.key)}
          style={styles.tr}
          accessibilityRole="button"
          accessibilityLabel={`Open ${d.date.toLocaleDateString()}`}>
          <AppText variant="caption" style={styles.tdDate}>
            {d.date.toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
          </AppText>
          {d.total.entries === 0 ? (
            <AppText variant="caption" tone="secondary" style={[styles.td, styles.tdWide]}>
              –
            </AppText>
          ) : (
            <>
              <AppText variant="numeric" style={styles.td}>
                {String(Math.round(d.total.energy_kcal))}
              </AppText>
              <AppText variant="numeric" style={styles.td}>
                {formatNutrient(d.total.protein, '')}
              </AppText>
              <AppText variant="numeric" style={styles.td}>
                {formatNutrient(d.total.carbs, '')}
              </AppText>
              <AppText variant="numeric" style={styles.td}>
                {formatNutrient(d.total.fat, '')}
              </AppText>
            </>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  macroWrap: { gap: space.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  meters: { gap: space.md },
  meterRow: { gap: 4 },
  sub: { paddingLeft: space.lg },
  meterHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: chartColors.meterTrack,
    overflow: 'hidden',
  },
  fill: { height: 8, borderRadius: 4, backgroundColor: chartColors.meterFill },
  overRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  barsWrap: { gap: space.sm },
  hitRow: { flexDirection: 'row' },
  hit: { flex: 1 },
  tooltip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.chip,
    backgroundColor: colors.bg.sunken,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
    minHeight: 36,
  },
  th: { borderBottomColor: colors.border.control },
  tdDate: { flex: 1.6 },
  td: { flex: 1, textAlign: 'right' },
  tdWide: { flex: 4 },
});
