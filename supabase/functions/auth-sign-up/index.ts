// POST { username, password } -> { session } | { error }
//
// Creates the account on the synthetic address <username>@pockethome.invalid with the admin API
// (public sign-up is disabled in the project), then signs it in. A recovery email is added
// afterwards from the app with auth.updateUser({ email }) and confirmed with an emailed code, so
// an unverified or mistyped address is never used for password resets.
//
// Sign-ups are closed unless the function secret POCKETHOME_SIGNUPS_OPEN is "true".

import {
  normaliseUsername,
  passwordProblem,
  syntheticEmail,
  usernameProblem,
} from '../_shared/credentials.ts';
import { clientIp, fail, guard, json, readBody, stringField } from '../_shared/http.ts';
import { hitLimits } from '../_shared/rate-limit.ts';
import { adminClient, publicClient, sessionTokens } from '../_shared/supabase.ts';

const usernameMessages = {
  format: 'Use 3–24 characters: lowercase letters, numbers, dots and underscores.',
  dots: "A username can't start or end with a dot or have two dots in a row.",
  reserved: 'That username is reserved. Pick another one.',
} as const;

Deno.serve(async (req) => {
  const early = guard(req);
  if (early) return early;

  if (Deno.env.get('POCKETHOME_SIGNUPS_OPEN') !== 'true') {
    return fail(
      403,
      'signups_closed',
      'New accounts are switched off for this Pocket Home server.',
    );
  }

  const body = await readBody(req);
  const rawUsername = body ? stringField(body, 'username', 64) : null;
  const password = body ? stringField(body, 'password', 512) : null;
  if (rawUsername === null || password === null) {
    return fail(400, 'invalid_request', 'Send a username and a password.');
  }

  const username = normaliseUsername(rawUsername);
  const problem = usernameProblem(username);
  if (problem) return fail(400, 'invalid_username', usernameMessages[problem]);
  const weak = passwordProblem(password);
  if (weak) return fail(400, 'weak_password', weak);

  try {
    const admin = adminClient();
    const limit = await hitLimits(admin, [
      { key: `sign-up:ip:${clientIp(req)}`, limit: 5, windowSeconds: 60 * 60 },
    ]);
    if (!limit.allowed) {
      return fail(429, 'rate_limited', 'Too many new accounts from here. Try again later.', {
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    const { data: existing, error: lookupError } = await admin
      .from('profiles')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (lookupError) throw new Error('profile lookup failed');
    if (existing) return fail(409, 'username_taken', 'That username is taken. Pick another one.');

    const { error: createError } = await admin.auth.admin.createUser({
      email: syntheticEmail(username),
      password,
      email_confirm: true,
      user_metadata: { username },
    });
    if (createError) {
      // A concurrent sign-up for the same name loses here: the email and username are unique.
      if (createError.status === 422 || /already/i.test(createError.message)) {
        return fail(409, 'username_taken', 'That username is taken. Pick another one.');
      }
      if (createError.code === 'weak_password') {
        return fail(400, 'weak_password', 'Pick a longer or less common password.');
      }
      throw new Error(`createUser failed (${createError.code ?? createError.status ?? 'unknown'})`);
    }

    const { data, error } = await publicClient().auth.signInWithPassword({
      email: syntheticEmail(username),
      password,
    });
    if (error || !data.session) throw new Error('sign-in after sign-up failed');

    console.log('sign-up: ok');
    return json(201, { session: sessionTokens(data.session) });
  } catch (error) {
    console.error('sign-up: unavailable', error instanceof Error ? error.message : 'unknown');
    return fail(503, 'unavailable', 'Sign-up is unavailable right now. Try again shortly.');
  }
});
