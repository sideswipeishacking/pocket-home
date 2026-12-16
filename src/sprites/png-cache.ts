/**
 * PNG copies of sprites on disk at 96, 192 and 256 px, for notification attachments and iOS
 * widget images. Written once per sprite and size; the file name is the sprite's cache key.
 */
import { Directory, File, Paths } from 'expo-file-system';

import { encodeSpritePng } from './png';
import { resolveSprite, type SpriteSource } from './product-sprite';

export const PNG_SIZES = [96, 192, 256] as const;
export type PngSize = (typeof PNG_SIZES)[number];

function safeName(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, '_');
}

/** Writes (if needed) and returns the file URI, or null when the sprite can't be drawn. */
export async function spritePng(
  source: SpriteSource,
  size: PngSize,
  directory: Directory = new Directory(Paths.cache, 'sprites'),
): Promise<string | null> {
  const resolved = resolveSprite(source);
  if (!resolved) return null;
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  const file = new File(directory, `${safeName(resolved.key)}-${size}.png`);
  if (!file.exists) {
    file.create({ overwrite: true });
    await file.write(encodeSpritePng(resolved.sprite, size));
  }
  return file.uri;
}
