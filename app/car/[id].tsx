/** One car: its picture, what is due, tyres, the mandatory kit, documents, quotes and costs. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  ListRow,
  PixelIcon,
  Screen,
  SectionHeader,
  Sheet,
  Tag,
  TextField,
  ToggleRow,
} from '@/components';
import type { Car, CarDeadline, CarKit, CarTyres, TyreSeason, TyreSet } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { dayText, kmText, monthText } from '@/features/car/deadlines';
import {
  addOwnDeadline,
  CAR_TABLES,
  carToday,
  deleteDeadline,
  markDeadlineDone,
  queryCar,
  queryCosts,
  queryDeadlines,
  queryDocuments,
  readingsFor,
  updateCar,
} from '@/features/car/repo';
import {
  addDays,
  checkQuote,
  latestReading,
  pickerlWindow,
  specialCancelBy,
  treadVerdict,
  tyreAgeYears,
} from '@/features/car/rules';
import { DOC_LABELS, FUELS } from '@/features/car/labels';
import { deadlineStatus, euro } from '@/features/car/status';
import { CarArt, DeadlineRow, Fact } from '@/features/car/ui/CarBits';
import { DateInput, DecimalInput, MonthInput } from '@/features/car/ui/fields';
import { ChoiceChips } from '@/features/chores/ui/ChoiceChips';
import { stackHeader } from '@/lib/stackHeader';
import { useLayout } from '@/lib/useLayout';
import { colors, space } from '@/theme';

const SEASONS: { value: TyreSeason; label: string }[] = [
  { value: 'summer', label: 'Summer' },
  { value: 'winter', label: 'Winter' },
  { value: 'allseason', label: 'All-season' },
];

export default function CarScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, isTabletLayout } = useLayout();
  const data = useDbQuery(
    () => {
      const car = queryCar(id);
      if (!car) return null;
      return {
        car,
        deadlines: queryDeadlines(car.id),
        documents: queryDocuments(car.id),
        costs: queryCosts(car.id),
        km: latestReading(readingsFor(car)),
        today: carToday(),
      };
    },
    CAR_TABLES,
    [id],
  );
  const [open, setOpen] = useState<CarDeadline | null>(null);
  const [tyresOpen, setTyresOpen] = useState(false);
  const [ownOpen, setOwnOpen] = useState(false);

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
  const { car, deadlines, documents, costs, km, today } = data;
  const artWidth = Math.min(width - space.xl * 2, isTabletLayout ? 480 : 420);
  const year = costs.filter((c) => c.spent_on >= addDays(today, -365));
  const yearTotal = year.reduce((s, c) => s + c.amount_cents, 0);
  const quotes = documents.filter((d) => d.kind === 'quote');
  const invoices = documents.filter((d) => d.kind === 'service' && d.quote_id);
  const fuel = FUELS.find((f) => f.value === car.fuel)?.label;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="car-detail">
      <Stack.Screen options={{ ...stackHeader, title: car.name }} />
      <CarArt car={car} width={artWidth} />
      <View style={styles.actions}>
        <Button
          label="Add a document"
          icon="camera"
          onPress={() => router.push({ pathname: '/car/scan', params: { carId: car.id } })}
          testID="car-add-document"
        />
        <Button
          label="Change the picture"
          icon="edit"
          variant="secondary"
          onPress={() => router.push({ pathname: '/car/look', params: { id: car.id } })}
          testID="car-look"
        />
      </View>

      <Card>
        <View style={styles.facts}>
          <Fact label="Plate" value={car.plate} />
          <Fact label="Car" value={[car.make, car.model].filter(Boolean).join(' ') || null} />
          <Fact
            label="First registered"
            value={car.first_registration ? dayText(car.first_registration) : null}
          />
          <Fact label="Fuel" value={fuel} />
          <Fact label="Power" value={car.power_kw ? `${car.power_kw} kW` : null} />
          <Fact label="Odometer" value={km ? `${kmText(km.km)} (${dayText(km.on)})` : null} />
          <Fact label="Pickerl" value={car.pickerl_due ? monthText(car.pickerl_due) : null} />
        </View>
        <Button
          label="Edit details"
          icon="edit"
          variant="ghost"
          onPress={() => router.push({ pathname: '/car/edit', params: { id: car.id } })}
          testID="car-edit-details"
        />
      </Card>

      <View style={styles.section}>
        <SectionHeader
          title="What's due"
          icon="bell"
          action={{ label: 'Add a reminder', onPress: () => setOwnOpen(true) }}
        />
        {deadlines.length === 0 ? (
          <AppText tone="secondary">
            Nothing yet. Photograph the Pickerl report, the last service invoice and the insurance
            policy, or fill in the dates under Edit details.
          </AppText>
        ) : (
          deadlines.map((d) => (
            <DeadlineRow key={d.id} deadline={d} today={today} onPress={() => setOpen(d)} />
          ))
        )}
      </View>

      <TyresCard car={car} today={today} onEdit={() => setTyresOpen(true)} />
      <KitCard car={car} />

      <View style={styles.section}>
        <SectionHeader title="Documents and photos" icon="receipt" detail={`${documents.length}`} />
        {documents.length === 0 ? (
          <AppText tone="secondary">
            Photos are kept in your household’s private storage. Their text is read on this phone.
          </AppText>
        ) : (
          documents
            .slice(0, 12)
            .map((d) => (
              <ListRow
                key={d.id}
                title={d.title || DOC_LABELS[d.kind] || 'Document'}
                subtitle={[
                  DOC_LABELS[d.kind],
                  d.doc_date ? dayText(d.doc_date) : null,
                  d.amount_cents != null ? euro(d.amount_cents) : null,
                  d.odometer_km != null ? kmText(d.odometer_km) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                leading={
                  <PixelIcon
                    name={d.kind === 'photo' ? 'camera' : 'receipt'}
                    size={22}
                    color={colors.accent.cyan}
                  />
                }
                onPress={() =>
                  router.push({ pathname: '/car/scan', params: { carId: car.id, docId: d.id } })
                }
                chevron
              />
            ))
        )}
      </View>

      {quotes.length > 0 ? (
        <Card>
          <SectionHeader title="Quotes" icon="money" />
          {quotes.map((q) => {
            const invoice = invoices.find((i) => i.quote_id === q.id);
            const check =
              invoice && q.amount_cents != null && invoice.amount_cents != null
                ? checkQuote(q.amount_cents, invoice.amount_cents)
                : null;
            return (
              <View key={q.id} style={styles.quote}>
                <AppText variant="bodyStrong">
                  {q.title || 'Quote'}
                  {q.amount_cents != null ? `: ${euro(q.amount_cents)}` : ''}
                </AppText>
                {invoice && check ? (
                  <InlineMessage
                    tone={
                      check.level === 'over'
                        ? 'warning'
                        : check.level === 'note'
                          ? 'info'
                          : 'success'
                    }
                    message={
                      check.level === 'over'
                        ? `The invoice is ${check.overrunPercent} % above the quote. For a non-binding quote, a workshop must tell you before going clearly over (more than about 15 %). Ask why; the Arbeiterkammer can help.`
                        : check.overrunPercent > 0
                          ? `The invoice is ${check.overrunPercent} % above the quote: within what a non-binding quote allows.`
                          : 'The invoice is within the quote.'
                    }
                  />
                ) : (
                  <AppText variant="caption" tone="secondary">
                    When the invoice comes, add it and link it to this quote to compare them.
                  </AppText>
                )}
              </View>
            );
          })}
        </Card>
      ) : null}

      <Card>
        <SectionHeader title="Running costs" icon="money" />
        <AppText>
          {year.length > 0
            ? `${euro(yearTotal)} in the last 12 months (${year.length} entries).`
            : 'Fuel, charging, service, tyres, insurance, parking: add what you spend to see the running costs.'}
        </AppText>
        <Button
          label={costs.length > 0 ? 'See running costs' : 'Add a cost'}
          icon={costs.length > 0 ? 'list' : 'plus'}
          variant="secondary"
          onPress={() => router.push({ pathname: '/car/costs', params: { id: car.id } })}
          testID="car-costs"
        />
      </Card>

      <DeadlineSheet deadline={open} car={car} today={today} onClose={() => setOpen(null)} />
      <TyresSheet visible={tyresOpen} car={car} onClose={() => setTyresOpen(false)} />
      <OwnReminderSheet visible={ownOpen} car={car} onClose={() => setOwnOpen(false)} />
    </Screen>
  );
}

// What's due ------------------------------------------------------------------------------------

function DeadlineSheet({
  deadline,
  car,
  today,
  onClose,
}: {
  deadline: CarDeadline | null;
  car: Car;
  today: string;
  onClose: () => void;
}) {
  const [month, setMonth] = useState<string | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  if (!deadline) return null;
  const s = deadlineStatus(deadline, today);
  const close = () => {
    setMonth(null);
    setUntil(null);
    onClose();
  };
  const window =
    deadline.kind === 'pickerl' && car.pickerl_due ? pickerlWindow(car.pickerl_due) : null;
  return (
    <Sheet visible title={deadline.title} onClose={close}>
      <View style={styles.dueRow}>
        <Tag label={s.label} tone={s.tone} />
        <AppText variant="bodyStrong">
          {dayText(deadline.due_on)} ({s.days > 60 ? farText(s.days) : s.when})
        </AppText>
      </View>
      {deadline.detail ? <AppText tone="secondary">{deadline.detail}</AppText> : null}
      {window ? (
        <InlineMessage
          tone="info"
          message={`Inspection allowed ${dayText(window.earliest)} to ${dayText(window.latest)}${
            window.rule === 'old'
              ? ' (old rules)'
              : window.rule === 'transition'
                ? ' (transition to the 2027 rules)'
                : ''
          }. Driving with an expired Pickerl can cost up to €10,000.`}
        />
      ) : null}

      {deadline.kind === 'pickerl' ? (
        <>
          <MonthInput
            label="New sticker: month punched"
            value={month}
            onChange={setMonth}
            hint="After the inspection, type the month and year on the new sticker."
          />
          <Button
            label="Save the new sticker"
            disabled={!month}
            onPress={async () => {
              await updateCar(car.id, { pickerl_due: month });
              close();
            }}
          />
        </>
      ) : deadline.kind === 'vignette' ? (
        <>
          <DateInput label="New vignette valid until" value={until} onChange={setUntil} />
          <Button
            label="Save"
            disabled={!until}
            onPress={async () => {
              await updateCar(car.id, { vignette_until: until });
              close();
            }}
          />
        </>
      ) : deadline.kind === 'tyres_winter' || deadline.kind === 'tyres_summer' ? (
        <Button
          label={deadline.kind === 'tyres_winter' ? 'Winter tyres are on' : 'Summer tyres are on'}
          icon="check"
          onPress={async () => {
            await updateCar(car.id, {
              tyres: {
                ...car.tyres,
                on_car: deadline.kind === 'tyres_winter' ? 'winter' : 'summer',
              },
            });
            close();
          }}
        />
      ) : deadline.kind === 'insurance' ? (
        <>
          <Button
            label="The premium went up or a claim was settled"
            variant="secondary"
            onPress={() => {
              addOwnDeadline({
                carId: car.id,
                kind: 'insurance_window',
                title: `Chance to cancel the insurance for ${car.name}`,
                detail:
                  'After a premium increase or a settled claim, the policy can be cancelled within a month, outside the renewal date.',
                dueOn: specialCancelBy(today),
                remindDays: [14, 3],
              });
              close();
            }}
          />
          <Button
            label="Change the renewal date"
            variant="ghost"
            onPress={() => {
              close();
              router.push({ pathname: '/car/edit', params: { id: car.id } });
            }}
          />
        </>
      ) : deadline.auto ? (
        <Button
          label="Change the details"
          variant="secondary"
          onPress={() => {
            close();
            router.push({ pathname: '/car/edit', params: { id: car.id } });
          }}
        />
      ) : null}

      {!deadline.auto ? (
        <View style={styles.actions}>
          <Button
            label="Done"
            icon="check"
            onPress={() => {
              markDeadlineDone(deadline.id);
              close();
            }}
          />
          <Button
            label="Delete"
            icon="trash"
            variant="danger"
            onPress={() => {
              deleteDeadline(deadline.id);
              close();
            }}
          />
        </View>
      ) : (
        <Button
          label="Hide until it changes"
          variant="ghost"
          onPress={() => {
            markDeadlineDone(deadline.id);
            close();
          }}
        />
      )}
    </Sheet>
  );
}

function OwnReminderSheet({
  visible,
  car,
  onClose,
}: {
  visible: boolean;
  car: Car;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<string | null>(null);
  const close = () => {
    setTitle('');
    setDue(null);
    onClose();
  };
  return (
    <Sheet visible={visible} title="Add a reminder" onClose={close}>
      <TextField
        label="What"
        value={title}
        onChangeText={setTitle}
        placeholder="Brake fluid, tyre storage, parking permit…"
        maxLength={120}
        testID="car-own-title"
      />
      <DateInput label="When" value={due} onChange={setDue} testID="car-own-date" />
      <AppText variant="caption" tone="secondary">
        Reminded 30 days and 7 days before, and on the day.
      </AppText>
      <Button
        label="Add reminder"
        icon="plus"
        disabled={!title.trim() || !due}
        onPress={() => {
          addOwnDeadline({ carId: car.id, kind: 'custom', title: title, dueOn: due! });
          close();
        }}
        testID="car-own-save"
      />
    </Sheet>
  );
}

// Tyres -----------------------------------------------------------------------------------------

function TyresCard({ car, today, onEdit }: { car: Car; today: string; onEdit: () => void }) {
  const tyres = car.tyres ?? {};
  const sets = SEASONS.filter((s) => tyres[s.value]);
  return (
    <Card>
      <SectionHeader title="Tyres" icon="wind" action={{ label: 'Edit', onPress: onEdit }} />
      <AppText tone="secondary">
        {tyres.on_car
          ? `${SEASONS.find((s) => s.value === tyres.on_car)!.label} tyres are on the car.`
          : 'Say which tyres are on, to be reminded before 1 November and after 15 April.'}
      </AppText>
      {sets.map((s) => {
        const set = tyres[s.value]!;
        const age = tyreAgeYears(set.dot, today);
        const verdict = set.tread_mm != null ? treadVerdict(s.value, set.tread_mm) : null;
        return (
          <View key={s.value} style={styles.tyre}>
            <AppText variant="bodyStrong">{s.label}</AppText>
            <AppText variant="caption" tone="secondary">
              {[
                set.tread_mm != null ? `${String(set.tread_mm).replace('.', ',')} mm tread` : null,
                age != null ? `${age} years old` : null,
                set.stored_at ? `stored at ${set.stored_at}` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'No details yet'}
            </AppText>
            {verdict === 'too_low' ? (
              <InlineMessage
                tone="danger"
                message={
                  s.value === 'summer'
                    ? 'Below the legal minimum of 1.6 mm.'
                    : 'Under 4 mm these no longer count as winter tyres.'
                }
              />
            ) : verdict === 'low' ? (
              <InlineMessage tone="warning" message="Close to the minimum: plan new tyres." />
            ) : null}
            {s.value === 'winter' && age != null && age >= 5 ? (
              <InlineMessage
                tone="info"
                message="Advice, not law: winter tyres harden with age; clubs suggest replacing them after about 5 years."
              />
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}

function TyresSheet({
  visible,
  car,
  onClose,
}: {
  visible: boolean;
  car: Car;
  onClose: () => void;
}) {
  const [tyres, setTyres] = useState<CarTyres>(car.tyres ?? {});
  const setSet = (season: TyreSeason, values: Partial<TyreSet>) =>
    setTyres((t) => ({ ...t, [season]: { ...(t[season] ?? {}), ...values } }));
  const shown: TyreSeason[] = tyres.on_car === 'allseason' ? ['allseason'] : ['summer', 'winter'];
  return (
    <Sheet visible={visible} title="Tyres" onClose={onClose}>
      <ChoiceChips
        showLabel
        label="On the car now"
        choices={SEASONS}
        selected={tyres.on_car ? [tyres.on_car] : []}
        single
        onToggle={(on_car) => setTyres((t) => ({ ...t, on_car }))}
      />
      {shown.map((season) => {
        const set = tyres[season] ?? {};
        return (
          <View key={season} style={styles.tyre}>
            <AppText variant="heading">{SEASONS.find((s) => s.value === season)!.label}</AppText>
            <TextField
              label="DOT date (4 digits on the side: week and year)"
              value={set.dot ?? ''}
              onChangeText={(dot) =>
                setSet(season, { dot: dot.replace(/\D/g, '').slice(0, 4) || null })
              }
              keyboardType="number-pad"
              placeholder="2321"
              optional
            />
            <DecimalInput
              label="Tread depth"
              unit="mm"
              value={set.tread_mm ?? null}
              onChange={(tread_mm) => setSet(season, { tread_mm, measured_on: carToday() })}
              optional
            />
            <TextField
              label="Stored at"
              value={set.stored_at ?? ''}
              onChangeText={(stored_at) => setSet(season, { stored_at: stored_at || null })}
              placeholder="Garage, tyre hotel at …"
              maxLength={60}
              optional
            />
          </View>
        );
      })}
      <Button
        label="Save tyres"
        icon="check"
        onPress={async () => {
          await updateCar(car.id, { tyres });
          onClose();
        }}
      />
    </Sheet>
  );
}

// Mandatory kit ---------------------------------------------------------------------------------

function KitCard({ car }: { car: Car }) {
  const kit: CarKit = car.kit ?? {};
  const set = (values: Partial<CarKit>) => void updateCar(car.id, { kit: { ...kit, ...values } });
  const missing = [kit.vest, kit.triangle, kit.first_aid].filter((v) => !v).length;
  return (
    <Card>
      <SectionHeader
        title="Must be in the car"
        icon="check"
        detail={missing === 0 ? 'All there' : `${missing} to check`}
      />
      <ToggleRow
        label="Warning vest (Warnweste)"
        value={!!kit.vest}
        onChange={(vest) => set({ vest })}
      />
      <ToggleRow
        label="Warning triangle (Pannendreieck)"
        value={!!kit.triangle}
        onChange={(triangle) => set({ triangle })}
      />
      <ToggleRow
        label="First-aid kit (Verbandszeug)"
        value={!!kit.first_aid}
        onChange={(first_aid) => set({ first_aid })}
      />
      <ToggleRow
        label="Papers: Zulassungsschein and licence"
        description="The original registration, or the digital one in the eAusweise app."
        value={!!kit.papers}
        onChange={(papers) => set({ papers })}
      />
      <MonthInput
        label="First-aid kit use-by (on the pack)"
        value={kit.first_aid_until ?? null}
        onChange={(first_aid_until) => set({ first_aid_until })}
        hint="Not a legal date, but the sterile parts expire."
        optional
      />
    </Card>
  );
}

/** How far off a date more than two months away is, roughly. */
function farText(days: number): string {
  if (days >= 730) return `in about ${Math.round(days / 365)} years`;
  return `in about ${Math.round(days / 30.4)} months`;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg },
  section: { gap: space.xs },
  quote: { gap: space.xs, paddingVertical: space.xs },
  tyre: { gap: space.xs, paddingVertical: space.xs },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
