import * as SecureStore from 'expo-secure-store';

import { secureSessionStorage, splitIntoChunks, storageKey } from './secureStorage';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK: 0,
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;

beforeEach(() => store.clear());

describe('secureSessionStorage', () => {
  it('round-trips a value larger than one chunk', async () => {
    const session = JSON.stringify({
      access_token: 'a'.repeat(3000),
      refresh_token: 'r'.repeat(40),
    });
    await secureSessionStorage.setItem('sb-local-auth-token', session);
    expect(store.get('sb-local-auth-token.n')).toBe('2');
    await expect(secureSessionStorage.getItem('sb-local-auth-token')).resolves.toBe(session);
  });

  it('keeps every stored chunk under the SecureStore size guidance', async () => {
    await secureSessionStorage.setItem('k', 'x'.repeat(10_000));
    for (const [key, value] of store) {
      if (!key.endsWith('.n')) expect(value.length).toBeLessThanOrEqual(1800);
    }
  });

  it('removes leftover chunks when a value shrinks', async () => {
    await secureSessionStorage.setItem('k', 'x'.repeat(5000));
    await secureSessionStorage.setItem('k', 'short');
    expect([...store.keys()].sort()).toEqual(['k.0', 'k.n']);
    await expect(secureSessionStorage.getItem('k')).resolves.toBe('short');
  });

  it('returns null when nothing is stored or a chunk is missing', async () => {
    await expect(secureSessionStorage.getItem('missing')).resolves.toBeNull();
    await secureSessionStorage.setItem('k', 'y'.repeat(4000));
    store.delete('k.1');
    await expect(secureSessionStorage.getItem('k')).resolves.toBeNull();
  });

  it('removeItem deletes the count and all chunks', async () => {
    await secureSessionStorage.setItem('k', 'z'.repeat(4000));
    await secureSessionStorage.removeItem('k');
    expect(store.size).toBe(0);
  });
});

describe('helpers', () => {
  it('maps keys to the SecureStore character set', () => {
    expect(storageKey('sb-abc:auth/token')).toBe('sb-abc_auth_token');
  });

  it('splits strings into ordered chunks', () => {
    expect(splitIntoChunks('abcdef', 4)).toEqual(['abcd', 'ef']);
    expect(splitIntoChunks('', 4)).toEqual(['']);
  });
});
