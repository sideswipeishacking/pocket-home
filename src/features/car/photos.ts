/**
 * Car photos and document photos: kept on the phone first (they work offline), uploaded to the
 * household's private car-docs folder when online. Paths: <user id>/<document id>.jpg. The text
 * on them is read on the phone; nothing is sent anywhere to be read.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { isNotNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { carDocuments } from '@/db/schema';
import { readMeta, writeMeta } from '@/db/sync';
import { supabase } from '@/lib/supabase';
import { currentUserId } from '@/lib/user';

const BUCKET = 'car-docs';
const UPLOADED = 'uploaded_car_docs';

const folder = () => new Directory(Paths.document, 'car-docs');

export function localCarFile(docId: string): File {
  return new File(folder(), `${docId}.jpg`);
}

/** Copy a picked or taken photo into the app's folder; returns the storage path to save. */
export function keepCarPhoto(docId: string, sourceUri: string): string {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = localCarFile(docId);
  if (target.exists) target.delete();
  new File(sourceUri).copy(target);
  return `${currentUserId()}/${docId}.jpg`;
}

/** URI to show: the local copy, or a short-lived signed link for one taken on another phone. */
export async function carPhotoUri(
  docId: string,
  storagePath: string | null,
): Promise<string | null> {
  const local = localCarFile(docId);
  if (local.exists) return local.uri;
  if (!storagePath || !supabase) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 600);
  return data?.signedUrl ?? null;
}

/** Upload photos not yet on the server. Called after each sync. */
export async function uploadPendingCarPhotos(): Promise<void> {
  if (!supabase) return;
  const done = new Set<string>(JSON.parse(readMeta(UPLOADED) ?? '[]') as string[]);
  const rows = getDb()
    .select({ id: carDocuments.id, path: carDocuments.image_path })
    .from(carDocuments)
    .where(isNotNull(carDocuments.image_path))
    .all();
  for (const row of rows) {
    if (!row.path || done.has(row.id)) continue;
    const file = localCarFile(row.id);
    if (!file.exists) continue;
    const bytes = await file.bytes();
    const { error } = await supabase.storage.from(BUCKET).upload(row.path, bytes, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (error) return; // try again after the next sync
    done.add(row.id);
    writeMeta(UPLOADED, JSON.stringify([...done]));
  }
}

/** Remove a photo from the phone and (best effort) from the household's storage. */
export async function forgetCarPhoto(docId: string, storagePath: string | null): Promise<void> {
  const local = localCarFile(docId);
  if (local.exists) local.delete();
  if (storagePath && supabase) await supabase.storage.from(BUCKET).remove([storagePath]);
}
