/**
 * Public app configuration. Expo inlines EXPO_PUBLIC_* variables at build time, and only when they
 * are read as `process.env.EXPO_PUBLIC_NAME` (no destructuring).
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

export type BackendConfig = { url: string; key: string };

/** Null when the build has no backend configured; the app then shows setup instructions. */
export const backendConfig: BackendConfig | null =
  url && key ? { url: url.replace(/\/+$/, ''), key } : null;
