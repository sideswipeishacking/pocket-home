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

// Gesture Handler's hooks (sliders) install UI-runtime bindings from its native module; the
// library ships Jest mocks for the module and its detectors.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('react-native-gesture-handler/jestSetup');

// Screens and sheets read safe-area insets; the library ships a mock with fixed values.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// Reanimated and its worklets runtime need the native side; both ship Jest mocks. Under
// jest-expo's native platform Reanimated loads its native initializer, which hands a CSS event
// handler to the JS fallback module that has none: that one call is made a no-op.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/css/native/proxy', () => ({
  ...jest.requireActual('react-native-reanimated/src/css/native/proxy'),
  setCSSEventHandler: () => undefined,
}));
jest.mock('react-native-reanimated', () => jest.requireActual('react-native-reanimated/mock'));
