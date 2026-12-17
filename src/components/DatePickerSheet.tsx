/**
 * Month calendar in a sheet. Plain JS (no native date picker module), so it looks the same on
 * iOS, Android and web. In range mode the first tap sets the start, the second the end.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, space } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { Sheet } from './Sheet';

const sameDay = (a: Date | null, b: Date | null) =>
  !!a &&
  !!b &&
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Single date. */
  value?: Date;
  onPick?: (date: Date) => void;
  /** Range: both days included. */
  range?: { from: Date; to: Date } | null;
  onPickRange?: (from: Date, to: Date) => void;
  max?: Date;
};

export function DatePickerSheet({
  visible,
  title,
  onClose,
  value,
  onPick,
  range,
  onPickRange,
  max,
}: Props) {
  const isRange = !!onPickRange;
  const initial = value ?? range?.from ?? new Date();
  const [month, setMonth] = useState(() => new Date(initial.getFullYear(), initial.getMonth(), 1));
  const [start, setStart] = useState<Date | null>(range?.from ?? null);
  const [end, setEnd] = useState<Date | null>(range?.to ?? null);

  // Reset to the given value each time the sheet opens (state adjusted during render).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      const d = value ?? range?.from ?? new Date();
      setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
      setStart(range?.from ?? null);
      setEnd(range?.to ?? null);
    }
  }

  const first = (month.getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
    ),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const today = startOfDay(new Date());
  const limit = max ? startOfDay(max) : null;
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }),
  );

  const tap = (d: Date) => {
    if (!isRange) {
      onPick?.(d);
      onClose();
      return;
    }
    if (!start || end) {
      setStart(d);
      setEnd(null);
    } else {
      const [a, b] = d < start ? [d, start] : [start, d];
      setStart(a);
      setEnd(b);
    }
  };

  const inRange = (d: Date) => !!start && !!end && d >= start && d <= end;

  return (
    <Sheet visible={visible} title={title} onClose={onClose} testID="date-picker">
      <View style={styles.head}>
        <IconButton
          icon="back"
          accessibilityLabel="Previous month"
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
        />
        <AppText variant="heading" style={styles.flex} center>
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </AppText>
        <IconButton
          icon="chevron"
          accessibilityLabel="Next month"
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
        />
      </View>
      <View style={styles.row}>
        {weekdays.map((w, i) => (
          <AppText key={i} variant="caption" tone="secondary" center style={styles.cell}>
            {w}
          </AppText>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={styles.row}>
          {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={styles.cell} />;
            const disabled = !!limit && d > limit;
            const selected = isRange
              ? sameDay(d, start) || sameDay(d, end)
              : sameDay(d, value ?? null);
            const between = isRange && inRange(d) && !selected;
            return (
              <Pressable
                key={i}
                disabled={disabled}
                onPress={() => tap(d)}
                style={[
                  styles.cell,
                  styles.day,
                  between ? styles.between : null,
                  selected ? styles.selected : null,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled }}
                accessibilityLabel={d.toLocaleDateString(undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}>
                <AppText
                  variant={sameDay(d, today) ? 'bodyStrong' : 'body'}
                  center
                  style={{
                    color: selected
                      ? colors.text.onAccent
                      : disabled
                        ? colors.border.control
                        : colors.text.primary,
                    textDecorationLine: sameDay(d, today) ? 'underline' : 'none',
                  }}>
                  {String(d.getDate())}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ))}
      {isRange ? (
        <>
          <AppText variant="caption" tone="secondary">
            {start && !end ? 'Now tap the last day.' : 'Tap the first day, then the last day.'}
          </AppText>
          <Button
            label="Show this range"
            icon="check"
            disabled={!start}
            onPress={() => {
              if (!start) return;
              onPickRange?.(start, end ?? start);
              onClose();
            }}
            testID="date-range-apply"
          />
        </>
      ) : (
        <Button
          label="Today"
          variant="secondary"
          onPress={() => {
            onPick?.(today);
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  row: { flexDirection: 'row' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  day: { borderRadius: radius.chip },
  between: { backgroundColor: colors.bg.sunken },
  selected: { backgroundColor: colors.accent.mint },
});
