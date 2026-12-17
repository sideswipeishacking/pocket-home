/**
 * Decode a photo on the device with Skia: read the file, decode it, draw the centred 3:2 crop
 * into a small CPU surface (mipmapped, so the shrink averages instead of skipping pixels) and
 * read the RGBA pixels back. The palette work then happens in pure code (quantize.ts).
 */
import { AlphaType, ColorType, FilterMode, MipmapMode, Skia } from '@shopify/react-native-skia';
import { File } from 'expo-file-system';

import { SCENE_H, SCENE_W } from './art';
import { coverCrop } from './quantize';

export type DecodedPhoto = { rgba: Uint8Array; width: number; height: number };

/** Decoded sample size: 4× the scene, 2× the finest detail step. */
export const PHOTO_SAMPLE = { w: SCENE_W * 4, h: SCENE_H * 4 };

export const photoSupported = true;

export async function decodePhoto(uri: string): Promise<DecodedPhoto> {
  const bytes = await new File(uri).bytes();
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
  if (!image) throw new Error('This photo could not be read. Try another one.');
  const { w, h } = PHOTO_SAMPLE;
  const crop = coverCrop(image.width(), image.height(), w / h);
  const surface = Skia.Surface.Make(w, h);
  if (!surface) throw new Error('Not enough memory to read this photo.');
  surface
    .getCanvas()
    .drawImageRectOptions(
      image,
      Skia.XYWHRect(crop.x, crop.y, crop.w, crop.h),
      Skia.XYWHRect(0, 0, w, h),
      FilterMode.Linear,
      MipmapMode.Linear,
    );
  surface.flush();
  const pixels = surface.makeImageSnapshot().readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  if (!pixels || !(pixels instanceof Uint8Array)) {
    throw new Error('This photo could not be read. Try another one.');
  }
  return { rgba: pixels, width: w, height: h };
}
