// POST { action: "request", username }                     -> { ok: true }   (always)
// POST { action: "complete", username, code, password }    -> { session } | { error }
//
// Password reset by username. The reset code goes to the account's verified recovery email, which
// is resolved on the server and never returned. Accounts without one (still on the synthetic
// @pockethome.invalid address) can't be reset; "request" answers the same way either way so it
// doesn't reveal which usernames exist or have a recovery email.

import {
  isSyntheticEmail,
  normaliseUsername,
  passwordProblem,
  usernameProblem,
} from '../_shared/credentials.ts';
import { clientIp, fail, guard, json, padTo, readBody, stringField } from '../_shared/http.ts';
import { hitLimits } from '../_shared/rate-limit.ts';
import {
  adminClient,
  publicClient,
  resolveLoginEmail,
  sessionTokens,
} from '../_shared/supabase.ts';

const RESPONSE_MIN_MS = 900;
const BAD_CODE = 'That code is wrong or has expired. Request a new one.';

Deno.serve(async (req) => {
  const early = guard(req);
  if (early) return early;
  const startedAt = Date.now();

  const body = await readBody(req);
  const action = body ? stringField(body, 'action', 16) : null;
  const rawUsername = body ? stringField(body, 'username', 64) : null;
  if (!body || rawUsername === null || (action !== 'request' && action !== 'complete')) {
    return fail(400, 'invalid_request', 'Send an action and a username.');
  }
  const username = normaliseUsername(rawUsername);
  const ip = clientIp(req);

  try {
    const admin = adminClient();

    if (action === 'request') {
      const limit = await hitLimits(admin, [
        { key: `reset-request:ip:${ip}`, limit: 5, windowSeconds: 60 * 60 },
        { key: `reset-request:user:${username}`, limit: 3, windowSeconds: 60 * 60 },
      ]);
      if (limit.allowed && !usernameProblem(username)) {
        const email = await resolveLoginEmail(admin, username);
        if (email && !isSyntheticEmail(email)) {
          const { error } = await publicClient().auth.resetPasswordForEmail(email);
          console.log(error ? 'reset-request: send failed' : 'reset-request: sent');
        }
      }
      await padTo(startedAt, RESPONSE_MIN_MS);
      return json(200, { ok: true });
    }

    const code = stringField(body, 'code', 16)?.trim() ?? '';
    const password = stringField(body, 'password', 512);
    if (password === null) return fail(400, 'invalid_request', 'Send the new password.');
    const weak = passwordProblem(password);
    if (weak) return fail(400, 'weak_password', weak);

    const limit = await hitLimits(admin, [
      { key: `reset-complete:ip:${ip}`, limit: 10, windowSeconds: 15 * 60 },
      { key: `reset-complete:user:${username}`, limit: 5, windowSeconds: 15 * 60 },
    ]);
    if (!limit.allowed) {
      await padTo(startedAt, RESPONSE_MIN_MS);
      return fail(429, 'rate_limited', 'Too many attempts. Wait a few minutes and try again.', {
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    const email =
      /^\d{6,10}$/.test(code) && !usernameProblem(username)
        ? await resolveLoginEmail(admin, username)
        : null;
    if (email && !isSyntheticEmail(email)) {
      const client = publicClient();
      const verified = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
      if (!verified.error && verified.data.session) {
        const updated = await client.auth.updateUser({ password });
        if (updated.error) {
          if (updated.error.code === 'weak_password' || updated.error.code === 'same_password') {
            return fail(400, 'weak_password', 'Pick a different, longer password.');
          }
          throw new Error('password update failed');
        }
        const { data: fresh } = await client.auth.getSession();
        console.log('reset-complete: ok');
        return json(200, { session: sessionTokens(fresh.session ?? verified.data.session) });
      }
    }

    console.log('reset-complete: rejected');
    await padTo(startedAt, RESPONSE_MIN_MS);
    return fail(400, 'invalid_code', BAD_CODE);
  } catch (error) {
    console.error('reset: unavailable', error instanceof Error ? error.message : 'unknown');
    return fail(503, 'unavailable', 'Password reset is unavailable right now. Try again shortly.');
  }
});
