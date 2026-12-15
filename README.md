# Pocket Home

A pixel-art home organiser for one household: inventory, shopping, receipts, chores and money.
Expo (SDK 58) + TypeScript + Supabase, one codebase for iOS and Android phones and tablets.

**Status: milestone 1 of 11.** Scaffold, theme, navigation, Supabase client and username sign-in
are done. Tabs show honest empty states: no feature data exists yet, and nothing in the app is
demo data. The [delivery plan](#milestones) lists what comes next.

## Requirements

- Node 22 and npm (the repo uses `package-lock.json`)
- Docker Desktop, for the local Supabase stack
- Android Studio emulator or a phone with a **development build** (`expo-dev-client` is
  installed; widgets and other native modules need it). Running the app in Expo Go has not been
  tried.

## Run it locally

```powershell
npm install
copy .env.example .env          # then fill in the two values, see below
npm run db:start                # local Supabase in Docker; prints URL and keys
copy supabase\functions\.env.example supabase\functions\.env.local
npm run functions:serve         # serves the auth edge functions (leave running)
npm run web                     # web preview, or: npm start (dev build)
```

`.env` needs:

| Variable                   | Local value                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` (Android emulator: run `adb reverse tcp:54321 tcp:54321`) |
| `EXPO_PUBLIC_SUPABASE_KEY` | the **publishable** key from `npx supabase status` (never the secret/service key)  |

Without these two values the app shows a "Setup required" screen instead of crashing.

`supabase/functions/.env.local` holds `POCKETHOME_SIGNUPS_OPEN=true`. On a hosted project set it
with `npx supabase secrets set POCKETHOME_SIGNUPS_OPEN=true`, and set it back to `false` once your
account exists: Pocket Home is for one household, so new sign-ups are closed by default.

## Checks

```powershell
npm run check              # tsc --noEmit, expo lint, prettier --check, unit tests
npm run test:integration   # auth end to end against the LOCAL stack (db:start + functions:serve)
npx expo-doctor
```

The integration tests refuse to run against anything but `127.0.0.1`/`localhost`.

## Project layout

```
app/                 Expo Router routes (root app/, not src/app/)
  (auth)/            sign-in, sign-up, forgot-password
  (tabs)/            today, home, shop, money
  settings/          account and recovery email (more screens in later milestones)
src/components/      design-system components (AppText, Button, TextField, PixelTabBar, ...)
src/features/auth/   auth API, session store, credential rules
src/lib/             Supabase client, SecureStore session adapter, layout hook, React Query
src/theme/           colour/spacing tokens, type scale, WCAG contrast helpers (unit-tested)
supabase/            config, migrations, edge functions, email templates, integration tests
assets/              brand art, sprite reference sheets, illustrations, Silkscreen font + OFL
docs/                mockups, media manifest, decision records
scripts/             derive_assets.py (re-creates assets/brand/derived and the empty-state crops)
```

## Identity

These must stay identical everywhere (app.json now; the widget target and entitlements in
milestone 10):

| What            | Value                               |
| --------------- | ----------------------------------- |
| iOS bundle id   | `xyz.snapstudios.pockethome`        |
| Android package | `xyz.snapstudios.pockethome`        |
| Widget (iOS) id | `xyz.snapstudios.pockethome.widget` |
| App Group       | `group.xyz.snapstudios.pockethome`  |
| URL scheme      | `pockethome`                        |

Before the first EAS build, run this once in the `pockethome` folder and check that the EAS
dashboard shows the same bundle id and package:

```powershell
npx eas-cli@latest init
```

EAS has **not** been initialised yet (no `extra.eas.projectId` in app.json).

## How sign-in works

Pocket Home signs in with a **username and password**. Supabase Auth needs an email address,
so every account gets a synthetic address `username@pockethome.invalid` (`.invalid` is reserved
and can never receive mail). The username is never typed as an email.

- **Sign-in runs on the server.** The `auth-sign-in` edge function looks up the account's address
  with `resolve_login_email` (callable only by the service role, not by the app's key), signs in
  and returns only the session. The address never reaches the phone. A wrong password and an
  unknown username get the same message, status and padded (~1 s) response time.
- **Rate limits** (hashed keys, fixed windows, in Postgres): sign-in 20/15 min per IP,
  10/15 min and 40/day per username; sign-up 5/hour per IP; reset requests 5/hour per IP and
  3/hour per username; reset attempts 10/15 min per IP and 5/15 min per username. The client IP
  is the last `X-Forwarded-For` hop: on the local stack a client-supplied header was ignored
  (tested). How the hosted gateway fills the header has not been checked; if it adds internal
  hops, the per-IP limit becomes coarser, and the per-username limits still apply.
- **Sign-up** goes through `auth-sign-up` (public sign-up in Supabase Auth is switched off). It
  checks the username rules (3–24 characters, a–z, 0–9, `.` and `_`, no leading, trailing or
  double dots, not reserved). A database check constraint and the client enforce the same rules,
  and the reserved list is shared from one JSON file (a unit test keeps the SQL copy in sync).
- **Recovery email (optional).** It is added after sign-up and only saved once confirmed with a
  6-digit code (Supabase "change email" flow). Without one, **a forgotten password cannot be
  reset**. The app says so at sign-up, on Today and in Settings.
- **Password reset** uses a 6-digit code too (`auth-password-reset`): request by username (always
  the same "if this account has a recovery email…" answer), then code + new password.
- **Sessions** are stored in `expo-secure-store` (chunked, `AFTER_FIRST_UNLOCK`). On web
  (preview only) they go to `localStorage`. Passwords, tokens and the synthetic address are never
  logged; the functions log only `ok` / `rejected` / `unavailable`.

### Hosted project setup (not done yet)

The local stack reads everything from `supabase/config.jsonc`. On a hosted project you must
mirror it in the dashboard: disable public sign-ups, set minimum password length 10, turn off
"secure email change" (double confirm), and paste the two templates from `supabase/templates/`
(they show `{{ .Token }}` codes instead of links). Supabase's default SMTP only delivers to
project team members at about 2 emails/hour, so a real recovery email needs custom SMTP.

## Known limitations (milestone 1)

- **Native builds not run yet.** Everything above was exercised in the web preview (phone
  375×812, tablet 768×1024 and 1180×820) and against the local Supabase stack. iOS and Android
  builds, VoiceOver/TalkBack and the native splash screen have not been run.
- **No data export yet.** The spec asks for in-app export for accounts without a recovery
  email; it arrives with the inventory data (milestone 4 onwards).
- **Hosted email behaviour not verified.** Local GoTrue accepts `@pockethome.invalid`; I have not
  confirmed that a hosted project's email validation does too.
- **Splash screen.** SDK 58 configures the splash through the `expo-splash-screen` plugin, and
  Android 12+ only allows a centred icon, so the native splash shows the house mark
  (`assets/brand/derived/splash-mark.png`) on navy. The full `splash.png` artwork appears on the
  tablet sign-in screen instead, the wordmark banner on phones.
- **Adaptive icon.** The supplied foreground filled the whole canvas and would be cropped by
  launcher masks; `scripts/derive_assets.py` makes a safe-zone version that app.json uses.
- **Empty-state illustrations** are cropped from `assets/illustrations/empty-states.png` and named
  by what they show (idle, empty-list, empty-inventory, nothing-due, no-results), because the
  sheet's order differs from the manifest's list.
- **Sprite atlases are reference sheets.** `assets/sprites/*.png` show the intended style; the
  procedural generator (milestone 3) draws product sprites itself.
- **The widget board is a visual proposal** (`docs/mockups/03-widgets-notifications.png`), not a
  promise of what each platform allows. Widgets need a development build (milestone 10).
- **Web preview** exists for development only: it uses `localStorage` for the session and the
  browser's `confirm()` for sign-out. iOS and Android are the targets.

## Fonts and licences

Headings use **Silkscreen** (© 2001 The Silkscreen Project Authors), under the SIL Open Font
License 1.1, bundled at `assets/fonts/OFL.txt`. Body text uses the platform font for legibility.

## Milestones

1. Scaffold, theme, navigation, Supabase client, auth ← **done**
2. Migrations, RLS, seed data (full data model)
3. Procedural sprite generator
4. Inventory and offline queue
5. Shopping
6. Receipts (your own photos or manual entry only; no retailer scraping or unofficial APIs)
7. Chores, schedule, local notifications
8. Stock alerts and digest
9. Money
10. Widgets
11. Accessibility pass, tests, EAS, README
