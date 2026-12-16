/// <reference types="node" />
/**
 * Shared helpers for the integration tests. They only ever talk to the LOCAL stack:
 * URLs and keys come from `supabase status`, and anything that isn't localhost is refused.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

type Status = {
  API_URL: string;
  PUBLISHABLE_KEY: string;
  SECRET_KEY: string;
  MAILPIT_URL: string;
};

export const status = JSON.parse(
  execSync('npx supabase status -o json', { cwd: `${__dirname}/../..`, encoding: 'utf8' }),
) as Status;

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(status.API_URL)) {
  throw new Error(`Refusing to run integration tests against ${status.API_URL}`);
}

export const FUNCTIONS = `${status.API_URL}/functions/v1`;
export const PASSWORD = 'correct horse battery';
const serverOptions = { auth: { persistSession: false, autoRefreshToken: false } };

export function freshClient(): SupabaseClient {
  return createClient(status.API_URL, status.PUBLISHABLE_KEY, serverOptions);
}

export const admin = createClient(status.API_URL, status.SECRET_KEY, serverOptions);

export function uniqueName(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString('hex')}`;
}

export type FunctionResult = {
  status: number;
  json: {
    session?: { access_token: string; refresh_token: string };
    error?: { code: string; message: string; retryAfterSeconds?: number };
    ok?: boolean;
  };
};

export async function callFunction(
  name: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<FunctionResult> {
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: {
      apikey: status.PUBLISHABLE_KEY,
      Authorization: `Bearer ${status.PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as FunctionResult['json'] };
}

export async function signUp(username: string, password = PASSWORD) {
  return callFunction('auth-sign-up', { username, password });
}

export async function signedInClient(
  username: string,
  password = PASSWORD,
): Promise<SupabaseClient> {
  const result = await callFunction('auth-sign-in', { username, password });
  expect(result.status).toBe(200);
  const client = freshClient();
  const { error } = await client.auth.setSession(result.json.session!);
  expect(error).toBeNull();
  return client;
}

export async function clearRateLimits() {
  const { error } = await admin.from('auth_rate_limits').delete().neq('bucket', '');
  expect(error).toBeNull();
}

export async function createUser(prefix = 'user'): Promise<{ name: string }> {
  const name = uniqueName(prefix);
  const result = await signUp(name);
  if (result.status === 429) {
    await clearRateLimits();
    expect((await signUp(name)).status).toBe(201);
  } else {
    expect(result.status).toBe(201);
  }
  return { name };
}

export async function userId(client: SupabaseClient): Promise<string> {
  const { data } = await client.auth.getUser();
  return data.user!.id;
}
