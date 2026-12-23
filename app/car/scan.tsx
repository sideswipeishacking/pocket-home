/**
 * Add or check a car document: photograph it, the phone reads the text (nothing leaves the phone
 * for reading), the person checks every value, and the car's dates follow.
 */
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  Screen,
  SectionHeader,
  TextField,
  ToggleRow,
} from '@/components';
import { newId } from '@/db/ids';
import type { Car, CarDocKind, CarDocument } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import {
  applyDocument,
  DOC_FIELDS,
  fromFound,
  type FieldDef,
  type FormSources,
  type FormValues,
} from '@/features/car/docForm';
import {
  guessDocKind,
  readInspection,
  readInsurance,
  readRegistration,
  readService,
} from '@/features/car/documents';
import { DOC_LABELS, FUELS } from '@/features/car/labels';
import { carPhotoUri, forgetCarPhoto, keepCarPhoto } from '@/features/car/photos';
import {
  CAR_TABLES,
  carToday,
  deleteDocument,
  queryCar,
  queryDocument,
  queryDocuments,
  saveDocument,
} from '@/features/car/repo';
import { euro } from '@/features/car/status';
import { DateInput, EuroInput, MonthInput, WholeInput } from '@/features/car/ui/fields';
import { ChoiceChips } from '@/features/chores/ui/ChoiceChips';
import { isTextReaderAvailable, readText } from '@/features/recognition/native';
import type { OcrResult } from '@/features/recognition/types';
import { confirmAction } from '@/lib/confirm';
import { stackHeader } from '@/lib/stackHeader';
import { space } from '@/theme';

const KINDS: CarDocKind[] = [
  'registration',
  'inspection',
  'service',
  'quote',
  'insurance',
  'photo',
  'other',
];

const PERIOD_CHOICES = [
  { value: 'year', label: 'Yearly' },
  { value: 'half', label: 'Half-yearly' },
  { value: 'quarter', label: 'Quarterly' },
  { value: 'month', label: 'Monthly' },
];

function readFor(kind: CarDocKind, ocr: OcrResult): Record<string, unknown> {
  switch (kind) {
    case 'registration':
      return readRegistration(ocr);
    case 'inspection':
      return readInspection(ocr);
    case 'service':
    case 'quote': {
      const r = readService(ocr) as Record<string, unknown>;
      return r;
    }
    case 'insurance':
      return readInsurance(ocr);
    default:
      return {};
  }
}

export default function CarScan() {
  const { carId, docId } = useLocalSearchParams<{ carId: string; docId?: string }>();
  const data = useDbQuery(
    () => {
      const car = queryCar(carId);
      if (!car) return null;
      return {
        car,
        doc: docId ? queryDocument(docId) : null,
        quotes: queryDocuments(car.id).filter((d) => d.kind === 'quote'),
      };
    },
    CAR_TABLES,
    [carId, docId ?? null],
  );
  if (!data || (docId && !data.doc)) {
    return (
      <Screen>
        <EmptyState
          illustration="no-results"
          title="Not found"
          body="It may have been removed on another phone."
        />
      </Screen>
    );
  }
  return <DocEditor key={docId ?? 'new'} car={data.car} doc={data.doc} quotes={data.quotes} />;
}

function DocEditor({
  car,
  doc,
  quotes,
}: {
  car: Car;
  doc: CarDocument | null;
  quotes: CarDocument[];
}) {
  const id = useMemo(() => doc?.id ?? newId(), [doc]);
  const [kind, setKind] = useState<CarDocKind | null>(doc?.kind ?? null);
  const [values, setValues] = useState<FormValues>(() => (doc ? (doc.fields as FormValues) : {}));
  const [sources, setSources] = useState<FormSources>({});
  const [imagePath, setImagePath] = useState<string | null>(doc?.image_path ?? null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<{ tone: 'info' | 'warning' | 'success'; text: string } | null>(
    null,
  );
  const [update, setUpdate] = useState(!doc);
  const [quoteId, setQuoteId] = useState<string | null>(doc?.quote_id ?? null);
  const [saving, setSaving] = useState(false);
  const today = carToday();

  useEffect(() => {
    if (doc?.image_path) void carPhotoUri(doc.id, doc.image_path).then(setImageUri);
  }, [doc]);

  const fill = (k: CarDocKind, read: OcrResult) => {
    const { values: found, sources: from } = fromFound(readFor(k, read));
    setValues(found);
    setSources(from);
    const n = Object.keys(found).length;
    const plate = typeof found.plate === 'string' ? found.plate : null;
    const samePlate = (a: string, b: string) =>
      a.replace(/[^A-Z0-9]/gi, '').toUpperCase() === b.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    if (k !== 'registration' && plate && car.plate && !samePlate(plate, car.plate)) {
      setNote({
        tone: 'warning',
        text: `This document shows the plate ${plate}, not ${car.plate}. Check it belongs to ${car.name}.`,
      });
      return;
    }
    setNote(
      n > 0
        ? {
            tone: 'success',
            text: `Read ${n} value${n === 1 ? '' : 's'} from the photo. Check each one: the photo wins.`,
          }
        : {
            tone: 'warning',
            text: 'Nothing was recognised. Type the values in, or retake the photo flat and in good light.',
          },
    );
  };

  const photo = async (camera: boolean) => {
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setNote({ tone: 'warning', text: 'The camera is not allowed. Choose a photo instead.' });
        return;
      }
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.75 };
    const picked = await (
      camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options)
    ).catch(() => null);
    const uri = picked && !picked.canceled ? picked.assets[0]?.uri : null;
    if (!uri) return;
    const path = keepCarPhoto(id, uri);
    setImagePath(path);
    setImageUri(await carPhotoUri(id, path));
    if (kind === 'photo') return;
    if (!isTextReaderAvailable()) {
      setNote({
        tone: 'info',
        text: 'This version of the app cannot read text yet. Type the values in.',
      });
      if (!kind) setKind('other');
      return;
    }
    setReading(true);
    try {
      const read = await readText(uri);
      setOcr(read);
      let k = kind ?? guessDocKind(read);
      // A workshop paper can be an invoice or a Kostenvoranschlag; the reader can tell.
      if (!kind && k === 'service' && readService(read).isQuote?.value) k = 'quote';
      setKind(k);
      fill(k, read);
    } catch {
      setNote({ tone: 'warning', text: "The photo couldn't be read. Type the values in." });
      if (!kind) setKind('other');
    } finally {
      setReading(false);
    }
  };

  const save = async () => {
    if (!kind) return;
    setSaving(true);
    try {
      const fields = { ...values };
      const result = applyDocument(kind, fields, car, today, update);
      await saveDocument(
        {
          id,
          carId: car.id,
          kind,
          title: result.title ?? DOC_LABELS[kind] ?? null,
          imagePath,
          docDate: result.docDate,
          fields,
          amountCents: result.amountCents,
          odometerKm: result.odometerKm,
          quoteId: kind === 'service' ? quoteId : null,
        },
        result.carValues,
        doc ? null : result.cost,
      );
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const setValue = (key: string, value: FormValues[string]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const fields = kind ? DOC_FIELDS[kind] : [];

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="car-scan">
      <Stack.Screen
        options={{ ...stackHeader, title: kind ? DOC_LABELS[kind] : 'Add a document' }}
      />
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={styles.photo}
          contentFit="contain"
          accessibilityLabel="The document photo"
        />
      ) : null}
      <View style={styles.buttons}>
        <Button
          label={imagePath ? 'Retake photo' : 'Take a photo'}
          icon="camera"
          loading={reading}
          onPress={() => void photo(true)}
          testID="doc-camera"
        />
        <Button
          label="Choose a photo"
          icon="download"
          variant="secondary"
          disabled={reading}
          onPress={() => void photo(false)}
          testID="doc-library"
        />
      </View>
      {!imagePath && !doc ? (
        <AppText tone="secondary">
          The text is read on this phone; nothing is sent anywhere to be read. The photo is kept in
          your household’s private storage. You can also pick the kind and type the values in.
        </AppText>
      ) : null}
      {note ? <InlineMessage tone={note.tone} message={note.text} /> : null}

      <Card>
        <ChoiceChips
          showLabel
          label="What is it"
          choices={KINDS.map((k) => ({ value: k, label: DOC_LABELS[k]! }))}
          selected={kind ? [kind] : []}
          single
          onToggle={(k) => {
            setKind(k);
            if (ocr) fill(k, ocr);
          }}
          testID="doc-kind"
        />
      </Card>

      {kind && fields.length > 0 ? (
        <Card>
          <SectionHeader title="Check the values" icon="check" />
          {fields.map((f) => (
            <View key={f.key} style={styles.field}>
              <DocField
                def={f}
                value={values[f.key] ?? null}
                onChange={(v) => setValue(f.key, v)}
              />
              {sources[f.key] ? (
                <AppText variant="caption" tone="secondary" numberOfLines={2}>
                  Read from: “{sources[f.key]}”
                </AppText>
              ) : null}
            </View>
          ))}
          {kind === 'service' && quotes.length > 0 ? (
            <ChoiceChips
              showLabel
              label="It follows the quote"
              choices={[
                { value: 'none', label: 'No quote' },
                ...quotes.map((q) => ({
                  value: q.id,
                  label: `${q.title ?? 'Quote'}${q.amount_cents != null ? ` ${euro(q.amount_cents)}` : ''}`,
                })),
              ]}
              selected={[quoteId ?? 'none']}
              single
              onToggle={(v) => setQuoteId(v === 'none' ? null : v)}
            />
          ) : null}
          {kind !== 'quote' && kind !== 'other' ? (
            <ToggleRow
              label={`Update ${car.name} with these`}
              description={
                kind === 'inspection'
                  ? 'Sets the new Pickerl month and the odometer.'
                  : kind === 'service'
                    ? 'Sets the next service and the odometer; the total goes to running costs.'
                    : kind === 'insurance'
                      ? 'Sets the insurer and the renewal date for the cancellation reminder.'
                      : 'Fills in the car details from the papers.'
              }
              value={update}
              onChange={setUpdate}
            />
          ) : null}
        </Card>
      ) : null}

      <Button
        label={doc ? 'Save' : 'Save document'}
        icon="check"
        size="large"
        disabled={!kind || (kind === 'photo' && !imagePath)}
        loading={saving}
        onPress={() => void save()}
        testID="doc-save"
      />
      {doc ? (
        <Button
          label="Delete document"
          icon="trash"
          variant="danger"
          onPress={async () => {
            const ok = await confirmAction({
              title: 'Delete this document?',
              message: 'The photo is removed from every phone. Costs added from it stay.',
              confirmLabel: 'Delete',
              destructive: true,
            });
            if (!ok) return;
            deleteDocument(doc.id);
            void forgetCarPhoto(doc.id, doc.image_path);
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}

function DocField({
  def,
  value,
  onChange,
}: {
  def: FieldDef;
  value: FormValues[string];
  onChange: (v: FormValues[string]) => void;
}) {
  const s = typeof value === 'string' ? value : null;
  const n = typeof value === 'number' ? value : null;
  switch (def.type) {
    case 'date':
      return <DateInput label={def.label} value={s} onChange={onChange} hint={def.hint} optional />;
    case 'month':
      return (
        <MonthInput label={def.label} value={s} onChange={onChange} hint={def.hint} optional />
      );
    case 'km':
      return <WholeInput label={def.label} unit="km" value={n} onChange={onChange} optional />;
    case 'whole':
      return <WholeInput label={def.label} value={n} onChange={onChange} optional />;
    case 'euro':
      return <EuroInput label={def.label} value={n} onChange={onChange} optional />;
    case 'fuel':
      return (
        <ChoiceChips
          showLabel
          label={def.label}
          choices={FUELS}
          selected={s ? [s] : []}
          single
          onToggle={onChange}
        />
      );
    case 'period':
      return (
        <ChoiceChips
          showLabel
          label={def.label}
          choices={PERIOD_CHOICES}
          selected={s ? [s] : []}
          single
          onToggle={onChange}
        />
      );
    case 'bool':
      return <ToggleRow label={def.label} value={value === true} onChange={onChange} />;
    default:
      return (
        <TextField
          label={def.label}
          value={s ?? ''}
          onChangeText={(t) => onChange(t)}
          autoCapitalize={def.type === 'plate' || def.key === 'vin' ? 'characters' : 'sentences'}
          maxLength={def.key === 'vin' ? 17 : 120}
          hint={def.hint}
          optional
        />
      );
  }
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 260, borderRadius: 12, backgroundColor: '#0A1026' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: { gap: 2 },
});
