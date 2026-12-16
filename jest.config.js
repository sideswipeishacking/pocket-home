/** @type {import('jest').Config} */
module.exports = {
  projects: [
    {
      displayName: 'unit',
      preset: 'jest-expo',
      setupFiles: ['<rootDir>/src/test/setup.ts'],
      testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
      moduleNameMapper: {
        // Real SQL in tests: expo-sqlite's sync API on Node's built-in SQLite (in memory).
        '^expo-sqlite$': '<rootDir>/src/test/expo-sqlite.node.ts',
        '^@/(.*)$': '<rootDir>/src/$1',
      },
    },
    {
      // Runs against a local Supabase stack (npm run db:start + functions:serve).
      displayName: 'integration',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/supabase/tests/**/*.test.ts'],
      transform: { '^.+\\.tsx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
      testTimeout: 30000,
    },
  ],
};
