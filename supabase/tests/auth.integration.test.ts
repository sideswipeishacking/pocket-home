/// <reference types="node" />
/**
 * End-to-end auth checks against the LOCAL Supabase stack.
 *   npm run db:start && npm run functions:serve   (separate terminal)
 *   npm run test:integration
 * Keys and URLs come from `supabase status`, never from a hosted project.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

// Failed sign-ins are padded to ~1 s on purpose, so some tests take a while.
jest.setTimeout(60_000);

type Status = { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string; MAILPIT_URL: string };

const status = JSON.parse(
  execSync('npx supabase status -o json', { cwd: `${__dirname}/../..`, encoding: 'utf8' }),
) as Status;

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(status.API_URL)) {
  throw new Error(`Refusing to run integration tests against ${status.API_URL}`);
}

const FUNCTIONS = `${status.API_URL}/functions/v1`;
const PASSWORD = 'correct horse battery';
const serverOptions = { auth: { persistSession: false, autoRefreshToken: false } };

function freshClient(): SupabaseClient {
  return createClient(status.API_URL, status.PUBLISHABLE_KEY, serverOptions);
}

const admin = createClient(status.API_URL, status.SECRET_KEY, serverOptions);

function uniqueName(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString('hex')}`;
}

async function callFunction(name: string, body: unknown) {
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: {
      apikey: status.PUBLISHABLE_KEY,
      Authorization: `Bearer ${status.PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as {
    session?: { access_token: string; refresh_token: string };
    error?: { code: string; message: string; retryAfterSeconds?: number };
    ok?: boolean;
  };
  return { status: response.status, json };
}

async function signUp(username: string, password = PASSWORD) {
  return callFunction('auth-sign-up', { username, password });
}

async function signedInClient(username: string, password = PASSWORD): Promise<SupabaseClient> {
  const result = await callFunction('auth-sign-in', { username, password });
  expect(result.status).toBe(200);
  const client = freshClient();
  const { error } = await client.auth.setSession(result.json.session!);
  expect(error).toBeNull();
  return client;
}

/** Wait for the newest email to `address` in the local mail catcher and return its 6-digit code. */
async function codeFromMail(address: string, after: number): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const list = (await (
      await fetch(
        `${status.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
      )
    ).json()) as { messages?: { ID: string; Created: string }[] };
    const message = (list.messages ?? []).find((m) => Date.parse(m.Created) >= after - 1000);
    if (message) {
      const full = (await (
        await fetch(`${status.MAILPIT_URL}/api/v1/message/${message.ID}`)
      ).json()) as { Text: string; HTML: string };
      const code = /\b(\d{6})\b/.exec(full.Text || full.HTML)?.[1];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No code email arrived for ${address}`);
}

async function mailCount(address: string): Promise<number> {
  const list = (await (
    await fetch(`${status.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)
  ).json()) as { messages_count?: number; messages?: unknown[] };
  return list.messages?.length ?? 0;
}

async function clearRateLimits() {
  const { error } = await admin.from('auth_rate_limits').delete().neq('bucket', '');
  expect(error).toBeNull();
}

// Limits are per IP and every request here comes from the same address, so each test starts
// clean; the limits themselves are checked by dedicated tests.
beforeEach(clearRateLimits);

describe('sign-up', () => {
  it('creates a lowercase username, a profile and a session on the synthetic address', async () => {
    const name = uniqueName('New_User');
    const result = await signUp(name);
    expect(result.status).toBe(201);

    const client = freshClient();
    await client.auth.setSession(result.json.session!);
    const { data: user } = await client.auth.getUser();
    expect(user.user?.email).toBe(`${name.toLowerCase()}@pockethome.invalid`);

    const { data: profile } = await client
      .from('profiles')
      .select('username, timezone, locale')
      .single();
    expect(profile).toEqual({
      username: name.toLowerCase(),
      timezone: 'Europe/Vienna',
      locale: 'de-AT',
    });
  });

  it.each([
    ['admin', 'invalid_username'],
    ['.dotted', 'invalid_username'],
    ['two..dots', 'invalid_username'],
    ['ab', 'invalid_username'],
  ])('rejects the username %s', async (name, code) => {
    const result = await signUp(name);
    expect(result.status).toBe(400);
    expect(result.json.error?.code).toBe(code);
  });

  it('rejects short passwords', async () => {
    const result = await signUp(uniqueName('weak'), 'short');
    expect(result.json.error?.code).toBe('weak_password');
  });

  it('refuses a username that is taken, in any letter case', async () => {
    const name = uniqueName('taken');
    expect((await signUp(name)).status).toBe(201);
    const again = await signUp(name.toUpperCase());
    expect(again.status).toBe(409);
    expect(again.json.error?.code).toBe('username_taken');
  });

  it('allows five new accounts per hour from one address', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) statuses.push((await signUp(uniqueName('burst'))).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('keeps the public sign-up endpoint closed', async () => {
    const { error } = await freshClient().auth.signUp({
      email: `${uniqueName('direct')}@pockethome.invalid`,
      password: PASSWORD,
    });
    expect(error).not.toBeNull();
  });
});

describe('sign-in', () => {
  const name = uniqueName('signin');
  beforeAll(async () => {
    await clearRateLimits();
    expect((await signUp(name)).status).toBe(201);
  });

  it('signs in with the username in any letter case', async () => {
    const client = await signedInClient(name.toUpperCase());
    const { data } = await client.auth.getUser();
    expect(data.user?.user_metadata.username).toBe(name);
  });

  it('answers a wrong password and an unknown user identically', async () => {
    const wrong = await callFunction('auth-sign-in', {
      username: name,
      password: 'not the password',
    });
    const unknown = await callFunction('auth-sign-in', {
      username: uniqueName('ghost'),
      password: 'not the password',
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.json).toEqual(unknown.json);
    expect(JSON.stringify(wrong.json)).not.toContain('@');
  });

  it('rate-limits repeated attempts on one username', async () => {
    const target = uniqueName('limited');
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push(
        (await callFunction('auth-sign-in', { username: target, password: 'not the password' }))
          .status,
      );
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe('database access rules', () => {
  it('does not let the app key or a signed-in user call the server-only functions', async () => {
    const anon = await freshClient().rpc('resolve_login_email', { p_username: 'anyone' });
    expect(anon.error).not.toBeNull();
    const user = await signedInClient((await createUser()).name);
    const asUser = await user.rpc('resolve_login_email', { p_username: 'anyone' });
    expect(asUser.error).not.toBeNull();
    const limit = await user.rpc('hit_rate_limit', {
      p_bucket: 'x',
      p_limit: 1,
      p_window_seconds: 60,
    });
    expect(limit.error).not.toBeNull();
  });

  it('shows each user only their own profile and keeps usernames fixed', async () => {
    const a = await createUser();
    const b = await createUser();
    const clientA = await signedInClient(a.name);

    const { data: visible } = await clientA.from('profiles').select('username');
    expect(visible).toEqual([{ username: a.name }]);

    const otherUpdate = await clientA
      .from('profiles')
      .update({ display_name: 'x' })
      .eq('username', b.name)
      .select();
    expect(otherUpdate.data ?? []).toHaveLength(0);

    const rename = await clientA
      .from('profiles')
      .update({ username: 'renamed_user' })
      .eq('username', a.name);
    expect(rename.error).not.toBeNull();

    const ownUpdate = await clientA
      .from('profiles')
      .update({ display_name: 'Sam', timezone: 'Europe/Berlin' })
      .eq('username', a.name)
      .select('display_name, timezone')
      .single();
    expect(ownUpdate.data).toEqual({ display_name: 'Sam', timezone: 'Europe/Berlin' });
  });

  it('hides the rate-limit and reserved-name tables from the app', async () => {
    const client = await signedInClient((await createUser()).name);
    const limits = await client.from('auth_rate_limits').select('*');
    const reserved = await client.from('reserved_usernames').select('*');
    expect(limits.error ?? limits.data?.length).toBeTruthy();
    expect(reserved.error ?? reserved.data?.length).toBeTruthy();
    expect(limits.data ?? []).toHaveLength(0);
    expect(reserved.data ?? []).toHaveLength(0);
  });
});

describe('recovery email and password reset', () => {
  it('confirms a recovery email by code, then resets the password by username', async () => {
    const { name } = await createUser();
    const address = `${name}@example.test`;
    const client = await signedInClient(name);

    const sentAt = Date.now();
    const change = await client.auth.updateUser({ email: address });
    expect(change.error).toBeNull();
    const changeCode = await codeFromMail(address, sentAt);
    const verified = await client.auth.verifyOtp({
      email: address,
      token: changeCode,
      type: 'email_change',
    });
    expect(verified.error).toBeNull();
    const { data: after } = await client.auth.getUser();
    expect(after.user?.email).toBe(address);

    // Username sign-in still works: the server resolves the new address.
    await signedInClient(name);

    const requestedAt = Date.now();
    const request = await callFunction('auth-password-reset', {
      action: 'request',
      username: name,
    });
    expect(request).toEqual({ status: 200, json: { ok: true } });
    const resetCode = await codeFromMail(address, requestedAt);

    const wrongCode = await callFunction('auth-password-reset', {
      action: 'complete',
      username: name,
      code: resetCode === '000000' ? '111111' : '000000',
      password: 'a brand new password',
    });
    expect(wrongCode.json.error?.code).toBe('invalid_code');

    const done = await callFunction('auth-password-reset', {
      action: 'complete',
      username: name,
      code: resetCode,
      password: 'a brand new password',
    });
    expect(done.status).toBe(200);
    expect(done.json.session?.access_token).toBeTruthy();

    expect(
      (await callFunction('auth-sign-in', { username: name, password: PASSWORD })).status,
    ).toBe(401);
    await signedInClient(name, 'a brand new password');
  });

  it('answers a reset request the same way when there is no recovery email, and sends nothing', async () => {
    const { name } = await createUser();
    const before = await mailCount(`${name}@pockethome.invalid`);
    const request = await callFunction('auth-password-reset', {
      action: 'request',
      username: name,
    });
    const unknown = await callFunction('auth-password-reset', {
      action: 'request',
      username: uniqueName('nobody'),
    });
    expect(request).toEqual({ status: 200, json: { ok: true } });
    expect(unknown).toEqual(request);
    expect(await mailCount(`${name}@pockethome.invalid`)).toBe(before);
  });
});

async function createUser(): Promise<{ name: string }> {
  const name = uniqueName('user');
  const result = await signUp(name);
  expect(result.status).toBe(201);
  return { name };
}
