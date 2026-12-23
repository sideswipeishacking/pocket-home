/** The Car page: the household's cars, what is due next, driving licences and car tools. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  PixelIcon,
  Screen,
  SectionHeader,
  Sheet,
  Tag,
  TextField,
  ToggleRow,
} from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { dayText } from '@/features/car/deadlines';
import {
  addLicence,
  CAR_TABLES,
  carToday,
  deleteDeadline,
  queryCars,
  queryDeadlines,
  queryLicences,
} from '@/features/car/repo';
import { deadlineStatus } from '@/features/car/status';
import { CarArt, carLabel, DeadlineRow } from '@/features/car/ui/CarBits';
import { DateInput } from '@/features/car/ui/fields';
import { confirmAction } from '@/lib/confirm';
import { useLayout } from '@/lib/useLayout';
import { colors, radius, space } from '@/theme';

const FUEL_PRICES_URL = 'https://www.e-control.at/spritpreisrechner';

export default function CarPage() {
  const { width, isTabletLayout } = useLayout();
  const data = useDbQuery(
    () => ({
      cars: queryCars(),
      deadlines: queryDeadlines(),
      licences: queryLicences(),
      today: carToday(),
    }),
    CAR_TABLES,
    [],
  );
  const [licenceOpen, setLicenceOpen] = useState(false);
  const { cars, deadlines, licences, today } = data;
  const byId = new Map(cars.map((c) => [c.id, c]));
  const combustion = cars.some((c) => c.fuel !== 'electric');
  const electric = cars.some((c) => c.fuel === 'electric' || c.fuel === 'plugin_hybrid');
  const artWidth = Math.min(isTabletLayout ? 300 : width - space.xl * 2 - 2 * space.md, 360);

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="car-screen">
      {cars.length === 0 ? (
        <View style={styles.empty}>
          <CarArt car={{ look: null }} width={Math.min(artWidth, 320)} />
          <AppText variant="title" style={styles.center}>
            No car yet
          </AppText>
          <AppText tone="secondary" style={styles.center}>
            Add your car and photograph its papers: the Zulassungsschein, the Pickerl report,
            service invoices and the insurance policy. They are read on your phone, and you check
            every date.
          </AppText>
          <Button
            label="Add a car"
            icon="plus"
            onPress={() => router.push('/car/edit')}
            testID="car-add-first"
          />
        </View>
      ) : (
        <>
          <View style={[styles.cars, isTabletLayout ? styles.carsWide : null]}>
            {cars.map((car) => {
              const next = deadlines.find((d) => d.car_id === car.id);
              const s = next ? deadlineStatus(next, today) : null;
              return (
                <Pressable
                  key={car.id}
                  onPress={() => router.push({ pathname: '/car/[id]', params: { id: car.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`${carLabel(car)}${next ? `. Next: ${next.title}, ${s!.when}` : ''}`}
                  style={({ pressed }) => [styles.carCard, pressed ? styles.pressed : null]}
                  testID={`car-${car.id}`}>
                  <CarArt car={car} width={artWidth} />
                  <View style={styles.carText}>
                    <AppText variant="title">{car.name}</AppText>
                    <AppText tone="secondary">
                      {[car.plate, [car.make, car.model].filter(Boolean).join(' ')]
                        .filter(Boolean)
                        .join(' · ') || 'Add the details from the Zulassungsschein'}
                    </AppText>
                    {next ? (
                      <View style={styles.nextRow}>
                        <PixelIcon name="bell" size={16} color={colors.text.secondary} />
                        <AppText variant="caption" style={styles.flex}>
                          {next.title}: {s!.when}
                        </AppText>
                        {s!.tone === 'danger' || s!.tone === 'warning' ? (
                          <Tag label={s!.label} tone={s!.tone} />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Button
            label="Add a car"
            icon="plus"
            variant="secondary"
            onPress={() => router.push('/car/edit')}
            testID="car-add"
          />
        </>
      )}

      {deadlines.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader title="Coming up" icon="calendar" detail={`${deadlines.length}`} />
          {deadlines.slice(0, 8).map((d) => {
            const car = d.car_id ? byId.get(d.car_id) : null;
            return (
              <DeadlineRow
                key={d.id}
                deadline={d}
                today={today}
                showCar={car && cars.length > 1 ? carLabel(car) : null}
                onPress={
                  car
                    ? () => router.push({ pathname: '/car/[id]', params: { id: car.id } })
                    : undefined
                }
              />
            );
          })}
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader
          title="Driving licences"
          icon="user"
          action={{ label: 'Add', onPress: () => setLicenceOpen(true) }}
        />
        {licences.length === 0 ? (
          <AppText tone="secondary">
            Licence cards are valid for 15 years. Paper licences and cards from before 19 January
            2013 must be exchanged by 19 January 2033. Add yours to be reminded.
          </AppText>
        ) : (
          licences.map((l) => (
            <DeadlineRow
              key={l.id}
              deadline={l}
              today={today}
              onPress={async () => {
                const ok = await confirmAction({
                  title: l.title,
                  message: `${l.detail ?? ''}\n\nDue ${dayText(l.due_on)}. Remove this licence from the list?`,
                  confirmLabel: 'Remove',
                  destructive: true,
                });
                if (ok) deleteDeadline(l.id);
              }}
            />
          ))
        )}
      </View>

      {combustion && cars.length > 0 ? (
        <Card>
          <View style={styles.tipRow}>
            <PixelIcon name="flame" size={22} color={colors.accent.peach} />
            <AppText variant="heading">Fuel: fill up before noon</AppText>
          </View>
          <AppText tone="secondary">
            Petrol stations in Austria may raise their prices only once a day, at 12:00. They can
            lower them at any time, so the morning is usually cheaper than just after noon.
          </AppText>
          <Button
            label="Compare prices nearby (E-Control)"
            icon="search"
            variant="ghost"
            onPress={() => void Linking.openURL(FUEL_PRICES_URL)}
            accessibilityHint="Opens the official fuel price calculator in your browser"
          />
        </Card>
      ) : null}

      {electric ? (
        <Card>
          <View style={styles.tipRow}>
            <PixelIcon name="map" size={22} color={colors.accent.mint} />
            <AppText variant="heading">Charging stations</AppText>
          </View>
          <AppText tone="secondary">
            Find chargers with their power, plugs, prices and whether they are free right now, from
            the official Austrian charging register.
          </AppText>
          <Button
            label="Find chargers"
            icon="search"
            variant="secondary"
            onPress={() => router.push('/car/chargers')}
            testID="car-chargers"
          />
        </Card>
      ) : null}

      <LicenceSheet visible={licenceOpen} onClose={() => setLicenceOpen(false)} />
    </Screen>
  );
}

function LicenceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [issued, setIssued] = useState<string | null>(null);
  const [old, setOld] = useState(false);
  const close = () => {
    setName('');
    setIssued(null);
    setOld(false);
    onClose();
  };
  return (
    <Sheet visible={visible} title="Add a driving licence" onClose={close}>
      <TextField
        label="Whose licence"
        value={name}
        onChangeText={setName}
        placeholder="Name"
        maxLength={40}
        testID="licence-name"
      />
      <ToggleRow
        label="Paper licence, or a card from before 19 January 2013"
        value={old}
        onChange={setOld}
      />
      {old ? (
        <InlineMessage
          tone="info"
          message="These must be exchanged for a new card by 19 January 2033, at any licence office (Führerscheinbehörde)."
        />
      ) : (
        <DateInput
          label="Issued on (field 4a on the card)"
          value={issued}
          onChange={setIssued}
          testID="licence-issued"
        />
      )}
      <Button
        label="Add licence"
        icon="plus"
        disabled={!name.trim() || (!old && !issued)}
        onPress={() => {
          addLicence(name, old ? null : issued);
          close();
        }}
        testID="licence-save"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.lg },
  center: { textAlign: 'center' },
  cars: { gap: space.md },
  carsWide: { flexDirection: 'row', flexWrap: 'wrap' },
  carCard: {
    flexGrow: 1,
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: colors.border.subtle,
    borderBottomColor: colors.bg.sunken,
    backgroundColor: colors.bg.raised,
  },
  pressed: { opacity: 0.85 },
  carText: { gap: space.xs },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1 },
  section: { gap: space.xs },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
