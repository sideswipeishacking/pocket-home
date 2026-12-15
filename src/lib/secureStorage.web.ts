/**
 * Web build only, for previewing screens in a browser during development. Pocket Home ships to
 * iOS and Android, where src/lib/secureStorage.ts keeps the session in the Keychain/Keystore.
 * Browsers have no equivalent, so the session sits in localStorage here.
 */

export function storageKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

export function splitIntoChunks(value: string, size = 1800): string[] {
  if (value.length === 0) return [''];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += size) chunks.push(value.slice(i, i + size));
  return chunks;
}

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    return globalThis.localStorage?.getItem(storageKey(key)) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    globalThis.localStorage?.setItem(storageKey(key), value);
  },
  async removeItem(key: string): Promise<void> {
    globalThis.localStorage?.removeItem(storageKey(key));
  },
};
