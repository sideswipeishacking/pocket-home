import * as SecureStore from 'expo-secure-store';

/**
 * Supabase auth storage backed by the iOS Keychain / Android Keystore via expo-secure-store.
 *
 * A session (access + refresh token and user JSON) can exceed the ~2 KB that older Expo docs
 * give as the safe size for one SecureStore value, so values are split into chunks:
 *   <key>.n = number of chunks, <key>.0 ... <key>.(n-1) = the chunks.
 * Nothing is ever written to AsyncStorage or logged.
 */

const CHUNK_SIZE = 1800;
const options: SecureStore.SecureStoreOptions = {
  // Readable after the first unlock so background tasks (notifications, widgets) can refresh.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

/** SecureStore keys may only contain letters, digits, ".", "-" and "_". */
export function storageKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

export function splitIntoChunks(value: string, size = CHUNK_SIZE): string[] {
  if (value.length === 0) return [''];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += size) chunks.push(value.slice(i, i + size));
  return chunks;
}

async function chunkCount(base: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(`${base}.n`, options);
  const count = raw === null ? 0 : Number.parseInt(raw, 10);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const base = storageKey(key);
    const count = await chunkCount(base);
    if (count === 0) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${base}.${i}`, options)),
    );
    // A missing chunk means an interrupted write: treat it as signed out rather than parse garbage.
    if (parts.some((part) => part === null)) return null;
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    const base = storageKey(key);
    const previous = await chunkCount(base);
    const chunks = splitIntoChunks(value);
    for (const [i, chunk] of chunks.entries()) {
      await SecureStore.setItemAsync(`${base}.${i}`, chunk, options);
    }
    await SecureStore.setItemAsync(`${base}.n`, String(chunks.length), options);
    for (let i = chunks.length; i < previous; i += 1) {
      await SecureStore.deleteItemAsync(`${base}.${i}`, options);
    }
  },

  async removeItem(key: string): Promise<void> {
    const base = storageKey(key);
    const count = await chunkCount(base);
    await SecureStore.deleteItemAsync(`${base}.n`, options);
    for (let i = 0; i < count; i += 1) {
      await SecureStore.deleteItemAsync(`${base}.${i}`, options);
    }
  },
};
