# Pocket Home: building and running it yourself

The technical side of Pocket Home. For how to use the app, see the [user guide](../README.md).

A pixel-art home organiser for one household: inventory, shopping, receipts, chores, reminders
and money. Expo SDK 58 + TypeScript + Supabase, one codebase for iOS and Android phones and
tablets, with home-screen widgets on both platforms.

Nothing in the app is demo data. Every count, price and budget comes from what you record, and
"not counted yet" is shown as such rather than as zero.

## What it does

- **Home**: rooms, cabinets and shelves; products with procedurally drawn pixel sprites; counts
  of unopened and open packs; minimums, "important" items and a usage forecast. Add items by
  barcode, label photo or typing. Stocktakes and corrections are recorded as events.
- **Shop**: shopping lists per shop, a trip mode with budget, and receipts from your own photo or
  typed/pasted lines. Receipt lines are matched to products, confirmed once and added to stock
  once. No retailer scraping and no unofficial retailer APIs.
- **Today and Tasks**: chores with recurrence rules, airing times derived from your school
  timetable, waste collection, weekend prep, and a day strip.
- **Alerts and reminders**: low/out/forecast stock alerts, chore and waste reminders, a daily
  digest, quiet hours (default 21:30-06:00), local notifications by default with an optional
  server push fallback.
- **Money**: monthly spending from confirmed receipts, budgets, trips and a six-month chart.
- **Widgets**: Today, Rooms and Stock on Android (plus a wide tablet overview); Today and Rooms
  on iOS.
- **Offline first**: the app opens and works with no network and syncs once it reconnects. See
  [ADR 0003](decisions/0003-offline-first-sync.md).

## Requirements

- Node 22 and npm (the repo uses `package-lock.json`)
- Docker Desktop, for the local Supabase stack
- A **development build** (`expo-dev-client`). Expo Go cannot run this app: it uses native
  modules (widgets, SQLite, secure store, notifications tasks).
- Android: Android Studio with an emulator, or a phone. iOS: a Mac with Xcode, or EAS Build.

## Run it locally

```powershell
npm install
copy .env.example .env                                   # fill in the two values below
npm run db:start                                         # local Supabase in Docker
copy supabase\functions\.env.example supabase\functions\.env.local
npm run functions:serve                                  # edge functions; leave running
npx expo run:android                                     # builds and installs the dev client
```

After the first native build, `npm start` is enough until native config changes (app.json
plugins, widgets, permissions, new native modules), which need `npx expo run:android` again.

On an Android emulator, forward the ports so the app can reach your machine:

```powershell
adb reverse tcp:8081 tcp:8081
adb reverse tcp:54321 tcp:54321
```

`llama.rn` (the optional on-device AI for reading labels) downloads about 465 MB of native files
on every `npm install`. Set `RNLLAMA_SKIP_POSTINSTALL=1` first when you don't need it, for example
for web or unit tests. EAS builds download it.

### Web preview

`npm start`, then press `w`. Open `http://localhost:8081/today` rather than the bare root: the
local database on the web needs the cross-origin headers that `metro.config.js` adds, and the dev
server does not send them for `/`. Only one tab can have the web database open at a time. Camera
features (barcodes, label and receipt photos read on the phone) need a native build.

### Demo account and test pictures

`scripts/demo/seed-demo.mjs` creates a demo account filled with clearly labelled demo products
(brand "Pixelhof"), stock, a week of meals, two demo receipts and a shopping list:

```powershell
node scripts/demo/seed-demo.mjs --target local --username demo_tester --password-file <file>
```

`--target remote` uses `SUPABASE_URL` and `SUPABASE_SECRET_KEY` from the environment; `--reset`
deletes and recreates the account. The password is read from a file so it never appears in the
shell history. `test-kit/` holds the matching pictures (made by `scripts/demo/make_images.py`):
barcodes for the demo products, front and back photos of a product to add, and a demo receipt.
All of them say DEMO on them.

### Reading photos on the phone

Label and receipt photos are read on the phone, never uploaded for reading
(`docs/decisions/0004-on-device-recognition.md`): Apple Vision on iOS and ML Kit on Android,
through the local module `modules/pocket-vision`. When text is missing, an optional small vision
model (`llama.rn`, downloaded in Settings › Photo reading) can fill gaps. Barcodes are looked up
on Open Food Facts, which receives only the barcode number.

## Environment variables

### App (`.env`, and EAS environments for builds)

| Variable                   | Value                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL` | Local: `http://127.0.0.1:54321`. Hosted: `https://<project-ref>.supabase.co`          |
| `EXPO_PUBLIC_SUPABASE_KEY` | The **publishable** key (`sb_publishable_...`). Never the secret or service-role key. |

Only `EXPO_PUBLIC_*` values reach the app bundle. Without them the app shows a "Setup required"
screen instead of crashing.

### Edge function secrets (`supabase/functions/.env.local`, `supabase secrets set` when hosted)

| Secret                    | Used by          | Purpose                                                                      |
| ------------------------- | ---------------- | ---------------------------------------------------------------------------- |
| `POCKETHOME_SIGNUPS_OPEN` | `auth-sign-up`   | `true` to allow creating an account. Set back to `false` once yours exists.  |
| `CRON_SECRET`             | `send-reminders` | Shared secret the cron job sends. Must equal the Vault secret below.         |
| `EXPO_ACCESS_TOKEN`       | `send-reminders` | Optional Expo access token for the Push API (needed if push security is on). |
| `EXPO_PUSH_DRY_RUN`       | `send-reminders` | `1` locally: build the messages but do not call the Push API.                |

### Vault secrets (hosted database only)

`pg_cron` calls `send-reminders` every five minutes only once both exist:

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'pocket_home_project_url');
select vault.create_secret('<same value as CRON_SECRET>', 'pocket_home_cron_secret');
```

## Database and migrations

Migrations live in `supabase/migrations/` and are applied in order:

| Migration                            | What it adds                                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `20261215120000_auth_profiles`       | profiles, username rules, rate limits, `resolve_login_email` (service only)                     |
| `20261215130000_household_schema`    | locations, products, stock items and events, lists, receipts, chores, budgets, sync outbox, RLS |
| `20261215140000_server_reminders`    | `sent_notifications`, `pg_cron` + `pg_net` job for server push                                  |
| `20261215150000_household_time_zone` | the household's time zone for server-side scheduling                                            |
| `20261215160000_stocktake_counts`    | stocktake/correction events that record a count, including zero                                 |

```powershell
npx supabase migration up        # apply new migrations to the running local stack
npm run db:reset                 # rebuild the local database from scratch (deletes local data)
npx supabase db push             # apply migrations to the linked hosted project
```

Every table has row level security scoped to the signed-in user. Stock is only ever changed
through `stock_events`.

## Deployment status (2026-12-17)

- **GitHub**: public repository `sideswipeishacking/pocket-home`.
- **EAS**: project `@snap-studios-llc/pocket-home` linked (`extra.eas.projectId`), EAS Update
  configured. `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (publishable key) are set
  in the `development`, `preview` and `production` environments. The first Android preview build
  (`2f3216aa`) ran out of memory while compiling Skia for all four CPU types. The fix below (fewer
  CPU types per profile, swap on the builder) is checked locally but has not had a cloud build yet.
- **Supabase**: hosted project `pocket-home` (ref `endcbysjvmrmfcylykjg`, region
  eu-central-1) in the SNAP Studios LLC organisation. Steps 1-5 below are done: 6 migrations
  applied (the food log and room art one on 2026-12-17), 4 functions deployed (`send-reminders`
  still runs the version without the work-hours hold), function secrets and both Vault secrets set, the
  `pocket-home-send-reminders` cron job active, and the auth settings pushed from
  `supabase/config.jsonc` with `npx supabase config push`. Still open: custom SMTP (step 6) and
  closing sign-ups once your account exists (step 7). `POCKETHOME_SIGNUPS_OPEN` is `true` now.

## Hosted setup

1. Link and migrate: `npx supabase link --project-ref <ref>`, then `npx supabase db push`.
2. Deploy functions: `npx supabase functions deploy` (all four: `auth-sign-in`,
   `auth-sign-up`, `auth-password-reset`, `send-reminders`).
3. Set function secrets: `npx supabase secrets set POCKETHOME_SIGNUPS_OPEN=true CRON_SECRET=...`.
4. Create the two Vault secrets above (SQL editor).
5. Push the auth settings: `npx supabase config push`. This applies `supabase/config.jsonc`:
   public sign-ups **off**, minimum password length 10, "secure email change" off, and the two
   templates from `supabase/templates/` (they send 6-digit codes, not links).
6. Recovery emails need custom SMTP: Supabase's default sender only reaches project members,
   about 2 emails per hour.
7. Create your account in the app, then `npx supabase secrets set POCKETHOME_SIGNUPS_OPEN=false`.

## Builds (EAS)

Owner `snap-studios-llc`, project slug `pocket-home`. Profiles in `eas.json`:

| Profile                 | What it is                                                                         | Distribution |
| ----------------------- | ---------------------------------------------------------------------------------- | ------------ |
| `development`           | dev client, Android APK                                                            | internal     |
| `development-simulator` | dev client for the iOS simulator                                                   | internal     |
| `preview`               | release build, bundled JS, update channel `preview`, APK                           | internal     |
| `production`            | store build (AAB / App Store), channel `production`, auto-incremented build number | store        |

```powershell
npx eas-cli@latest build --profile preview --platform all
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest update --channel preview --message "..."   # JS-only over-the-air update
```

- Each profile reads the EAS environment of the same name (`development`, `preview`,
  `production`); set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` there with
  `npx eas-cli@latest env:create`.
- **Android CPU types and memory**: the Expo account is on the Free plan. Its Android builder has
  4 vCPUs and 16 GB of RAM, and the `large` resource class is paid-only. Compiling Skia's
  bindings needs up to 3.4 GB for a single file (`RNSkManager.cpp`; 2.4 GB each for
  `RNSkPictureView.cpp` and `ViewProperty.cpp`), several compile at once, and the first preview
  build was killed for running out of memory. So each profile builds only the CPU types it needs,
  set with `ORG_GRADLE_PROJECT_reactNativeArchitectures` in `eas.json`:
  - `preview`: `arm64-v8a`, which every current phone uses. The API 37 x86_64 emulator image
    used here lists `arm64-v8a` through ARM translation.
  - `development`: `arm64-v8a` and `x86_64`, so it also runs natively on the emulator.
  - `production`: `armeabi-v7a` and `arm64-v8a` for Google Play.

  The `eas-build-pre-install` hook (`scripts/eas-build-pre-install.sh`) also adds 10 GB of swap
  on Expo's cloud Android builders, so a memory spike slows the build instead of failing it. It
  does nothing on iOS or local builds, and skips itself without failing the build if it can't add
  swap. The Free plan cancels builds after 45 minutes, which is the other reason to build fewer
  CPU types.

  `llama.rn` compiles its AI engine from source on Android, once per CPU feature level (seven
  copies on arm64). `ORG_GRADLE_PROJECT_rnllamaVariants` in `eas.json` builds only the generic
  copy and the dotprod one (most phones since 2018); other phones load the generic copy.
  `POCKETHOME_GRADLE_MAX_WORKERS` (read by `plugins/with-gradle-workers.js`) lets only two Gradle
  tasks run at once on the builder. Build 1bf4edf2 ran out of memory without both, because the
  builder refused the extra swap that time.

- **iOS signing**: the widget is an app extension (`xyz.snapstudios.pockethome.widget`) sharing the
  App Group `group.xyz.snapstudios.pockethome` with the app. The `expo-widgets` plugin declares it
  in `extra.eas.build.experimental.ios.appExtensions`, so EAS creates both provisioning profiles
  and the App Group on the first iOS build. That build needs an Apple Developer account login.
- **Server push** needs push credentials in EAS: an APNs key (EAS can create it during the iOS
  build) and an FCM V1 service-account key for Android (from a Firebase project). Neither is set
  up yet. Local notifications, the default, need neither.
- Building a release APK **locally on Windows** can fail in CMake with "No such file or
  directory": the C++ build paths pass Windows' 260-character limit. EAS builds are not affected.
  Locally, build from a short folder such as `C:\ph`.
- `ios/` and `android/` are generated (Continuous Native Generation). Change native behaviour in
  `app.json` and config plugins only.

## Checks and tests

```powershell
npm run check              # tsc --noEmit, expo lint, prettier --check, unit + component tests
npm run test:integration   # against the LOCAL stack only (db:start + functions:serve)
npx expo-doctor
```

- **Unit tests** (Jest): sprite generator, forecast, stock state, chore rules across daylight
  saving changes (Europe/Vienna and US dates), quiet hours, notification scheduling, alert engine,
  receipt parsing, money formatting, credentials, secure storage, theme contrast, and the
  offline sync path (record offline, lost response, resend, no duplicates).
- **Component tests** (React Native Testing Library): item detail, receipt review, time input.
- **Integration tests**: auth, household data and `apply_sync_ops`, and `send-reminders`. They
  refuse to run against anything but `127.0.0.1`/`localhost`.
- **End-to-end flows** (Maestro, in `.maestro/`): sign-in, add item, complete a chore, confirm a
  receipt, and an Android offline flow. Run them against a preview, production or local release
  build, not the dev client:

  ```powershell
  maestro test .maestro -e PH_USERNAME=<username> -e PH_PASSWORD=<password>
  ```

  `complete-chore.yaml` needs a chore due today (`-e CHORE="..."`, default "Air the rooms",
  which is generated for school days). Maestro needs Java 17 or newer (`JAVA_HOME`; Android
  Studio's bundled `jbr` works) and finds devices only through the adb server on its default
  port, 5037. The offline flow switches airplane mode on and off; if a run stops halfway, switch it
  off again on the device.

## Project layout

```
app/                  Expo Router routes (root app/, never src/app/)
  (auth)/             sign-in, sign-up, forgot-password
  (tabs)/             today, home, shop, money
  item/ list/ receipt/ room/   detail screens
  settings/           account, reminders & alerts, schedule, places, appearance, data & sync
src/components/       design-system components
src/db/               SQLite schema (Drizzle), local mutations, outbox and sync
src/features/         alerts, auth, chores, household, inventory, money, notifications,
                      receipts, shopping
src/sprites/          procedural product sprites
src/widgets/          widget snapshot, Android widgets, iOS widgets
src/theme/            tokens, type scale, contrast helpers
supabase/             config, migrations, edge functions, email templates, integration tests
.maestro/             end-to-end flows
docs/                 decision records, mockups, media manifest, this file
docs/guide/           images for the user guide (README.md)
```

## Identity

| What            | Value                               |
| --------------- | ----------------------------------- |
| iOS bundle id   | `xyz.snapstudios.pockethome`        |
| Android package | `xyz.snapstudios.pockethome`        |
| Widget (iOS) id | `xyz.snapstudios.pockethome.widget` |
| App Group       | `group.xyz.snapstudios.pockethome`  |
| URL scheme      | `pockethome`                        |

## How sign-in works

Pocket Home signs in with a **username and password**. Supabase Auth needs an email address, so
every account gets a synthetic address `username@pockethome.invalid` (`.invalid` is reserved and
can never receive mail). See [ADR 0001](decisions/0001-username-auth.md).

- **Sign-in runs on the server.** `auth-sign-in` looks up the account's address with
  `resolve_login_email` (service role only), signs in and returns only the session. The address
  never reaches the phone. A wrong password and an unknown username get the same message,
  status and padded (~1 s) response time.
- **Rate limits** (hashed keys, fixed windows, in Postgres): sign-in 20/15 min per IP, 10/15 min
  and 40/day per username; sign-up 5/hour per IP; reset requests 5/hour per IP and 3/hour per
  username; reset attempts 10/15 min per IP and 5/15 min per username.
- **Sign-up** goes through `auth-sign-up` (public sign-up in Supabase Auth is off) and checks the
  username rules (3-24 characters, a-z, 0-9, `.` and `_`).
- **Recovery email (optional)**, confirmed with a 6-digit code. Without one, a forgotten password
  cannot be reset; the app says so at sign-up, on Today and in Settings, and Settings > Data &
  sync can export everything on the device as JSON.
- **Sessions** are stored in `expo-secure-store`. Passwords, tokens and the synthetic address are
  never logged.

## Notifications

- **Local delivery** (default): the device schedules chore, waste and digest reminders itself and
  reschedules them after every change. Stock alerts are shown when they are raised, and held
  until quiet hours end.
- **Exact times on Android**: Android 14+ denies "Alarms & reminders" by default, so reminders
  can arrive up to about an hour late. The app asks for it after notification permission and
  shows a notice in Settings > Reminders & alerts until it is allowed.
- **Server push** (opt-in): the device stops scheduling and `send-reminders` sends the same
  reminders through the Expo Push API, each once (`sent_notifications`). Needs the Vault secrets,
  `CRON_SECRET` and push credentials described above.

## Widgets

Widgets show a read-only snapshot written by the app (next task, airing window, stock alerts,
rooms). Android widgets also refresh every 30 minutes; tapping opens the matching screen.

| Platform | Widget            | Sizes                                              |
| -------- | ----------------- | -------------------------------------------------- |
| Android  | Today             | resizable, at least 250 x 110 dp                   |
| Android  | Rooms             | resizable, at least 250 x 180 dp                   |
| Android  | Stock             | resizable, at least 110 x 110 dp                   |
| Android  | Overview (tablet) | resizable, at least 400 x 180 dp                   |
| iOS      | Today             | small, medium, large, extra large, and Lock Screen |
| iOS      | Rooms             | medium, large, extra large                         |

## Verified so far

Run on 2026-12-16 and 2026-12-17 on a Pixel 9 Pro emulator (API 37 system image) with a
development build and a local release build against the local Supabase stack:

- **Maestro**: all five flows pass on the release build (sign-in, add item, complete a chore,
  confirm a receipt, offline stock), 5/5 in about 4 minutes. After the offline flow the server
  holds exactly one event per action, with no duplicates.
- **Hosted Supabase**: migrations, functions, secrets, cron job and auth settings applied; a wrong
  sign-in returns `invalid_credentials`, `send-reminders` refuses calls without the cron secret,
  and the REST API refuses anonymous reads.

- Sign-up, sign-in (keyboard Next/Go), sign-out (clears reminders, widget shows "Sign in").
- Adding items, room and item screens, stock actions, the search "reveal" animation and its
  reduced-motion variant.
- Shopping trip with budget, receipt from typed lines, matching, confirm once, stock added once.
- Offline: airplane mode, record Opened and Used, reconnect, exactly one server event each.
- Chores: create, edit times, tick off; Today with timetable-derived airing and weekend prep.
- Notification permission flow, exact-alarm permission, reminders scheduled as exact alarms,
  stock alert held until quiet hours end.
- Android widgets Today and Rooms render, update after sign-in/out, and open the right screen.
- A local **release** build (bundled JS, Hermes, no dev tools) installs and runs signed in; the
  Stock widget is added without a configuration screen and renders from the headless task.
- Tablet layouts at 853x1428 dp (portrait) and 1904x853 dp (landscape): navigation rail and
  multi-column layouts.
- Accessibility audit of every screen through the Android accessibility tree: all controls
  labelled, all touch targets at least 48 dp, switches announced as one element.
- `npm run check` (typecheck, lint, Prettier, 134 unit and component tests) and 32 integration
  tests pass.

Bugs found by these runs and fixed: a receipt made only from hand-typed lines had no total and
could not be confirmed; long room names were cut off on phone-width room cards; mode buttons
such as "Scan barcode" and "Label photo" were cut off on narrow screens.

## Known limitations

- **iOS has not been built or run.** Development happened on Windows. The iOS code (including the
  `expo-widgets` Today and Rooms widgets) typechecks and compiles for the bundler, but iOS
  layout, VoiceOver, notifications and widgets are unverified until the first EAS iOS build.
- **TalkBack was audited through the accessibility tree, not by listening.** Labels, roles,
  states and target sizes were checked on every screen; a spoken walk-through on a device is
  still worth doing.
- **No OCR.** Receipt photos are kept with the receipt; the lines are typed, pasted or added one
  by one and then matched. Barcode scanning reads the code with the camera; there is no online
  product database.
- **Notification action buttons** (Done, Snooze from the notification) are implemented through a
  background task but were not exercised on the emulator. On iOS, iOS decides whether the app is
  woken for them when it was closed.
- **The tablet Overview widget** is only offered on wide screens and was not placed on the
  emulator.
- **Debug builds only**: adding a widget while a debug build runs can crash the React Native
  inspector connection, and Android may show a "nearby devices" prompt for the dev client.
  Neither occurs in preview or production builds.
- **Sync conflicts** resolve as last write wins per row (stock events add up); there is no merge
  screen.
- **Hosted rate limits per IP are unverified**: how the hosted gateway fills `X-Forwarded-For`.
  One hosted sign-up was run as a check (the account was deleted again), so the hosted project
  does accept `@pockethome.invalid` addresses.
- **Sprite atlases are reference sheets.** `assets/sprites/*.png` show the intended style; the
  procedural generator draws the product sprites the app uses.
- **The widget board is a visual proposal** ([`docs/mockups/03-widgets-notifications.png`](mockups/03-widgets-notifications.png)), not a
  promise of what each platform allows; the widgets above are what is built.
- **Web** runs for development only (session in `localStorage`); iOS and Android are the targets.

## Fonts and licences

Headings use **Silkscreen** (© 2001 The Silkscreen Project Authors), under the SIL Open Font
License 1.1, bundled at `assets/fonts/OFL.txt`. Body text uses the platform font.
