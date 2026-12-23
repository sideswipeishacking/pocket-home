/**
 * Form fields for the car screens: dates typed the Austrian way (14.03.2019) with a calendar
 * for near ones, months (03/2028), whole numbers (km, kW) and euro amounts.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, IconButton, TextField } from '@/components';
import { DatePickerSheet } from '@/components/DatePickerSheet';
import { space } from '@/theme';

import { dayText, monthText } from '../deadlines';
import { isDate, isMonth } from '../rules';

const pad = (n: number) => String(n).padStart(2, '0');

/** "14.03.2019", "14.3.19", "2019-03-14" → '2019-03-14' (null when not a real date). */
export function parseTypedDate(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) {
    y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
  } else {
    m = /^(\d{1,2})[./ -](\d{1,2})[./ -](\d{2}|\d{4})$/.exec(t);
    if (!m) return null;
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
    if (m[3]!.length === 2) y += y < 70 ? 2000 : 1900;
  }
  const iso = `${y}-${pad(mo)}-${pad(d)}`;
  if (!isDate(iso)) return null;
  const check = new Date(`${iso}T12:00:00Z`);
  return check.getUTCDate() === d && check.getUTCMonth() + 1 === mo ? iso : null;
}

/** "03/2028", "3/28", "03.2028" → '2028-03'. */
export function parseTypedMonth(text: string): string | null {
  const m = /^(\d{1,2})[./ -](\d{2}|\d{4})$/.exec(text.trim());
  if (!m) return null;
  let y = Number(m[2]);
  if (m[2]!.length === 2) y += 2000;
  const month = `${y}-${pad(Number(m[1]))}`;
  return isMonth(month) ? month : null;
}

export const typedDate = (iso: string | null | undefined) =>
  iso && isDate(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '';
export const typedMonth = (month: string | null | undefined) =>
  month && isMonth(month) ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '';

/** Whole number from text with Austrian thousands dots ("60.000" → 60000). */
export function parseWhole(text: string): number | null {
  const t = text.replace(/[\s.']/g, '').replace(/km$/i, '');
  if (!/^\d{1,9}$/.test(t)) return null;
  return Number(t);
}

/** "3,5", "3.5", "4" → 3.5 / 4; a trailing comma while typing still counts ("3," → 3). */
export function parseDecimal(text: string): number | null {
  const t = text.replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,4}(\.\d{0,2})?$/.test(t)) return null;
  return Number(t);
}

/** "1.234,56", "89,90", "89.90", "€ 12" → cents. */
export function parseEuroText(text: string): number | null {
  let t = text.replace(/€|eur/gi, '').replace(/\s/g, '');
  if (!t) return null;
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

type FieldProps<T> = {
  label: string;
  value: T | null;
  onChange: (value: T | null) => void;
  hint?: string;
  optional?: boolean;
  testID?: string;
};

/** Text kept while typing; the parsed value is reported as soon as it is valid (or cleared). */
function useTyped<T>(
  value: T | null,
  format: (v: T | null) => string,
  parse: (t: string) => T | null,
  onChange: (v: T | null) => void,
) {
  const [text, setText] = useState(() => format(value));
  const [bad, setBad] = useState(false);
  // Follow outside changes (a value read from a photo) unless the text already means it.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (parse(text) !== value) {
      setText(format(value));
      setBad(false);
    }
  }
  return {
    text,
    bad,
    onChangeText: (t: string) => {
      setText(t);
      if (!t.trim()) {
        setBad(false);
        onChange(null);
        return;
      }
      const v = parse(t);
      setBad(v === null);
      if (v !== null) onChange(v);
    },
  };
}

export function DateInput({ label, value, onChange, hint, optional, testID }: FieldProps<string>) {
  const [open, setOpen] = useState(false);
  const typed = useTyped(value, typedDate, parseTypedDate, onChange);
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <TextField
          label={label}
          value={typed.text}
          onChangeText={typed.onChangeText}
          placeholder="DD.MM.YYYY"
          keyboardType="numbers-and-punctuation"
          optional={optional}
          hint={value ? dayText(value) : hint}
          error={typed.bad ? 'Type it as day.month.year, like 14.03.2027.' : null}
          testID={testID}
        />
      </View>
      <View style={styles.calendar}>
        <IconButton
          icon="calendar"
          accessibilityLabel={`${label}: pick on a calendar`}
          onPress={() => setOpen(true)}
        />
      </View>
      <DatePickerSheet
        visible={open}
        title={label}
        value={value ? new Date(`${value}T12:00:00`) : new Date()}
        onClose={() => setOpen(false)}
        onPick={(d) => {
          onChange(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
          setOpen(false);
        }}
      />
    </View>
  );
}

export function MonthInput({ label, value, onChange, hint, optional, testID }: FieldProps<string>) {
  const typed = useTyped(value, typedMonth, parseTypedMonth, onChange);
  return (
    <TextField
      label={label}
      value={typed.text}
      onChangeText={typed.onChangeText}
      placeholder="MM/YYYY"
      keyboardType="numbers-and-punctuation"
      optional={optional}
      hint={value ? monthText(value) : hint}
      error={typed.bad ? 'Type it as month/year, like 03/2028.' : null}
      testID={testID}
    />
  );
}

export function WholeInput({
  label,
  value,
  onChange,
  hint,
  optional,
  testID,
  unit,
}: FieldProps<number> & { unit?: string }) {
  const typed = useTyped(value, (v) => (v == null ? '' : String(v)), parseWhole, onChange);
  return (
    <TextField
      label={unit ? `${label} (${unit})` : label}
      value={typed.text}
      onChangeText={typed.onChangeText}
      keyboardType="number-pad"
      optional={optional}
      hint={hint}
      error={typed.bad ? 'Whole numbers only.' : null}
      testID={testID}
    />
  );
}

export function DecimalInput({
  label,
  value,
  onChange,
  hint,
  optional,
  testID,
  unit,
}: FieldProps<number> & { unit?: string }) {
  const typed = useTyped(
    value,
    (v) => (v == null ? '' : String(v).replace('.', ',')),
    parseDecimal,
    onChange,
  );
  return (
    <TextField
      label={unit ? `${label} (${unit})` : label}
      value={typed.text}
      onChangeText={typed.onChangeText}
      keyboardType="decimal-pad"
      optional={optional}
      hint={hint}
      error={typed.bad ? 'Type a number like 3,5.' : null}
      testID={testID}
    />
  );
}

export function EuroInput({ label, value, onChange, hint, optional, testID }: FieldProps<number>) {
  const typed = useTyped(
    value,
    (v) => (v == null ? '' : (v / 100).toFixed(2).replace('.', ',')),
    parseEuroText,
    onChange,
  );
  return (
    <TextField
      label={`${label} (€)`}
      value={typed.text}
      onChangeText={typed.onChangeText}
      keyboardType="decimal-pad"
      placeholder="0,00"
      optional={optional}
      hint={hint}
      error={typed.bad ? 'Type an amount like 89,90.' : null}
      testID={testID}
    />
  );
}

export function FieldNote({ text }: { text: string }) {
  return (
    <AppText variant="caption" tone="secondary">
      {text}
    </AppText>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  grow: { flex: 1 },
  calendar: { paddingTop: 26 },
});
