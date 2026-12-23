/**
 * The car's pixel picture: body shape, paint (picked, from a photo of the car, or from the
 * colour on the Zulassungsschein), roof, wheels and extras. Drawn on the phone.
 */
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, InlineMessage, Screen, SectionHeader } from '@/components';
import { newId } from '@/db/ids';
import type { Car } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import {
  colourFromWord,
  paintFromPhoto,
  PAINT_NAMES,
  PAINT_SWATCHES,
} from '@/features/car/look/colour';
import {
  BODY_LABELS,
  CAR_BODIES,
  CAR_EXTRAS,
  carScene,
  DEFAULT_RIM,
  defaultLook,
  EXTRA_LABELS,
  parseLook,
  WHEEL_LABELS,
  WHEEL_STYLES,
  type CarLook,
} from '@/features/car/look/look';
import { keepCarPhoto } from '@/features/car/photos';
import {
  CAR_TABLES,
  carToday,
  queryCar,
  queryDocuments,
  saveDocument,
  updateCar,
} from '@/features/car/repo';
import { ChoiceChips } from '@/features/chores/ui/ChoiceChips';
import { decodePhoto } from '@/features/pixelart/photo';
import { ArtView } from '@/features/pixelart/ui/ArtView';
import { Swatches } from '@/features/pixelart/ui/controls';
import { useLayout } from '@/lib/useLayout';
import { space } from '@/theme';

const RIM_NAMES: Record<string, string> = {
  [DEFAULT_RIM]: 'silver',
  '#8A929E': 'grey',
  '#3A3F48': 'dark grey',
  '#1C1F24': 'black',
  '#D9B45A': 'gold',
  '#F2F2F2': 'white',
};
const RIMS = Object.keys(RIM_NAMES);

/** A colour read from a photo is exact, so usually not one of the swatches. */
function ownPaint(hex: string | null | undefined): string | null {
  if (!hex) return null;
  const up = hex.toUpperCase();
  return PAINT_SWATCHES.some((c) => c.toUpperCase() === up) ? null : up;
}

export default function CarLookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useDbQuery(
    () => {
      const car = queryCar(id);
      if (!car) return null;
      const papers = queryDocuments(car.id).find(
        (d) => d.kind === 'registration' && typeof d.fields.colour === 'string',
      );
      return { car, paperColour: (papers?.fields.colour as string | undefined) ?? null };
    },
    CAR_TABLES,
    [id],
  );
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
  return <LookEditor key={data.car.id} car={data.car} paperColour={data.paperColour} />;
}

function LookEditor({ car, paperColour }: { car: Car; paperColour: string | null }) {
  const { width, isTabletLayout } = useLayout();
  const [look, setLook] = useState<CarLook>(() => parseLook(car.look) ?? defaultLook());
  // The photo's own colour stays first in the paint swatches, so it can be picked again.
  const [photoPaint, setPhotoPaint] = useState<string | null>(() => ownPaint(look.colour));
  const paints = useMemo(
    () => ({
      colours: photoPaint ? [photoPaint, ...PAINT_SWATCHES] : PAINT_SWATCHES,
      names: photoPaint ? { ...PAINT_NAMES, [photoPaint]: 'from your photo' } : PAINT_NAMES,
    }),
    [photoPaint],
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const set = (values: Partial<CarLook>) => setLook((l) => ({ ...l, ...values }));
  const art = useMemo(() => carScene(look), [look]);
  const paperHex = paperColour ? colourFromWord(paperColour) : null;
  const previewWidth = Math.min(width - space.xl * 2, isTabletLayout ? 520 : 440);

  const fromPhoto = async (camera: boolean) => {
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setNote({
          tone: 'warning',
          text: 'The camera is not allowed. You can choose a photo instead.',
        });
        return;
      }
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
    const picked = await (
      camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options)
    ).catch(() => null);
    const uri = picked && !picked.canceled ? picked.assets[0]?.uri : null;
    if (!uri) return;
    setBusy(true);
    try {
      // The photo joins the car's documents (synced privately); its colour is worked out here.
      const docId = newId();
      const path = keepCarPhoto(docId, uri);
      await saveDocument({
        id: docId,
        carId: car.id,
        kind: 'photo',
        title: 'Photo of the car',
        imagePath: path,
        docDate: carToday(),
      });
      const decoded = await decodePhoto(uri);
      const paint = paintFromPhoto(decoded.rgba, decoded.width, decoded.height);
      set({ colour: paint.hex });
      setPhotoPaint(ownPaint(paint.hex));
      setNote(
        paint.confidence < 0.25
          ? {
              tone: 'warning',
              text: 'Not sure about this colour. Pick the closest one below if it looks wrong.',
            }
          : { tone: 'info', text: 'Colour taken from the photo. The photo is saved with the car.' },
      );
    } catch {
      setNote({
        tone: 'warning',
        text: "This photo couldn't be read. Try another one or pick the colour.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="car-look">
      <View
        style={styles.preview}
        accessibilityRole="image"
        accessibilityLabel={`${BODY_LABELS[look.body]} in the chosen colour`}>
        <ArtView art={art} width={previewWidth} />
      </View>
      {note ? <InlineMessage tone={note.tone} message={note.text} /> : null}

      <Card>
        <SectionHeader title="Shape" icon="edit" />
        <ChoiceChips
          showLabel
          label="Body"
          choices={CAR_BODIES.map((b) => ({ value: b, label: BODY_LABELS[b] }))}
          selected={[look.body]}
          single
          onToggle={(body) => set({ body })}
          testID="look-body"
        />
        <ChoiceChips
          showLabel
          label="Facing"
          choices={[
            { value: 'left', label: 'Left' },
            { value: 'right', label: 'Right' },
          ]}
          selected={[look.facing]}
          single
          onToggle={(facing) => set({ facing })}
        />
      </Card>

      <Card>
        <SectionHeader title="Paint" icon="star" />
        <View style={styles.buttons}>
          <Button
            label="From a photo of the car"
            icon="camera"
            loading={busy}
            onPress={() => void fromPhoto(true)}
            testID="look-photo"
          />
          <Button
            label="Choose a photo"
            icon="download"
            variant="secondary"
            disabled={busy}
            onPress={() => void fromPhoto(false)}
          />
        </View>
        {paperHex ? (
          <Button
            label={`Colour from the papers: ${paperColour}`}
            variant="ghost"
            onPress={() => set({ colour: paperHex })}
          />
        ) : null}
        <Swatches
          label="Paint"
          colours={paints.colours}
          names={paints.names}
          value={look.colour}
          onChange={(colour) => set({ colour })}
        />
        <ChoiceChips
          showLabel
          label="Roof"
          choices={[
            { value: 'same', label: 'Same as paint' },
            { value: 'other', label: 'Different colour' },
          ]}
          selected={[look.roof ? 'other' : 'same']}
          single
          onToggle={(v) => set({ roof: v === 'same' ? null : (look.roof ?? '#1C1F24') })}
        />
        {look.roof ? (
          <Swatches
            label="Roof colour"
            colours={PAINT_SWATCHES}
            names={PAINT_NAMES}
            value={look.roof}
            onChange={(roof) => set({ roof })}
          />
        ) : null}
      </Card>

      <Card>
        <SectionHeader title="Wheels and extras" icon="settings" />
        <ChoiceChips
          showLabel
          label="Wheels"
          choices={WHEEL_STYLES.map((w) => ({ value: w, label: WHEEL_LABELS[w] }))}
          selected={[look.wheels]}
          single
          onToggle={(wheels) => set({ wheels })}
        />
        <Swatches
          label="Rims"
          colours={RIMS}
          names={RIM_NAMES}
          value={look.rim}
          onChange={(rim) => set({ rim })}
        />
        <ChoiceChips
          showLabel
          label="Extras"
          choices={CAR_EXTRAS.map((e) => ({ value: e, label: EXTRA_LABELS[e] }))}
          selected={look.extras}
          onToggle={(e) =>
            set({
              extras: look.extras.includes(e)
                ? look.extras.filter((x) => x !== e)
                : [...look.extras, e],
            })
          }
        />
      </Card>

      <Button
        label="Save the picture"
        icon="check"
        size="large"
        onPress={async () => {
          await updateCar(car.id, { look: look as unknown as Record<string, unknown> });
          router.back();
        }}
        testID="look-save"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { alignSelf: 'center', borderRadius: 12, overflow: 'hidden' },
  buttons: { gap: space.sm },
});
