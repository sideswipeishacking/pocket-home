import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  ListRow,
  ProgressBar,
  Screen,
  SectionHeader,
  Sheet,
  SyncPill,
  SliderField,
} from '@/components';
import { TabHeader } from '@/components/TabHeader';
import { useDbQuery } from '@/db/useDbQuery';
import { monthKey, monthlyHistory, queryMoney, setBudget } from '@/features/money/repo';
import { useFeatures } from '@/features/modules/useFeatures';
import { centsInput, formatCents, parseMoney } from '@/lib/money';
import { useLayout } from '@/lib/useLayout';
import { colors, radius, space } from '@/theme';

function monthLabel(key: string) {
  return new Date(`${key}T12:00:00`).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function shiftMonth(key: string, by: number) {
  const d = new Date(`${key}T12:00:00`);
  return monthKey(new Date(d.getFullYear(), d.getMonth() + by, 1));
}

export default function Money() {
  const { isTabletLayout } = useLayout();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [editing, setEditing] = useState(false);
  const [budgetText, setBudgetText] = useState('');
  const { on } = useFeatures();
  const budgetOn = on['money.budget'];
  const tripBudgetOn = on['shop.prices'];
  const data = useDbQuery(
    () => ({ ...queryMoney(month), history: monthlyHistory(new Date(`${month}T12:00:00`)) }),
    ['receipts', 'budgets', 'shopping_lists'],
    [month],
  );
  const budget = budgetOn ? (data.budget?.amount_cents ?? null) : null;
  const ratio = budget ? data.spent / budget : 0;
  const isCurrent = month === monthKey(new Date());
  const max = Math.max(
    1,
    ...data.history.map((h) => Math.max(h.spent, budgetOn ? (h.budget ?? 0) : 0)),
  );

  const summary = (
    <Card testID="money-summary">
      <View style={styles.monthRow}>
        <IconButton
          icon="back"
          accessibilityLabel="Previous month"
          onPress={() => setMonth(shiftMonth(month, -1))}
        />
        <AppText variant="heading" center style={styles.flex}>
          {monthLabel(month)}
        </AppText>
        <View style={isCurrent ? styles.hidden : null}>
          <IconButton
            icon="chevron"
            accessibilityLabel="Next month"
            onPress={() => (isCurrent ? undefined : setMonth(shiftMonth(month, 1)))}
          />
        </View>
      </View>
      <AppText variant="caption" tone="secondary">
        Spent (confirmed receipts)
      </AppText>
      <AppText variant="amount" testID="money-spent" numberOfLines={1} adjustsFontSizeToFit>
        {formatCents(data.spent)}
      </AppText>
      {budget !== null ? (
        <>
          <ProgressBar
            value={ratio}
            label="Budget used"
            valueText={`${Math.round(ratio * 100)}% of ${formatCents(budget)}`}
            colour={ratio > 0.9 ? colors.accent.peach : colors.accent.mint}
          />
          <AppText tone={ratio > 1 ? 'danger' : 'secondary'}>
            {ratio > 1
              ? `${formatCents(data.spent - budget)} over the ${formatCents(budget)} budget`
              : `${formatCents(budget - data.spent)} left of ${formatCents(budget)}`}
          </AppText>
        </>
      ) : budgetOn ? (
        <AppText tone="secondary">No budget set for this month.</AppText>
      ) : null}
      {budgetOn ? (
        <Button
          label={budget !== null ? 'Change monthly budget' : 'Set monthly budget'}
          variant="secondary"
          icon="edit"
          onPress={() => {
            setBudgetText(centsInput(budget));
            setEditing(true);
          }}
          testID="money-set-budget"
        />
      ) : null}
    </Card>
  );

  const chart = !on['money.history'] ? null : (
    <Card>
      <SectionHeader title="Last 6 months" icon="calendar" iconColour={colors.accent.lilac} />
      <View
        style={styles.chart}
        accessible
        accessibilityLabel={data.history
          .map(
            (h) =>
              `${monthLabel(h.month)}: ${formatCents(h.spent)}${budgetOn && h.budget !== null ? ` of ${formatCents(h.budget)}` : ''}`,
          )
          .join('. ')}>
        {data.history.map((h) => {
          const over = budgetOn && h.budget !== null && h.spent > h.budget;
          return (
            <View key={h.month} style={styles.barCol}>
              <View style={styles.barTrack}>
                {budgetOn && h.budget !== null ? (
                  <View style={[styles.budgetLine, { bottom: `${(h.budget / max) * 100}%` }]} />
                ) : null}
                <View
                  style={[
                    styles.bar,
                    {
                      height: `${(h.spent / max) * 100}%`,
                      backgroundColor: over
                        ? colors.accent.danger
                        : h.month === month
                          ? colors.accent.cyan
                          : colors.accent.lilac,
                    },
                  ]}
                />
              </View>
              <AppText variant="caption" tone="secondary">
                {new Date(`${h.month}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}
              </AppText>
            </View>
          );
        })}
      </View>
      <AppText variant="caption" tone="secondary">
        {budgetOn ? 'Bars: spending. Line: that month’s budget.' : 'Bars: spending per month.'}
      </AppText>
    </Card>
  );

  const trips = (
    <Card>
      <SectionHeader
        title="Trips"
        icon="cart"
        iconColour={colors.accent.cyan}
        detail={String(data.trips.length)}
      />
      {data.trips.length === 0 ? (
        <EmptyState
          illustration="empty-list"
          title="No confirmed receipts"
          body="Spending appears here after you confirm a receipt. Nothing is estimated or made up."
        />
      ) : (
        data.trips.map(({ receipt, list }) => {
          const tripBudget = list?.budget_cents ?? null;
          const over = tripBudget !== null && (receipt.total_cents ?? 0) > tripBudget;
          return (
            <ListRow
              key={receipt.id}
              title={`${new Date(receipt.purchased_at!).toLocaleDateString()} · ${receipt.retailer ?? 'Shop'}`}
              subtitle={
                [
                  list?.title,
                  tripBudgetOn && tripBudget !== null
                    ? `trip budget ${formatCents(tripBudget)}${over ? ' (over)' : ''}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || null
              }
              trailing={
                <AppText variant="bodyStrong" tone={over ? 'danger' : 'primary'}>
                  {formatCents(receipt.total_cents ?? 0)}
                </AppText>
              }
              onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })}
            />
          );
        })
      )}
      {data.pending.length > 0 ? (
        <AppText
          variant="caption"
          tone="secondary">{`${data.pending.length} receipt${data.pending.length === 1 ? '' : 's'} not confirmed yet (not counted). See Shop.`}</AppText>
      ) : null}
    </Card>
  );

  return (
    <Screen testID="money-screen">
      <TabHeader title="Money" subtitle="From your own receipts and budgets" />
      <SyncPill />
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {summary}
            {chart}
          </View>
          <View style={styles.col}>{trips}</View>
        </View>
      ) : (
        <>
          {summary}
          {trips}
          {chart}
        </>
      )}
      <Sheet
        visible={editing}
        title={`Budget for ${monthLabel(month)}`}
        onClose={() => setEditing(false)}>
        <SliderField
          label="Monthly budget"
          value={(parseMoney(budgetText) ?? 0) / 100}
          onChange={(euros) => setBudgetText(euros > 0 ? centsInput(Math.round(euros * 100)) : '')}
          min={0}
          max={1500}
          step={10}
          format={(euros) => (euros > 0 ? formatCents(Math.round(euros * 100)) : 'No budget')}
          ends={['None', formatCents(150000)]}
          colour={colors.accent.peach}
          testID="budget-input"
        />
        <Button
          label="Save budget"
          icon="check"
          disabled={!!budgetText && parseMoney(budgetText) === null}
          onPress={() => {
            setBudget(month, parseMoney(budgetText));
            setEditing(false);
          }}
          testID="budget-save"
        />
        {budget !== null ? (
          <Button
            label="Remove budget"
            variant="ghost"
            onPress={() => {
              setBudget(month, null);
              setEditing(false);
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  monthRow: { flexDirection: 'row', alignItems: 'center' },
  chart: { flexDirection: 'row', gap: space.sm, height: 140, alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', gap: space.xs, height: '100%' },
  barTrack: {
    flex: 1,
    width: '70%',
    justifyContent: 'flex-end',
    backgroundColor: colors.bg.sunken,
    borderRadius: radius.chip / 2,
  },
  bar: { width: '100%', borderRadius: 3, minHeight: 2 },
  budgetLine: {
    position: 'absolute',
    left: -4,
    right: -4,
    height: 2,
    backgroundColor: colors.text.primary,
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.xl },
});
