/**
 * Receipt and label photos: kept on the device first (so they work offline), uploaded to the
 * household's private storage folder when online. Paths: <user id>/<receipt id>.jpg.
 */
import { Directory, File, Paths } from 'expo-file-system';

import { readMeta, writeMeta } from '@/db/sync';
import { supabase } from '@/lib/supabase';
import { currentUserId } from '@/lib/user';

import { queryReceipts, updateReceipt } from './repo';

const folder = () => new Directory(Paths.document, 'receipts');

export function localReceiptFile(receiptId: string): File {
  return new File(folder(), `${receiptId}.jpg`);
}

export function saveReceiptPhoto(receiptId: string, sourceUri: string): string {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = localReceiptFile(receiptId);
  if (target.exists) target.delete();
  new File(sourceUri).copy(target);
  const storagePath = `${currentUserId()}/${receiptId}.jpg`;
  updateReceipt(receiptId, { image_path: storagePath });
  return target.uri;
}

/** URI to show: the local copy, or a short-lived signed URL for a photo taken on another device. */
export async function receiptImageUri(
  receiptId: string,
  storagePath: string | null,
): Promise<string | null> {
  const local = localReceiptFile(receiptId);
  if (local.exists) return local.uri;
  if (!storagePath || !supabase) return null;
  const { data } = await supabase.storage.from('receipts').createSignedUrl(storagePath, 600);
  return data?.signedUrl ?? null;
}

/** Upload photos not yet on the server. Called after each sync. */
export async function uploadPendingPhotos(): Promise<void> {
  if (!supabase) return;
  const done = new Set<string>(JSON.parse(readMeta('uploaded_photos') ?? '[]') as string[]);
  for (const receipt of queryReceipts()) {
    if (!receipt.image_path || done.has(receipt.id)) continue;
    const file = localReceiptFile(receipt.id);
    if (!file.exists) continue;
    const bytes = await file.bytes();
    const { error } = await supabase.storage.from('receipts').upload(receipt.image_path, bytes, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (error) return; // try again after the next sync
    done.add(receipt.id);
    writeMeta('uploaded_photos', JSON.stringify([...done]));
  }
}

// Label photos (Add item: "Photograph label") -------------------------------------------------

const labelFolder = () => new Directory(Paths.document, 'labels');

export function localLabelFile(id: string): File {
  return new File(labelFolder(), `${id}.jpg`);
}

/** Keep a label photo on the device; returns the storage path to record on the product. */
export function saveLabelPhoto(id: string, sourceUri: string): string {
  const dir = labelFolder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = localLabelFile(id);
  if (target.exists) target.delete();
  new File(sourceUri).copy(target);
  return `${currentUserId()}/${id}.jpg`;
}

export async function uploadPendingLabels(paths: string[]): Promise<void> {
  if (!supabase) return;
  const done = new Set<string>(JSON.parse(readMeta('uploaded_labels') ?? '[]') as string[]);
  for (const path of paths) {
    if (done.has(path)) continue;
    const id = path
      .split('/')
      .pop()
      ?.replace(/\.jpg$/, '');
    if (!id) continue;
    const file = localLabelFile(id);
    if (!file.exists) continue;
    const { error } = await supabase.storage
      .from('labels')
      .upload(path, await file.bytes(), { contentType: 'image/jpeg', upsert: true });
    if (error) return;
    done.add(path);
    writeMeta('uploaded_labels', JSON.stringify([...done]));
  }
}

/**
 * Something to show for a product picture: a link as is, our own photo from this phone, or a
 * short-lived signed link when it was taken on another device (null while offline).
 */
export function localProductImage(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^(https?|file):/.test(path)) return path;
  const id = path
    .split('/')
    .pop()
    ?.replace(/\.jpg$/, '');
  if (!id) return null;
  const file = localLabelFile(id);
  return file.exists ? file.uri : null;
}

export async function productImageUri(path: string | null | undefined): Promise<string | null> {
  const local = localProductImage(path);
  if (local || !path || !supabase) return local;
  const { data } = await supabase.storage.from('labels').createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}
