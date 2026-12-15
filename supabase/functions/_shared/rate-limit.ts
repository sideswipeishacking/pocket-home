import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.1';

export type LimitRule = {
  /** Plain key such as "sign-in:ip:203.0.113.7"; hashed before it is stored. */
  key: string;
  limit: number;
  windowSeconds: number;
};

export type LimitResult = { allowed: boolean; retryAfterSeconds: number };

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Count one hit against every rule. Fails closed: if the database can't be reached the caller
 * should refuse the attempt rather than skip the limit.
 */
export async function hitLimits(admin: SupabaseClient, rules: LimitRule[]): Promise<LimitResult> {
  let allowed = true;
  let retryAfterSeconds = 0;
  for (const rule of rules) {
    const { data, error } = await admin.rpc('hit_rate_limit', {
      p_bucket: await sha256(rule.key),
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
    });
    if (error) throw new Error('hit_rate_limit failed');
    const row = (Array.isArray(data) ? data[0] : data) as
      { allowed: boolean; retry_after_seconds: number } | undefined;
    if (!row || !row.allowed) {
      allowed = false;
      retryAfterSeconds = Math.max(retryAfterSeconds, row?.retry_after_seconds ?? 60);
    }
  }
  return { allowed, retryAfterSeconds };
}
