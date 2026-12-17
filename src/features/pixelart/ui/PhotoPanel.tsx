/**
 * Turn a photo into the picture's background: take or choose one, then pick how chunky (detail)
 * and how many colours. Runs on the phone; nothing is uploaded. The preview is the canvas above.
 */
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText, Button } from '@/components';
import { space } from '@/theme';

import { decodePhoto, photoSupported, type DecodedPhoto } from '../photo';
import {
  DETAIL_STEPS,
  MAX_PHOTO_COLOURS,
  MIN_COLOURS,
  pixelate,
  type QuantizedPicture,
} from '../quantize';
import { PixelSlider } from './controls';

const DEFAULT_DETAIL = 2;
const DEFAULT_COLOURS = 10;

function make(photo: DecodedPhoto, detail: number, colours: number): QuantizedPicture {
  const step = DETAIL_STEPS[detail] ?? DETAIL_STEPS[DEFAULT_DETAIL];
  return pixelate(photo.rgba, photo.width, photo.height, step.w, step.h, colours);
}

export function PhotoPanel({
  hasPicture,
  onPicture,
}: {
  hasPicture: boolean;
  /** `record` is true for a new photo (one undo step), false while adjusting it. */
  onPicture: (picture: QuantizedPicture | null, record: boolean) => void;
}) {
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);
  const [detail, setDetail] = useState(DEFAULT_DETAIL);
  const [colours, setColours] = useState(DEFAULT_COLOURS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!photoSupported) {
    return (
      <AppText tone="secondary">
        Turning a photo into pixel art needs the app on your phone or tablet.
      </AppText>
    );
  }

  const pick = async (fromCamera: boolean) => {
    setError(null);
    const options = { mediaTypes: ['images' as const], quality: 0.9 };
    const result = await (
      fromCamera
        ? ImagePicker.launchCameraAsync(options)
        : ImagePicker.launchImageLibraryAsync(options)
    ).catch(() => null);
    const uri = result && !result.canceled ? (result.assets[0]?.uri ?? null) : null;
    if (!uri) return;
    setBusy(true);
    try {
      const decoded = await decodePhoto(uri);
      setPhoto(decoded);
      onPicture(make(decoded, detail, colours), true);
    } catch {
      setError('That photo could not be read. Try another one.');
    } finally {
      setBusy(false);
    }
  };

  const adjust = (nextDetail: number, nextColours: number) => {
    setDetail(nextDetail);
    setColours(nextColours);
    if (photo) onPicture(make(photo, nextDetail, nextColours), false);
  };

  return (
    <View style={styles.panel}>
      <AppText tone="secondary">
        The photo becomes the room&apos;s walls and floor, drawn in pixels. Furniture stays on top.
      </AppText>
      <View style={styles.row}>
        {Platform.OS !== 'web' ? (
          <Button
            label="Take a photo"
            icon="camera"
            onPress={() => void pick(true)}
            loading={busy}
            testID="art-photo-camera"
          />
        ) : null}
        <Button
          label="Choose a photo"
          icon="search"
          variant="secondary"
          onPress={() => void pick(false)}
          disabled={busy}
          testID="art-photo-library"
        />
      </View>
      {error ? <AppText tone="danger">{error}</AppText> : null}
      {photo ? (
        <>
          <PixelSlider
            label="Detail"
            value={detail}
            min={0}
            max={DETAIL_STEPS.length - 1}
            format={(v) => DETAIL_STEPS[v]?.label ?? ''}
            onChange={(v) => adjust(v, colours)}
            testID="art-photo-detail"
          />
          <PixelSlider
            label="Colours"
            value={colours}
            min={MIN_COLOURS}
            max={MAX_PHOTO_COLOURS}
            onChange={(v) => adjust(detail, v)}
            testID="art-photo-colours"
          />
        </>
      ) : null}
      {hasPicture ? (
        <Button
          label="Remove the photo"
          icon="trash"
          variant="ghost"
          onPress={() => {
            setPhoto(null);
            onPicture(null, true);
          }}
          testID="art-photo-remove"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
