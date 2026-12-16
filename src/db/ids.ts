import * as Crypto from 'expo-crypto';

/** Random UUID for a new row, made on the device so it can be created offline. */
export function newId(): string {
  return Crypto.randomUUID();
}

/**
 * A stable UUID for a natural key (for example a chore occurrence: chore id + due time), so the
 * same occurrence made on two devices, or after a reinstall, is one row on the server.
 */
export async function stableId(key: string): Promise<string> {
  const hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key);
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
