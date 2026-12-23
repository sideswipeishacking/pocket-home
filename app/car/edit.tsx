/** Add a car or change its details: papers, Pickerl, service, insurance, vignette, plates, warranty. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  InlineMessage,
  Screen,
  SectionHeader,
  TextField,
} from '@/components';
import { newId } from '@/db/ids';
import type { Car, CarWarranty } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { monthText } from '@/features/car/deadlines';
import { FUELS } from '@/features/car/labels';
import {
  addCar,
  archiveCar,
  CAR_TABLES,
  carToday,
  deleteCar,
  queryCar,
  updateCar,
  type CarValues,
} from '@/features/car/repo';
import { statutoryWarrantyUntil, suggestPickerlDue } from '@/features/car/rules';
import { DateInput, EuroInput, MonthInput, WholeInput } from '@/features/car/ui/fields';
import { ChoiceChips } from '@/features/chores/ui/ChoiceChips';
import { confirmAction } from '@/lib/confirm';
import { stackHeader } from '@/lib/stackHeader';
import { space } from '@/theme';

const CATEGORIES = [
  { value: 'M1', label: 'Car (M1)' },
  { value: 'N1', label: 'Van (N1)' },
  { value: 'L3e', label: 'Motorbike (L)' },
  { value: 'other', label: 'Other' },
] as const;

const PERIODS = [
  { value: 'year', label: 'Yearly' },
  { value: 'half', label: 'Half-yearly' },
  { value: 'quarter', label: 'Quarterly' },
  { value: 'month', label: 'Monthly' },
] as const;

const VIGNETTES = [
  { value: 'annual', label: 'Annual' },
  { value: '2month', label: '2 months' },
  { value: '10day', label: '10 days' },
  { value: '1day', label: '1 day' },
  { value: 'none', label: 'None' },
] as const;

const PLATES = [
  { value: 'normal', label: 'Normal' },
  { value: 'wunsch', label: 'Personalised' },
  { value: 'wechsel', label: 'Shared (Wechselkennzeichen)' },
] as const;

type Draft = CarValues & { name: string };

const blank: Draft = { name: '', category: 'M1', plate_kind: 'normal', warranties: [] };

export default function CarEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const car = useDbQuery(() => (id ? queryCar(id) : null), CAR_TABLES, [id ?? null]);
  if (id && !car) {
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
  return <CarForm key={car?.id ?? 'new'} car={car} />;
}

function CarForm({ car }: { car: Car | null }) {
  const [draft, setDraft] = useState<Draft>(() => (car ? { ...car } : { ...blank }));
  const [saving, setSaving] = useState(false);
  const [boughtOn, setBoughtOn] = useState<string | null>(null);
  const set = (values: Partial<Draft>) => setDraft((d) => ({ ...d, ...values }));
  const today = carToday();
  const suggestion =
    !draft.pickerl_due && draft.first_registration
      ? suggestPickerlDue(draft.first_registration, draft.category, today)
      : null;
  const warranties = (draft.warranties ?? []) as CarWarranty[];
  const setWarranty = (wid: string, values: Partial<CarWarranty>) =>
    set({ warranties: warranties.map((w) => (w.id === wid ? { ...w, ...values } : w)) });
  const category = CATEGORIES.some((c) => c.value === draft.category) ? draft.category! : 'other';

  const save = async () => {
    setSaving(true);
    try {
      const values: Draft = {
        ...draft,
        name: draft.name.trim(),
        plate: draft.plate?.trim().toUpperCase() || null,
        make: draft.make?.trim() || null,
        model: draft.model?.trim() || null,
        vin: draft.vin?.trim().toUpperCase() || null,
        insurer: draft.insurer?.trim() || null,
        policy_no: draft.policy_no?.trim() || null,
        notes: draft.notes?.trim() || null,
        warranties: warranties.filter((w) => w.until_on || w.until_km != null),
      };
      if (values.odometer_km != null && !values.odometer_on) values.odometer_on = today;
      delete (values as Partial<Car>).id;
      delete (values as Partial<Car>).user_id;
      delete (values as Partial<Car>).created_at;
      delete (values as Partial<Car>).updated_at;
      if (car) {
        await updateCar(car.id, values);
        router.back();
      } else {
        const newCarId = await addCar(values);
        router.replace({ pathname: '/car/[id]', params: { id: newCarId } });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="car-edit">
      <Stack.Screen options={{ ...stackHeader, title: car ? 'Car details' : 'Add a car' }} />
      {!car ? (
        <InlineMessage
          tone="info"
          message="Only the name is needed now. You can fill in the rest by photographing the Zulassungsschein on the car's page."
        />
      ) : null}

      <Card>
        <SectionHeader title="The car" icon="info" />
        <TextField
          label="Name"
          value={draft.name}
          onChangeText={(name) => set({ name })}
          placeholder="Golf, Family car, Anna's bike…"
          maxLength={60}
          testID="car-name"
        />
        <TextField
          label="Number plate (A)"
          value={draft.plate ?? ''}
          onChangeText={(plate) => set({ plate })}
          placeholder="W-12345A"
          autoCapitalize="characters"
          maxLength={16}
          optional
          testID="car-plate"
        />
        <View style={styles.two}>
          <View style={styles.flex}>
            <TextField
              label="Make (D.1)"
              value={draft.make ?? ''}
              onChangeText={(make) => set({ make })}
              maxLength={60}
              optional
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label="Model (D.3)"
              value={draft.model ?? ''}
              onChangeText={(model) => set({ model })}
              maxLength={60}
              optional
            />
          </View>
        </View>
        <DateInput
          label="First registration (B)"
          value={draft.first_registration ?? null}
          onChange={(first_registration) => set({ first_registration })}
          optional
          testID="car-first-registration"
        />
        <TextField
          label="Vehicle number, VIN (E)"
          value={draft.vin ?? ''}
          onChangeText={(vin) => set({ vin })}
          autoCapitalize="characters"
          maxLength={17}
          optional
        />
        <ChoiceChips
          showLabel
          label="Vehicle class (J)"
          choices={CATEGORIES}
          selected={[category]}
          single
          onToggle={(value) => set({ category: value === 'other' ? 'other' : value })}
        />
        <ChoiceChips
          showLabel
          label="Fuel (P.3)"
          choices={FUELS}
          selected={draft.fuel ? [draft.fuel] : []}
          single
          onToggle={(fuel) => set({ fuel })}
        />
        <View style={styles.two}>
          <View style={styles.flex}>
            <WholeInput
              label="Power (P.2)"
              unit="kW"
              value={draft.power_kw ?? null}
              onChange={(power_kw) => set({ power_kw })}
              optional
            />
          </View>
          <View style={styles.flex}>
            <WholeInput
              label="Engine (P.1)"
              unit="cm³"
              value={draft.engine_cc ?? null}
              onChange={(engine_cc) => set({ engine_cc })}
              optional
            />
          </View>
        </View>
        <WholeInput
          label="Odometer now"
          unit="km"
          value={draft.odometer_km ?? null}
          onChange={(odometer_km) => set({ odometer_km, odometer_on: today })}
          hint="With two readings a month apart, km-based dates are worked out from your driving."
          optional
        />
      </Card>

      <Card>
        <SectionHeader title="Pickerl" icon="check" />
        <MonthInput
          label="Month punched on the sticker"
          value={draft.pickerl_due ?? null}
          onChange={(pickerl_due) => set({ pickerl_due })}
          hint="The month and year shown on the Begutachtungsplakette."
          optional
          testID="car-pickerl"
        />
        {suggestion ? (
          <View style={styles.suggest}>
            <AppText tone="secondary" style={styles.flex}>
              From the first registration it should be {monthText(suggestion)}. Check your sticker.
            </AppText>
            <Button
              label="Use it"
              variant="secondary"
              onPress={() => set({ pickerl_due: suggestion })}
            />
          </View>
        ) : null}
      </Card>

      <Card>
        <SectionHeader title="Service" icon="settings" />
        <DateInput
          label="Next service on"
          value={draft.service_due_on ?? null}
          onChange={(service_due_on) => set({ service_due_on })}
          optional
        />
        <WholeInput
          label="Or at"
          unit="km"
          value={draft.service_due_km ?? null}
          onChange={(service_due_km) => set({ service_due_km })}
          hint="Whichever comes first. Both are on the service sticker or the last invoice."
          optional
        />
      </Card>

      <Card>
        <SectionHeader title="Insurance" icon="lock" />
        <TextField
          label="Insurer"
          value={draft.insurer ?? ''}
          onChangeText={(insurer) => set({ insurer })}
          maxLength={60}
          optional
        />
        <TextField
          label="Policy number"
          value={draft.policy_no ?? ''}
          onChangeText={(policy_no) => set({ policy_no })}
          maxLength={40}
          optional
        />
        <DateInput
          label="Renews on (Hauptfälligkeit)"
          value={draft.insurance_renews_on ?? null}
          onChange={(insurance_renews_on) => set({ insurance_renews_on })}
          hint="You're reminded before the last day to cancel: a month before the insurance year ends."
          optional
        />
        <EuroInput
          label="Premium"
          value={draft.premium_cents ?? null}
          onChange={(premium_cents) => set({ premium_cents })}
          optional
        />
        <ChoiceChips
          showLabel
          label="Paid"
          choices={PERIODS}
          selected={draft.premium_period ? [draft.premium_period] : []}
          single
          onToggle={(premium_period) => set({ premium_period })}
        />
      </Card>

      <Card>
        <SectionHeader title="Vignette" icon="map" />
        <ChoiceChips
          showLabel
          label="Kind"
          choices={VIGNETTES}
          selected={draft.vignette_kind ? [draft.vignette_kind] : []}
          single
          onToggle={(vignette_kind) => set({ vignette_kind })}
        />
        {draft.vignette_kind && draft.vignette_kind !== 'none' ? (
          <DateInput
            label="Valid until"
            value={draft.vignette_until ?? null}
            onChange={(vignette_until) => set({ vignette_until })}
            hint="An annual vignette runs to 31 January of the year after. Check it with your plate on asfinag.at."
          />
        ) : null}
      </Card>

      <Card>
        <SectionHeader title="Plates" icon="edit" />
        <ChoiceChips
          showLabel
          label="Plate"
          choices={PLATES}
          selected={[draft.plate_kind ?? 'normal']}
          single
          onToggle={(plate_kind) => set({ plate_kind })}
        />
        {draft.plate_kind === 'wunsch' ? (
          <DateInput
            label="Reserved until"
            value={draft.wunsch_until ?? null}
            onChange={(wunsch_until) => set({ wunsch_until })}
            hint="A personalised plate is reserved for 15 years and can be renewed from 6 months before."
          />
        ) : null}
        {draft.plate_kind === 'wechsel' ? (
          <AppText tone="secondary">
            One plate for up to three cars of the same class; only the car with the plates on may be
            driven.
          </AppText>
        ) : null}
        <DateInput
          label="Plates handed in on"
          value={draft.plates_deposited_on ?? null}
          onChange={(plates_deposited_on) => set({ plates_deposited_on })}
          hint="Only while the car is off the road: plates handed in are kept for at most a year."
          optional
        />
      </Card>

      <Card>
        <SectionHeader
          title="Warranty"
          icon="star"
          action={{
            label: 'Add',
            onPress: () =>
              set({
                warranties: [
                  ...warranties,
                  { id: newId(), label: 'Manufacturer warranty', until_on: null, until_km: null },
                ],
              }),
          }}
        />
        {warranties.map((w) => (
          <View key={w.id} style={styles.warranty}>
            <View style={styles.suggest}>
              <View style={styles.flex}>
                <TextField
                  label="What"
                  value={w.label}
                  onChangeText={(label) => setWarranty(w.id, { label })}
                  maxLength={60}
                />
              </View>
              <IconButton
                icon="trash"
                accessibilityLabel={`Remove ${w.label}`}
                onPress={() => set({ warranties: warranties.filter((x) => x.id !== w.id) })}
              />
            </View>
            <DateInput
              label="Until"
              value={w.until_on}
              onChange={(until_on) => setWarranty(w.id, { until_on })}
              optional
            />
            <WholeInput
              label="Or until"
              unit="km"
              value={w.until_km}
              onChange={(until_km) => setWarranty(w.id, { until_km })}
              hint="Whichever comes first. EV batteries are often covered for 8 years or 160,000 km."
              optional
            />
          </View>
        ))}
        <AppText tone="secondary">
          Bought from a dealer? The legal guarantee (Gewährleistung) is 2 years; for a used car it
          can be cut to 1 year in the contract.
        </AppText>
        <View style={styles.suggest}>
          <View style={styles.flex}>
            <DateInput label="Bought on" value={boughtOn} onChange={setBoughtOn} optional />
          </View>
        </View>
        {boughtOn ? (
          <Button
            label="Add the 2-year Gewährleistung"
            variant="secondary"
            icon="plus"
            onPress={() => {
              set({
                warranties: [
                  ...warranties,
                  {
                    id: newId(),
                    label: 'Gewährleistung',
                    until_on: statutoryWarrantyUntil(boughtOn),
                    until_km: null,
                  },
                ],
              });
              setBoughtOn(null);
            }}
          />
        ) : null}
      </Card>

      <Card>
        <TextField
          label="Notes"
          value={draft.notes ?? ''}
          onChangeText={(notes) => set({ notes })}
          multiline
          maxLength={2000}
          optional
        />
      </Card>

      <Button
        label={car ? 'Save' : 'Add car'}
        icon="check"
        size="large"
        loading={saving}
        disabled={!draft.name.trim()}
        onPress={() => void save()}
        testID="car-save"
      />
      {car ? (
        <View style={styles.danger}>
          <Button
            label="Sold or scrapped"
            variant="secondary"
            onPress={async () => {
              const ok = await confirmAction({
                title: `Take ${car.name} off the list?`,
                message: 'Its reminders stop. Documents and costs are kept.',
                confirmLabel: 'Take off',
              });
              if (!ok) return;
              await archiveCar(car.id);
              router.dismissTo('/car');
            }}
          />
          <Button
            label="Delete car"
            variant="danger"
            icon="trash"
            onPress={async () => {
              const ok = await confirmAction({
                title: `Delete ${car.name}?`,
                message:
                  'Its documents, photos, costs and deadlines are deleted on every phone. This cannot be undone.',
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (!ok) return;
              deleteCar(car.id);
              router.dismissTo('/car');
            }}
            testID="car-delete"
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  two: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  warranty: { gap: space.sm, paddingBottom: space.sm },
  danger: { gap: space.sm },
});
