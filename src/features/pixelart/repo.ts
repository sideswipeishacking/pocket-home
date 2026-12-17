/**
 * Custom room and cupboard art: one location_art row per location, written through commit() so
 * it works offline and syncs like everything else. No row = the ready-made scene.
 */
import { eq } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { nowIso, stableId } from '@/db/ids';
import { commit } from '@/db/mutate';
import { locationArt, type Location } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { currentUserId } from '@/lib/user';

import { artBytes, MAX_ART_BYTES, parseArt, serialiseArt, type PixelArt } from './art';
import { defaultArtFor } from './scenes';

const TABLES = ['location_art'] as const;

/** The custom art saved for a location, or null when it shows its ready-made scene. */
export function queryArt(locationId: string): PixelArt | null {
  const row = getDb()
    .select()
    .from(locationArt)
    .where(eq(locationArt.location_id, locationId))
    .get();
  return row ? parseArt(row.art) : null;
}

/** Every saved custom art, by location id. */
export function queryArtMap(): Map<string, PixelArt> {
  const map = new Map<string, PixelArt>();
  for (const row of getDb().select().from(locationArt).all()) {
    const art = parseArt(row.art);
    if (art) map.set(row.location_id, art);
  }
  return map;
}

export function useCustomArt(locationId: string | null | undefined): PixelArt | null {
  return useDbQuery(() => (locationId ? queryArt(locationId) : null), TABLES, [locationId ?? null]);
}

export function useArtMap(): Map<string, PixelArt> {
  return useDbQuery(queryArtMap, TABLES, []);
}

/** What a location shows: its custom art, else its ready-made scene. */
export function artFor(
  location: Pick<Location, 'id' | 'kind' | 'room' | 'cabinet'>,
  custom: Map<string, PixelArt> | PixelArt | null,
): PixelArt {
  const saved = custom instanceof Map ? custom.get(location.id) : custom;
  return saved ?? defaultArtFor(location);
}

export class ArtTooLargeError extends Error {
  constructor() {
    super('This picture has too much detail to save. Lower the detail or the colours.');
  }
}

/**
 * Save art for a location. The row id is derived from the location, so the same place edited on
 * two devices is still one row (location_id is unique on the server).
 */
export async function saveArt(locationId: string, art: PixelArt): Promise<void> {
  if (artBytes(art) > MAX_ART_BYTES) throw new ArtTooLargeError();
  const existing = getDb()
    .select({ id: locationArt.id })
    .from(locationArt)
    .where(eq(locationArt.location_id, locationId))
    .get();
  const id = existing?.id ?? (await stableId(`location_art:${locationId}`));
  commit([
    {
      entity: 'location_art',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        location_id: locationId,
        art: serialiseArt(art),
        updated_at: nowIso(),
      },
    },
  ]);
}

/** Back to the ready-made scene: the custom art is removed. */
export function resetArt(locationId: string): void {
  const existing = getDb()
    .select({ id: locationArt.id })
    .from(locationArt)
    .where(eq(locationArt.location_id, locationId))
    .get();
  if (!existing) return;
  commit([{ entity: 'location_art', op: 'delete', key: { id: existing.id } }]);
}
