# 0001: Username sign-in through edge functions

Date: 2026-12-15. Status: accepted (the owner chose "server-side sign-in").

## Context

The spec asks for username + password with an optional recovery email, a synthetic
`username@pockethome.invalid` address when there is none, a rate-limited `resolve_login_email`
RPC, the same error for unknown users and wrong passwords, and no logging of the synthetic
address.

If the app called `resolve_login_email` itself, the RPC would have to be executable by the anon
key, and anyone could turn usernames into email addresses (including real recovery addresses).

## Decision

- `resolve_login_email` and `hit_rate_limit` are executable by `service_role` only.
- Sign-in, sign-up and password reset run in edge functions (`auth-sign-in`, `auth-sign-up`,
  `auth-password-reset`) that resolve the address, call Supabase Auth and return only session
  tokens.
- Every account is created on the synthetic address (admin `createUser`, confirmed). A recovery
  email is attached afterwards through the change-email flow with a 6-digit code, so an
  unconfirmed address is never stored as the login email.
- Public sign-up in Supabase Auth is disabled. `auth-sign-up` is gated by the
  `POCKETHOME_SIGNUPS_OPEN` function secret, since the app is for one household.
- Codes rather than magic links: no deep-link round trip, works the same on every platform.

## Consequences

- Hosted projects must mirror `config.jsonc` in the dashboard (sign-ups off, secure email change
  off, code templates) and need custom SMTP for real recovery mail.
- Edge functions add a cold-start delay on sign-in; failures are padded to ~1 s on purpose.
- Rate limits are per IP (last `X-Forwarded-For` hop) and per username.
