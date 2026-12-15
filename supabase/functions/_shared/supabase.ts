import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.1';

type KeyKind = 'secret' | 'publishable';

/**
 * Prefer the new key dictionaries (SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS, read with
 * ['default']) and fall back to the legacy service_role / anon keys.
 */
function apiKey(kind: KeyKind): string {
  const dictionary = Deno.env.get(
    kind === 'secret' ? 'SUPABASE_SECRET_KEYS' : 'SUPABASE_PUBLISHABLE_KEYS',
  );
  if (dictionary) {
    try {
      const parsed = JSON.parse(dictionary) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // fall through to the legacy variable
    }
  }
  const legacy = Deno.env.get(
    kind === 'secret' ? 'SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_ANON_KEY',
  );
  if (!legacy) throw new Error(`No ${kind} API key in the function environment`);
  return legacy;
}

function projectUrl(): string {
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) throw new Error('SUPABASE_URL is not set');
  return url;
}

const serverAuth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/** Bypasses RLS. Use only for resolve_login_email, rate limits and the admin API. */
export function adminClient(): SupabaseClient {
  return createClient(projectUrl(), apiKey('secret'), { auth: serverAuth });
}

/** Acts like the app would. A fresh client per request keeps sessions apart. */
export function publicClient(): SupabaseClient {
  return createClient(projectUrl(), apiKey('publishable'), { auth: serverAuth });
}

export type SessionTokens = {
  access_token: string;
  refresh_token: string;
  expires_at: number | null;
};

export function sessionTokens(session: {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
}): SessionTokens {
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at ?? null,
  };
}

/** Resolve a normalised username to its auth email, or null. Server only. */
export async function resolveLoginEmail(
  admin: SupabaseClient,
  username: string,
): Promise<string | null> {
  const { data, error } = await admin.rpc('resolve_login_email', { p_username: username });
  if (error) throw new Error('resolve_login_email failed');
  return typeof data === 'string' && data.length > 0 ? data : null;
}
