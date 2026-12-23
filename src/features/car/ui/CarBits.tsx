/** Small pieces shared by the car screens: the pixel car, a deadline row, the kind icons. */
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, ListRow, PixelIcon, Tag, type PixelIconName } from '@/components';
import type { Car, CarDeadline } from '@/db/schema';
import { ArtView } from '@/features/pixelart/ui/ArtView';
import { colors, radius, space, tone as toneColour } from '@/theme';

import { carScene, defaultLook, parseLook } from '../look/look';
import { deadlineStatus } from '../status';

/** The car's pixel picture (its saved look, or a plain one until it has one). */
function CarArtImpl({ car, width }: { car: Pick<Car, 'look'>; width: number }) {
  const art = useMemo(() => carScene(parseLook(car.look) ?? defaultLook()), [car.look]);
  return (
    <View
      style={styles.art}
      accessibilityRole="image"
      accessibilityLabel="Pixel picture of the car">
      <ArtView art={art} width={width} />
    </View>
  );
}

export const CarArt = memo(CarArtImpl);

export const KIND_ICONS: Record<string, PixelIconName> = {
  pickerl: 'calendar',
  service: 'settings',
  insurance: 'lock',
  vignette: 'map',
  tyres_winter: 'wind',
  tyres_summer: 'wind',
  first_aid: 'plus',
  wunsch: 'edit',
  plates_deposit: 'box',
  warranty: 'star',
  licence: 'user',
  insurance_window: 'lock',
  custom: 'bell',
};

export function carLabel(car: Pick<Car, 'name' | 'plate'>): string {
  return car.plate ? `${car.name} · ${car.plate}` : car.name;
}

export function DeadlineRow({
  deadline,
  today,
  onPress,
  showCar,
}: {
  deadline: CarDeadline;
  today: string;
  onPress?: () => void;
  showCar?: string | null;
}) {
  const s = deadlineStatus(deadline, today);
  return (
    <ListRow
      title={deadline.title}
      subtitle={[showCar, `${s.label}: ${s.when}`].filter(Boolean).join('\n')}
      leading={
        <View style={[styles.icon, { borderColor: toneColour[s.tone] }]}>
          <PixelIcon
            name={KIND_ICONS[deadline.kind] ?? 'bell'}
            size={20}
            color={toneColour[s.tone]}
          />
        </View>
      }
      trailing={
        s.tone === 'danger' || s.tone === 'warning' ? <Tag label={s.label} tone={s.tone} /> : null
      }
      onPress={onPress}
      chevron={!!onPress}
      testID={`deadline-${deadline.kind}`}
    />
  );
}

export function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={styles.fact}>
      <AppText variant="caption" tone="secondary">
        {label}
      </AppText>
      <AppText variant="bodyStrong">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  art: {
    borderRadius: radius.card,
    overflow: 'hidden',
    alignSelf: 'center',
    borderWidth: 2,
    borderColor: colors.border.subtle,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.chip,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.sunken,
  },
  fact: { flexBasis: '40%', flexGrow: 1, minWidth: 120, gap: 2, paddingVertical: space.xs },
});
