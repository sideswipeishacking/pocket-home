// POST { username, password } -> { session } | { error }
//
// Username sign-in without exposing the account's email: the address is resolved and used on the
// server only. Unknown usernames and wrong passwords get the same message, status and (padded)
// response time. Attempts are rate-limited per IP and per username.

import { normaliseUsername, usernameProblem } from '../_shared/credentials.ts';
import { clientIp, fail, guard, json, padTo, readBody, stringField } from '../_shared/http.ts';
import { hitLimits } from '../_shared/rate-limit.ts';
import {
  adminClient,
  publicClient,
  resolveLoginEmail,
  sessionTokens,
} from '../_shared/supabase.ts';

const FAILURE_MIN_MS = 900;
const WRONG = 'Username or password is wrong.';

Deno.serve(async (req) => {
  const early = guard(req);
  if (early) return early;
  const startedAt = Date.now();

  const body = await readBody(req);
  const rawUsername = body ? stringField(body, 'username', 64) : null;
  const password = body ? stringField(body, 'password', 512) : null;
  if (rawUsername === null || password === null) {
    return fail(400, 'invalid_request', 'Send a username and a password.');
  }
  const username = normaliseUsername(rawUsername);

  try {
    const admin = adminClient();
    const limit = await hitLimits(admin, [
      { key: `sign-in:ip:${clientIp(req)}`, limit: 20, windowSeconds: 15 * 60 },
      { key: `sign-in:user:${username}`, limit: 10, windowSeconds: 15 * 60 },
      { key: `sign-in:user-day:${username}`, limit: 40, windowSeconds: 24 * 60 * 60 },
    ]);
    if (!limit.allowed) {
      await padTo(startedAt, FAILURE_MIN_MS);
      return fail(
        429,
        'rate_limited',
        'Too many sign-in attempts. Wait a few minutes and try again.',
        {
          retryAfterSeconds: limit.retryAfterSeconds,
        },
      );
    }

    const email = usernameProblem(username) ? null : await resolveLoginEmail(admin, username);
    if (email && password.length > 0) {
      const { data, error } = await publicClient().auth.signInWithPassword({ email, password });
      if (!error && data.session) {
        console.log('sign-in: ok');
        return json(200, { session: sessionTokens(data.session) });
      }
    }

    console.log('sign-in: rejected');
    await padTo(startedAt, FAILURE_MIN_MS);
    return fail(401, 'invalid_credentials', WRONG);
  } catch (_error) {
    console.error('sign-in: unavailable');
    return fail(503, 'unavailable', 'Sign-in is unavailable right now. Try again shortly.');
  }
});
