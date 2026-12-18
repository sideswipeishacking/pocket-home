/**
 * Push the current cache to the home-screen widgets after data changes. Android widgets re-render
 * through requestWidgetUpdate; iOS widgets get a snapshot (plus images in the App Group folder).
 */
import { Asset } from 'expo-asset';
import { Directory, File } from 'expo-file-system';
import { Platform } from 'react-native';

import { roomTiles, type RoomKind } from '@/sprites/rooms';
import { encodeSpritePng } from '@/sprites/png';
import { resolveSprite } from '@/sprites/product-sprite';
import { queryProducts } from '@/features/inventory/repo';

import { safeSnapshot, type WidgetSnapshot } from './snapshot';
import type { IosWidgetProps } from './ios/types';

let pending: ReturnType<typeof setTimeout> | null = null;
/** What the widgets were last given: an identical update would only wake the widget extension. */
let lastSent: string | null = null;

export function scheduleWidgetUpdate(): void {
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    void updateWidgets();
  }, 800);
}

export async function updateWidgets(): Promise<void> {
  const snapshot = safeSnapshot();
  try {
    if (Platform.OS === 'android') await updateAndroid(snapshot);
    if (Platform.OS === 'ios') await updateIos(snapshot);
  } catch (error) {
    // Widgets are a convenience; a failed refresh must never break the app.
    if (__DEV__) console.warn('Widget update failed', error);
  }
}

async function updateAndroid(snapshot: WidgetSnapshot) {
  const sent = JSON.stringify(snapshot);
  if (sent === lastSent) return;
  const { requestWidgetUpdate } = await import('react-native-android-widget');
  const { ANDROID_WIDGETS, renderAndroidWidget } = await import('./android/widgets');
  for (const name of ANDROID_WIDGETS) {
    await requestWidgetUpdate({
      widgetName: name,
      renderWidget: (info) => renderAndroidWidget(name, snapshot, info.width, info.height),
    });
  }
  lastSent = sent;
}

function folder(path: string): Directory {
  return new Directory(path.startsWith('file://') ? path : `file://${path}`);
}

async function updateIos(snapshot: WidgetSnapshot) {
  const widgets = await import('expo-widgets');
  const today = (await import('./ios/PocketToday')).default;
  const rooms = (await import('./ios/PocketRooms')).default;
  const dir = folder(widgets.widgetsDirectory);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });

  const productById = new Map(queryProducts().map((p) => [p.id, p]));
  const usedSprites = new Set<string>();
  const alertImage = (productId: string): string | null => {
    const product = productById.get(productId);
    const sprite = product ? resolveSprite(product) : null;
    if (!sprite) return null;
    const name = `sprite-${sprite.key.replace(/[^a-zA-Z0-9]/g, '_')}-96.png`;
    usedSprites.add(name);
    const file = new File(dir, name);
    if (!file.exists) {
      file.create({ overwrite: true });
      file.write(encodeSpritePng(sprite.sprite, 96));
    }
    return file.uri;
  };
  const roomImage = async (kind: string): Promise<string | null> => {
    const key = (kind in roomTiles ? kind : 'storage') as RoomKind;
    const file = new File(dir, `room-${key}.png`);
    if (!file.exists) {
      const asset = await Asset.fromModule(roomTiles[key]).downloadAsync();
      if (!asset.localUri) return null;
      new File(asset.localUri).copy(file);
    }
    return file.uri;
  };

  const props: IosWidgetProps = {
    signedIn: snapshot.signedIn,
    updated: snapshot.updated,
    next: snapshot.nextTask
      ? { title: snapshot.nextTask.title, time: snapshot.nextTask.time }
      : null,
    airing: snapshot.airing ? { time: snapshot.airing.time, until: snapshot.airing.until } : null,
    alerts: snapshot.alerts.map((a) => ({
      name: a.name,
      level: a.level,
      image: alertImage(a.productId),
    })),
    low: snapshot.counts.low,
    out: snapshot.counts.out,
    rooms: await Promise.all(
      snapshot.rooms.map(async (r) => ({
        id: r.id,
        name: r.name,
        items: r.items,
        low: r.low,
        out: r.out,
        image: await roomImage(r.kind),
      })),
    ),
  };
  const sent = JSON.stringify(props);
  if (sent === lastSent) return;
  today.updateSnapshot(props);
  rooms.updateSnapshot(props);
  lastSent = sent;
  removeUnusedSprites(dir, usedSprites);
}

/** Product images the widgets no longer show (renamed art, products back in stock). */
function removeUnusedSprites(dir: Directory, used: ReadonlySet<string>) {
  try {
    for (const entry of dir.list()) {
      if (entry instanceof File && entry.name.startsWith('sprite-') && !used.has(entry.name)) {
        entry.delete();
      }
    }
  } catch {
    // Housekeeping only: a file in use or a listing error just waits for the next update.
  }
}
