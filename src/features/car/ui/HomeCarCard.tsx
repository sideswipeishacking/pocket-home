/** Home: the cars at a glance with the next thing that is due; opens the Car page. */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, PixelIcon, Tag } from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { colors, radius, space, touchTarget } from '@/theme';

import { CAR_TABLES, carToday, queryCars, queryDeadlines } from '../repo';
import { deadlineStatus } from '../status';
import { CarArt } from './CarBits';

export function HomeCarCard() {
  const data = useDbQuery(
    () => {
      const list = queryCars();
      const next = queryDeadlines()[0] ?? null;
      return { cars: list, next, today: carToday() };
    },
    CAR_TABLES,
    [],
  );
  const { cars, next, today } = data;
  const status = next ? deadlineStatus(next, today) : null;
  const first = cars[0];
  const title =
    cars.length === 0 ? 'Add your car' : cars.length === 1 ? first!.name : `${cars.length} cars`;
  const line = next
    ? `${next.title}: ${status!.when}`
    : cars.length === 0
      ? 'Pickerl, service, insurance and vignette reminders from your documents.'
      : 'Nothing due. Add documents to get reminders.';
  return (
    <Pressable
      onPress={() => router.push('/car')}
      accessibilityRole="button"
      accessibilityLabel={`Car. ${title}. ${line}`}
      style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
      testID="home-car-card">
      {first ? (
        <CarArt car={first} width={112} />
      ) : (
        <View style={styles.placeholder}>
          <CarArt car={{ look: null }} width={112} />
        </View>
      )}
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <AppText variant="heading" numberOfLines={1} style={styles.flex}>
            {title}
          </AppText>
          {status && (status.tone === 'danger' || status.tone === 'warning') ? (
            <Tag label={status.label} tone={status.tone} />
          ) : null}
        </View>
        <AppText variant="caption" tone="secondary" numberOfLines={3}>
          {line}
        </AppText>
      </View>
      <PixelIcon name="chevron" size={18} color={colors.text.secondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: touchTarget + 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: colors.border.subtle,
    borderBottomColor: colors.bg.sunken,
    backgroundColor: colors.bg.raised,
  },
  pressed: { opacity: 0.85 },
  placeholder: { opacity: 0.55 },
  text: { flex: 1, gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
