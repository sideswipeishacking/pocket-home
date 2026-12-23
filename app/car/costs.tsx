/** A car's running costs: what was spent, by kind, per month and per km, and adding new ones. */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  ListRow,
  ProgressBar,
  Screen,
  SectionHeader,
  Segmented,
  Sheet,
  TextField,
} from '@/components';
import type { CarCostKind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { costSummary } from '@/features/car/costs';
import { dayText, kmText } from '@/features/car/deadlines';
import { COST_KINDS } from '@/features/car/labels';
import {
  addCost,
  CAR_TABLES,
  carToday,
  deleteCost,
  queryCar,
  queryCosts,
} from '@/features/car/repo';
import { euro } from '@/features/car/status';
import { DateInput, EuroInput, WholeInput } from '@/features/car/ui/fields';
import { ChoiceChips } from '@/features/chores/ui/ChoiceChips';
import { confirmAction } from '@/lib/confirm';
import { stackHeader } from '@/lib/stackHeader';
import { colors, space } from '@/theme';

const PERIODS = ['3 months', '12 months', 'All'] as const;
type Period = (typeof PERIODS)[number];

export default function CarCosts() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useDbQuery(
    () => {
      const car = queryCar(id);
      return car ? { car, costs: queryCosts(car.id), today: carToday() } : null;
    },
    CAR_TABLES,
    [id],
  );
  const [period, setPeriod] = useState<Period>('12 months');
  const [adding, setAdding] = useState(false);
  if (!data) {
    return (
      <Screen>
        <EmptyState
          illustration="no-results"
          title="Car not found"
          body="It may have been removed on another phone."
        />
      </Screen>
    );
  }
  const { car, costs, today } = data;
  const months = period === '3 months' ? 3 : period === '12 months' ? 12 : null;
  const summary = costSummary(costs, today, months);
  const label = (k: CarCostKind) => COST_KINDS.find((c) => c.value === k)?.label ?? k;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="car-costs-screen">
      <Stack.Screen options={{ ...stackHeader, title: `Costs: ${car.name}` }} />
      <Button label="Add a cost" icon="plus" onPress={() => setAdding(true)} testID="cost-add" />
      <Segmented
        options={PERIODS.map((p) => ({ value: p, label: p }))}
        value={period}
        onChange={(p) => setPeriod(p)}
        label="Period"
      />
      {costs.length === 0 ? (
        <EmptyState
          illustration="empty-inventory"
          title="No costs yet"
          body="Add fuel, charging, service, tyres, insurance or parking. Invoices you photograph are added here too."
        />
      ) : (
        <>
          <Card>
            <AppText variant="amount">{euro(summary.totalCents)}</AppText>
            <AppText tone="secondary">
              {[
                summary.perMonthCents != null ? `${euro(summary.perMonthCents)} a month` : null,
                summary.perKmCents != null
                  ? `${(summary.perKmCents / 100).toFixed(2).replace('.', ',')} € per km`
                  : null,
                summary.litresPer100 != null
                  ? `${summary.litresPer100.toFixed(1).replace('.', ',')} l/100 km`
                  : null,
                summary.kwhPer100 != null
                  ? `${summary.kwhPer100.toFixed(1).replace('.', ',')} kWh/100 km`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ') || `${summary.count} ${summary.count === 1 ? 'entry' : 'entries'}`}
            </AppText>
            {summary.byKind.map((k) => (
              <View key={k.kind} style={styles.kind}>
                <View style={styles.kindRow}>
                  <AppText style={styles.flex}>{label(k.kind)}</AppText>
                  <AppText variant="bodyStrong">{euro(k.cents)}</AppText>
                </View>
                <ProgressBar
                  value={summary.totalCents > 0 ? k.cents / summary.totalCents : 0}
                  colour={colors.accent.mint}
                  label={label(k.kind)}
                  valueText={`${Math.round((k.cents / Math.max(1, summary.totalCents)) * 100)} %`}
                  height={10}
                />
              </View>
            ))}
            {summary.perKmCents == null ? (
              <AppText variant="caption" tone="secondary">
                Add the odometer with a few costs to see the cost per km.
              </AppText>
            ) : null}
          </Card>
          <View style={styles.section}>
            <SectionHeader title="Entries" icon="list" detail={`${summary.count}`} />
            {summary.entries.slice(0, 60).map((c) => (
              <ListRow
                key={c.id}
                title={`${label(c.kind)}: ${euro(c.amount_cents)}`}
                subtitle={[
                  dayText(c.spent_on),
                  c.odometer_km != null ? kmText(c.odometer_km) : null,
                  c.litres != null ? `${String(c.litres).replace('.', ',')} l` : null,
                  c.kwh != null ? `${String(c.kwh).replace('.', ',')} kWh` : null,
                  c.note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onLongPress={async () => {
                  const ok = await confirmAction({
                    title: 'Delete this cost?',
                    message: `${label(c.kind)}, ${euro(c.amount_cents)} on ${dayText(c.spent_on)}.`,
                    confirmLabel: 'Delete',
                    destructive: true,
                  });
                  if (ok) deleteCost(c.id);
                }}
                accessibilityHint="Press and hold to delete"
              />
            ))}
          </View>
        </>
      )}
      <CostSheet
        visible={adding}
        carId={car.id}
        electric={car.fuel === 'electric'}
        onClose={() => setAdding(false)}
      />
    </Screen>
  );
}

function CostSheet({
  visible,
  carId,
  electric,
  onClose,
}: {
  visible: boolean;
  carId: string;
  electric: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<CarCostKind>(electric ? 'charging' : 'fuel');
  const [cents, setCents] = useState<number | null>(null);
  const [on, setOn] = useState<string | null>(carToday());
  const [km, setKm] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const close = () => {
    setCents(null);
    setKm(null);
    setAmount('');
    setNote('');
    onClose();
  };
  const quantity = Number(amount.replace(',', '.'));
  return (
    <Sheet visible={visible} title="Add a cost" onClose={close}>
      <ChoiceChips
        showLabel
        label="What"
        choices={COST_KINDS}
        selected={[kind]}
        single
        onToggle={setKind}
      />
      <EuroInput label="Amount" value={cents} onChange={setCents} testID="cost-amount" />
      <DateInput label="Date" value={on} onChange={setOn} />
      <WholeInput
        label="Odometer"
        unit="km"
        value={km}
        onChange={setKm}
        optional
        hint="For the cost per km and the consumption."
      />
      {kind === 'fuel' || kind === 'charging' ? (
        <TextField
          label={kind === 'fuel' ? 'Litres (a full tank)' : 'kWh'}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          optional
        />
      ) : null}
      <TextField label="Note" value={note} onChangeText={setNote} maxLength={200} optional />
      <Button
        label="Add cost"
        icon="plus"
        disabled={!cents || !on}
        onPress={async () => {
          await addCost({
            carId,
            kind,
            amountCents: cents!,
            spentOn: on!,
            odometerKm: km,
            litres: kind === 'fuel' && amount.trim() && Number.isFinite(quantity) ? quantity : null,
            kwh:
              kind === 'charging' && amount.trim() && Number.isFinite(quantity) ? quantity : null,
            note,
          });
          close();
        }}
        testID="cost-save"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  kind: { gap: space.xs, paddingTop: space.xs },
  kindRow: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  section: { gap: space.xs },
});
