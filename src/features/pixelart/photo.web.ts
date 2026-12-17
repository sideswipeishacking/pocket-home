/**
 * Web: the browser decodes the photo and a 2D canvas shrinks the centred 3:2 crop, then the same
 * pure pipeline (quantize.ts) makes the pixel art. Skia is not loaded on web.
 */
import { SCENE_H, SCENE_W } from './art';
import { coverCrop } from './quantize';

export type DecodedPhoto = { rgba: Uint8Array; width: number; height: number };

export const PHOTO_SAMPLE = { w: SCENE_W * 4, h: SCENE_H * 4 };

export const photoSupported = typeof document !== 'undefined';

export async function decodePhoto(uri: string): Promise<DecodedPhoto> {
  const image = document.createElement('img');
  image.decoding = 'async';
  image.src = uri;
  await image.decode().catch(() => {
    throw new Error('This photo could not be read. Try another one.');
  });
  const { w, h } = PHOTO_SAMPLE;
  const crop = coverCrop(image.naturalWidth, image.naturalHeight, w / h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot read photos.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  const data = context.getImageData(0, 0, w, h).data;
  return { rgba: new Uint8Array(data), width: w, height: h };
}
