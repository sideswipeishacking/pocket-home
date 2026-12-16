/**
 * Unit-project setup. Skia draws with native/WASM code Jest can't load; the shelf grid it draws
 * is covered by the sprite unit tests, so here it renders nothing.
 */
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: () => null,
  Picture: () => null,
  Skia: {},
  createPicture: () => null,
}));

// jest-expo's expo-crypto mock returns nothing; ids and hashes need to be real.
jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return {
    randomUUID: () => nodeCrypto.randomUUID(),
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_algorithm: string, data: string) =>
      nodeCrypto.createHash('sha256').update(data).digest('hex'),
  };
});

// Screens and sheets read safe-area insets; the library ships a mock with fixed values.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
