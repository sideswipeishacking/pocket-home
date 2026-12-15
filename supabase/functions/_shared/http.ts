// HTTP helpers shared by the auth edge functions.
// Never log request bodies: they hold usernames and passwords.

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export type ErrorCode =
  | 'invalid_request'
  | 'invalid_credentials'
  | 'invalid_username'
  | 'username_taken'
  | 'weak_password'
  | 'invalid_code'
  | 'signups_closed'
  | 'rate_limited'
  | 'unavailable';

export function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

export function fail(
  status: number,
  code: ErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
) {
  const headers: Record<string, string> = {};
  if (typeof extra.retryAfterSeconds === 'number')
    headers['Retry-After'] = String(extra.retryAfterSeconds);
  return json(status, { error: { code, message, ...extra } }, headers);
}

/** Preflight + method guard. Returns a response to send, or null to continue. */
export function guard(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail(405, 'invalid_request', 'Use POST.');
  return null;
}

export async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > 4096) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function stringField(
  body: Record<string, unknown>,
  key: string,
  maxLength = 256,
): string | null {
  const value = body[key];
  return typeof value === 'string' && value.length <= maxLength ? value : null;
}

/**
 * The address the gateway saw, used only as a hashed rate-limit bucket.
 *
 * Takes the LAST X-Forwarded-For hop: proxies append the peer they saw, so the last entry is
 * written by our own gateway, while earlier entries can be anything the client sent. (Verified
 * locally: a client-supplied "X-Forwarded-For: 9.9.9.9" became the first hop.) Behind several
 * proxies this can be a proxy's address, which makes the IP limit coarser but never spoofable;
 * the per-username limits are the main protection against password guessing.
 */
export function clientIp(req: Request): string {
  const hops = (req.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
  return hops.at(-1) || req.headers.get('x-real-ip') || 'unknown';
}

/**
 * Wait until at least `minMs` have passed since `startedAt`, plus a little jitter, so failed
 * attempts take about the same time whether or not the username exists.
 */
export async function padTo(startedAt: number, minMs: number): Promise<void> {
  const jitter = crypto.getRandomValues(new Uint8Array(1))[0] ?? 0;
  const remaining = minMs + (jitter % 120) - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}
