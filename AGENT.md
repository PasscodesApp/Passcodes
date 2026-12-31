# AGENT.md

Guide for AI coding agents working in the **Passcodes** repository. Read this
before changing anything. It tells you what the project is, where things live,
which rules are non-negotiable and how to make a change safely.

- Business rules (what the app must do, with source files): [`BUSINESS_RULES.md`](./BUSINESS_RULES.md)
- Roadmap, inconsistencies and priorities: [`NEXT.md`](./NEXT.md). Check it before starting work and remove items you finish.
- Privacy policy (draft, intentionally general): [`PRIVACY.md`](./PRIVACY.md). It is written for users, so it avoids implementation detail. Update it in the same PR whenever you:
  - add **any** network request, SDK, analytics, crash reporting, update checker, sync or cloud feature (today's only network call is the website-icon download in `src/features/favicons/`);
  - add or change an icon provider (`src/features/favicons/providers.ts`);
  - add encryption, enable Android backup (`allowBackup` in `app.config.ts`) or change where data is stored;
  - add a permission, a new kind of stored data (for example new Autofill detail fields) or a new export/import format;
  - change what is protected by the master-password vault lock or screenshot protection, or change deletion behavior (for example auto-purge of Recently deleted).
- Human docs: [`README.md`](./README.md), [`building.md`](./building.md), [`SECURITY.md`](./SECURITY.md) and the external
  [Passcodes-Docs](https://passcodesapp.github.io/Passcodes-Docs) site.

Everything below was derived from the code in this repository. If code and this
file disagree, **the code wins**: fix this file in the same PR.

---

## 1. Project snapshot

| | |
|---|---|
| What it is | Open-source, local-first password manager. No cloud, no accounts. |
| Status | BETA. Field-level encryption (username/password/notes) is **mandatory**, set up during onboarding and not possible to turn off again from within the app; see 7.11. Domain, URL, application IDs and categories are never encrypted. The Android Autofill native path, and the main app's own biometric unlock, are both gated behind one "Unlock with biometrics" opt-in (see 7.11, 7.12); without that opt-in, Autofill declines rows it can't safely decrypt/encrypt rather than ever treating ciphertext as plain text, and the main app always falls back to the master password. |
| Version | `src/config.ts` -> `VERSION` / `BUILD_VERSION` (`v4.0.1 - STABLE RC.3`), `BUILD_ANDROID_VERSIONCODE` (`11`) |
| Platforms | Android is primary (the Kotlin autofill and database modules are Android-only). iOS is configured in `app.config.ts`. Web is only scaffolded (see 12). |
| Package id | `com.jeeldobariya.passcodes` (+ `.dev` / `.preview` suffix for non-production variants) |
| Database | SQLite file `master.db` (`Config.DATABASE_NAME`), accessed through Drizzle ORM + `expo-sqlite` |
| License | MIT |

## 2. Non-negotiable rules for agents

1. **Never log, print, toast or put into an error message any password, username, note, URL, imported value or personal detail.** Existing code uses fixed text and counts only (see `FAILURE_REASON_TEXT`, import/export outcomes). Keep it that way.
2. **Never weaken a security default.** Screenshot prevention defaults to ON; reading a missing or corrupt flag must fall back to the default.
3. **Do not add network calls that carry user data.** The only network traffic is website-icon downloads, and only the host name goes to the chosen provider (Settings > Website icons, can be "Off").
4. **Never silently destroy user data.** Deletes are soft (`deleted_at`); permanent deletion only works on rows already in "Recently deleted". Imports never overwrite; conflicts are decided by the user. Preserve this pattern.
5. **Do not modify the user's existing database file in recovery paths.** `DatabaseRecoveryScreen` / `db/exportDatabase.ts` only read and copy; connections are deliberately never closed (closing the last WAL connection would merge/delete `-wal`).
6. **Do not rename persisted keys or columns without a migration.** `Config.OLD_MISTAKEN_DATABASE_NAME` (`test2.db`) must never be edited. (The now-removed in-app lock's own setting key, `feat_auth_isBiometicsEnabled`, is simply orphaned in existing installs -- harmless, nothing reads or writes it anymore.)
7. **Schema changes must be done in three places**: `src/db/schema.ts`, a generated Drizzle migration, and the Kotlin mirror `modules/passcodes-native-database-service/.../schema/PasswordsSchema.kt` (plus reader/writer if columns are used by autofill).
8. **Do not add a test suite, test runner or test files unless the maintainer asks.** The project builds and fixes from real usage; no test script exists in `package.json` and the native module README states "no automated tests, by project convention".
9. **Vulnerabilities are reported privately** (see `SECURITY.md`). Never put exploit details in a public issue, PR title or PR description.
10. Keep changes small and focused. Ask before large refactors, new dependencies or new native code.

## 3. Tech stack

| Area | Choice |
|---|---|
| Framework | Expo SDK `~58`, React Native `0.88.1`, React `19.3.0`, **React Compiler enabled** (`experiments.reactCompiler`) |
| Language | TypeScript `~6.0.3`, very strict (see 8), Kotlin for native Android |
| Routing | `expo-router` `~58`, file-based, **typed routes** on (`experiments.typedRoutes`) |
| UI | Root Native (`@rootnative/components` + `@rootnative/core` `0.1.4`, MD3, palette and icon resolver in `libs/theme.tsx`) with Material Design Icons (`@react-native-vector-icons/material-design-icons/static`). Screens not moved yet still use `react-native-paper` `6.0.0-alpha.5` and FontAwesome 6 (`redesign/PLAN.md`, phase 3). `@shopify/flash-list` 2.x for long lists, `react-native-reanimated` 4.x |
| Data | `drizzle-orm` `^0.45` + `expo-sqlite` (live queries via `useLiveQuery`), `drizzle-kit` for migrations |
| Key-value settings | `expo-sqlite/kv-store` (sync reads, async writes) |
| Security | `expo-screen-capture`, `react-native-libsodium` (encryption, secure random); biometric Autofill/vault unlock is native Kotlin `androidx.biometric.BiometricPrompt` + Android Keystore, no Expo package involved |
| Files | `@react-native-documents/picker` (open / save-as), `expo-file-system`, `papaparse` (CSV) |
| Shared logic | `@passcodes/passalgo` (git dependency, tag `v1.0.0`): password generator, strength score, `formatTimestamp` |
| Native | Two local Expo modules in `modules/` (Kotlin), one Expo config plugin in `plugins/` |
| CI | GitHub CodeQL only (`.github/workflows/codeql.yml`: JS/TS always; Kotlin when `modules/**` or `plugins/**` change). No lint/test workflow. |

## 4. Commands

Package manager is **npm** (`package-lock.json`, `.npmrc` present).

```bash
npm install              # install deps
npm start                # expo start (Expo Go works only for non-native features)
npm run android          # expo run:android (dev build on device/emulator)
npm run lint             # expo lint  (eslint-config-expo flat config)
npx tsc --noEmit         # type-check (no script defined; run it directly)
npx expo-doctor          # recommended after dependency changes

npm run db:generate -- <migration_name>   # drizzle-kit generate --name <migration_name>

npm run build:develop    # local EAS dev build (APP_VARIANT=development)
npm run build:preview    # local EAS preview build
npm run deploy           # local EAS production (universal APK)
npm run deploy:arm64 | deploy:armv7 | deploy:x86 | deploy:x86_64   # per-ABI production builds
npm run build            # scripts/build-all-cloud.sh: submit all 5 production builds to EAS cloud
```

There is **no `npm test`**. Before opening a PR run at least `npm run lint` and `npx tsc --noEmit`.

Native code (anything in `modules/` or `plugins/`) does not run in Expo Go; it needs a development build.

## 5. Repository map

```
app.config.ts              Expo config. Build variants (development/preview/production), ids, plugins
eas.json                   EAS build profiles (development, preview, production, deploy, deploy-<abi>)
drizzle.config.ts          drizzle-kit: schema -> src/db/drizzle, dialect sqlite, driver expo
babel.config.js            inline-import plugin for .sql (needed by Drizzle migrations)
metro.config.js            adds "sql" to sourceExts
tsconfig.json              strict TS + path aliases  @/* -> src/*   @plugins/* -> plugins/*
eslint.config.js           eslint-config-expo/flat
building.md                how to build a production APK with EAS
scripts/                   build-all-cloud.sh
plugins/withProtectUserData/   config plugin: android:allowBackup=false + hasFragileUserData=true
modules/
  passcodes-native-database-service/   Kotlin: ALL native SQLite access (shared core)
  passcodes-autofill-service/          Kotlin: Android Autofill provider (logins + personal details)
src/
  config.ts                app name, version, build numbers, DB name, social links
  app/                     expo-router routes (see 6.3)
  components/              reusable UI (Screen, SecureTextField, PasswordListItem, PasswordListAppBar, lists, FABs, dialogs, ...)
  contexts/                RepositoryContext (repos), ToastContext (toasts)
  db/                      schema.ts, provider.tsx (open+migrate), drizzle/ (SQL + snapshots + migrations.js),
                           exportDatabase.ts (raw .db export for recovery)
  repositories/            PasswordRepository, CategoryRepository, passwordChanges (pure)
  features/                self-contained feature folders (see 7)
  libs/                    small shared helpers/stores (see 7.9)
.github/                   CodeQL workflow, issue templates, PR template, release-notes categories
```

## 6. Architecture

### 6.1 Start-up sequence

`src/app/_layout.tsx`:

```
Root Native ThemeProvider (light/dark from system, palette + icon resolver from libs/theme.tsx)
 -> PortalHost (Root Native overlays: dialogs, sheets, menus, tooltips)
 -> navigation ThemeProvider (same palette)
 -> PaperProvider (same palette; until the last screen leaves Paper)
   -> RepositoryProvider(dbName = "master.db")
        -> DrizzleDatabaseProvider (src/db/provider.tsx)
             opens DB (openDatabaseSync, WAL change listener on)
             -> runs Drizzle migrations (useMigrations)
             -> on any failure: <DatabaseRecoveryScreen/> instead of the app
             -> on success: provides db via context
        -> AppContent
             mandatory onboarding step pending? -> that step's screen (features/onboarding)
             vault locked? (encryption is mandatory; see 7.11)
                 -> <VaultUnlockScreen/> (features/vault) -- the app's only lock screen
             else -> ToastProvider -> <Slot/> (routes)
```

Children never render before the DB is migrated. "Try again" restarts the whole
start-up (keyed remount) and reuses the already-open connection.

### 6.2 Layering

```
Screens / components  (src/app, src/components, src/features/*/screens)
        |  call hooks: usePasswordRepository(), useCategoryRepository(), useToast()
        v
Repositories          (src/repositories)  only place that builds Drizzle queries for passwords/categories
        |
        v
Drizzle + expo-sqlite (src/db)            schema.ts is the single schema definition on the JS side
        ^
        |  same file, separate connection
Kotlin PasscodesDatabase (modules/passcodes-native-database-service)   used by the autofill service
```

- Screens read lists with `useLiveQuery(repo.observeX(), deps)` (Drizzle live queries). Writes go through repository methods.
- Repository methods that need atomicity use `db.transaction` and batch IDs in chunks (`BATCH_SIZE = 500`, import chunks of 200) because SQLite limits bound variables.
- The SQLite driver is synchronous; long loops yield with `setTimeout(0)` (see `importMany`).

### 6.3 Routes (`src/app`)

```
_layout.tsx                         root (providers, lock)
(tabs)/_layout.tsx                  bottom tabs declared: "Passcodes" (house-user), "Settings" (gear)
(tabs)/password-generator.tsx       NOT declared in Tabs.Screen; expo-router may still expose it as an extra tab (verify on device)
(tabs)/(password-manager)/          Stack
    index.tsx                       home: grouped list OR folder grid, search, multi-select, FAB
    save-password.tsx               "New Password" form sheet (params: categoryId, lockCategory)
    password-details.tsx            view/edit one password (param: id)
    category-passwords.tsx          passwords of one folder (param: categoryId or "uncategorized")
(tabs)/(settings)/                  Stack
    settings.tsx                    all settings + recovery + about
    password-generator.tsx          generator (opened from Settings; a second copy exists at (tabs)/password-generator.tsx)
    recently-deleted.tsx            restore / delete forever
    import-passwords.tsx, import-review.tsx, export-passwords.tsx
    get-back-passwords(.android).tsx  one-off migration of the old Room (v1/v2 native app) database
    data-recovery.tsx               recovers rows from the old mistaken "test2.db"
```

Routes are typed: when adding a route, check `Href` usage and `router.push/navigate` calls still type-check.

### 6.4 State outside React

Several small stores live outside React state and are read with `useSyncExternalStore`
so only the affected components re-render:

| Store | File | Purpose |
|---|---|---|
| Multi-select | `libs/selection_store.ts` | selected password ids, per-card state, Android back leaves selection first |
| Home layout | `libs/home_layout.ts` | `"grouped"` (default) or `"folders"`, key `feat_home_layout` |
| Favicon provider | `features/favicons/setting.ts` | key `feat_favicon_provider` (legacy `feat_website_icons_isEnabled`) |
| Vault session | `features/vault/sessionController.ts` | `unlocked` boolean only -- the JS side never holds the key itself (see 7.12) |
| Import session | `features/import-export/importSession.ts` | parsed file + plan between pick and review (plaintext, memory only) |

### 6.5 Persisted settings (kv-store keys)

| Key | Meaning | Default |
|---|---|---|
| `feat_auth_isBiometicsEnabled` | In-app lock (**typo is intentional, do not rename**) | `true` |
| `feat_screenshot_prevention_isEnabled` | Block screen capture while a password is revealed | `true` |
| `feat_home_layout` | `grouped` / `folders` | `grouped` |
| `feat_favicon_provider` | `google` / `duckduckgo` / `faviconim` / `off` | `google` |
| `feat_enc_isEncryptionEnabled` | Whether field-level encryption (vault) is on | `false` |
| `feat_enc_descriptor` | Public (non-secret) KDF descriptor for the derived vault key; unset when encryption is off | - |
| `feat_enc_checksum` | Ciphertext of a fixed marker string, used to detect a wrong master password before touching real rows; unset when encryption is off | - |
| `favicon_meta_<host>` | favicon cache metadata `{at, ok, provider}` | - |
| `room_expo_migration_complete_v1` | state of the old-Room-database migration | - |

## 7. Features and where they live

### 7.1 Password manager (core)
`src/app/(tabs)/(password-manager)/*`, `src/components/Password*`, `src/repositories/PasswordRepository.ts`.
Create / view / edit / soft-delete, search, multi-select (move, delete), copy actions, website icons.

### 7.2 Categories (folders)
`src/repositories/CategoryRepository.ts`, `src/libs/category_groups.ts`, `src/libs/category_actions.tsx`,
`src/components/Category*`, `Folder*`, `GroupedPasswordList.tsx`, `CategorySection.tsx`.
Flat categories; "Uncategorized" is a virtual group (`category_id IS NULL`). Two home layouts share one data hook (`useCategoryGroups`) so they never disagree. The UI word is "folder" or "category" depending on layout (`CategoryNoun`).

### 7.3 Recently deleted
`src/features/recently-deleted/`. Restore / delete forever, one or all.

### 7.4 Import / export
`src/features/import-export/`. See `BUSINESS_RULES.md` and the format spec in `src/features/import-export/README.md` (Google CSV, Passcodes JSON v1, encrypted `.passcodes`). The encrypted format uses `src/features/crypto` and needs `react-native-libsodium`.

```
types.ts                  shared types, TRANSFER_FORMAT_OPTIONS, FAILURE_REASON_TEXT
formats/googleCsv.ts      parse + serialize Google Password Manager CSV (pure)
formats/passcodesJson.ts  parse + serialize Passcodes JSON backup (pure)
utils/duplicates.ts       duplicate / conflict analysis (pure)
services/importService.ts prepareImport() then commitImport() (pure workflow, repos injected)
services/exportService.ts exportPasswords() (pure workflow, repos + save fn injected)
files.ts                  native file picker / Save As glue (the services receive it as an injected function)
importSession.ts          in-memory session between screens
screens/, components/     UI
```

Pattern to preserve: format, analysis and service modules import **no React Native / Expo code** (dependencies are injected) so they stay runnable in plain Node.

### 7.5 Security features
- There is no separate app-lock screen. The master password (7.11), via `VaultUnlockScreen` (7.1), is the app's only lock -- see `src/features/vault/`. (A separate PIN/pattern/password/biometric app-lock screen, `features/biometrics`, used to sit in front of it; it was removed once the master password became mandatory, since the two were redundant.)
- `src/features/screenshot-prevention/` blocks capture while a password is revealed; used through `components/SecureTextField.tsx` (requires a unique `screenCaptureKey`).
- `plugins/withProtectUserData` sets `allowBackup=false` and `hasFragileUserData=true` (TODO in `app.config.ts`: allow backup once encryption exists).

### 7.6 Password generator
`src/features/password-generator/`. Options + strength come from `@passcodes/passalgo`; randomness is injected (`secureRandom`, backed by `features/crypto`'s `randomInt`/libsodium). `useSecureRandomReady()` gates generation until libsodium has loaded (usually immediate). Length 4-64, default 16, default charset upper+lower.

### 7.7 Website icons
`src/features/favicons/`. Provider list + URL builder + host validation (`providers.ts`), persistent file cache with refresh rules (`cache.ts`), setting store, hook, provider dialog.

### 7.8 Database recovery
`src/features/database-recovery/DatabaseRecoveryScreen.tsx` + `src/db/exportDatabase.ts`. Plain-language, read-only screen shown when the DB can't be opened/migrated; offers raw `.db` export (after identity check, with a warning) and community links. It deliberately uses no app providers (rendered before they exist).

### 7.9 Shared helpers (`src/libs`)
`application_ids.ts` (parse/validate package names), `timestamp_unixepoch_utils.ts` (epoch-seconds helpers), `safe_area.ts` (the single place to tune safe-area), `withSQLiteDatabase.ts`, `room_drizzle_migration.ts` + `data_recovery_test_db_mess.ts` (legacy data recovery), selection/home-layout stores, category hooks.

### 7.10 Safe area
Every screen should render inside `components/Screen.tsx`, which reads `libs/safe_area.ts`. Change numbers there, not per screen. (A few older screens still use `SafeAreaView` directly.) A screen that draws its own Root Native `AppBar` uses `edges={SAFE_AREA.appBarEdges}` and gives the bar `insetTop`, so the bar paints the status bar area.

### 7.11 Encryption at rest (vault)
`src/features/settings-store/` (generic kv-store helpers + the concrete `feat_enc_*` settings, see 6.5) and `src/features/vault/` (the master-password session). Mandatory: a master password is set during onboarding (`features/onboarding/components/EncryptionSetupScreen.tsx`) before the app can be used, and there is no toggle to turn it off again. `(settings)/encryption-settings.tsx` only reports that it's on and offers a "Change master password" flow (current password + new password, `features/vault/migration.ts`'s `changeMasterPassword`), alongside the cache-TTL and "Unlock with biometrics" controls below.

- Only `username`, `password` and `notes` are ever encrypted (`features/vault/cipher.ts`); `domain`, `url`, `applicationIds` and `categoryId` are always left as-is so search and Autofill matching on them keeps working.
- **The JS side never holds the vault key itself** -- `features/vault/sessionController.ts`'s `vaultSession` tracks only an `unlocked` boolean. `features/vault/cipher.ts` asks `modules/passcodes-native-crypto`'s shared, TTL-bound cache (7.12) fresh on every decrypt/encrypt instead, via `currentVaultKeyOrThrow()` -- the same cache Autofill reads from, one source of truth for "is a usable key live right now." `useVaultSession.ts` polls that cache every ~20s and on every foreground resume (Android only) and relocks (`vaultSession.setUnlocked(false)`) the instant it's found cold, so `VaultUnlockScreen` reappears on its own, not only after some action visibly fails. `cipher.ts` does the same proactively if a decrypt is attempted in the gap between polls. This means encryption now has an effective auto-lock timer in the main app for the first time (previously, once unlocked, the session key lived until manual lock/app quit, with no timeout at all).
- Every fresh app launch (encryption is always on past onboarding) `src/app/_layout.tsx` shows `VaultUnlockScreen` -- the app's only lock screen -- until the vault is unlocked again -- by the master password, or, if "Unlock with biometrics" (7.12) is on, a biometric shortcut tried automatically once per lock (`useVaultSession.ts`'s `unlockWithBiometrics`, via `unlockVaultKey()`): on success it caches the unwrapped key and flips `vaultSession` unlocked, on any failure (cancelled, lockout, no longer enrolled) it fails closed and silently leaves the master password field as the fallback -- never the only way in. `unlockVault`/`lockVault` (`features/vault/vault.ts`) also warm/clear `modules/passcodes-native-crypto`'s in-memory `VaultKeyCache` on every unlock/lock (native, Android only, no-op elsewhere) -- see 7.12.
- There is no "is this row encrypted" column. Encryption state is a single global flag (`feat_enc_isEncryptionEnabled`), set once during onboarding and never unset. Turning it on (`enableEncryption`) or changing the master password (`changeMasterPassword`) both call `PasswordRepository.reencryptAll`, which reads every row and rewrites `username`/`password`/`notes` in **one** database transaction -- either every row ends up in the new state, or (on any error) none do. The `feat_enc_*` settings are only updated after that transaction has already succeeded, so settings and data can never disagree, even if the app is killed mid-migration. `features/vault/migration.ts` also mirrors the flag (and the descriptor) into `modules/passcodes-native-crypto`'s native storage (`VaultKeyManager.setEncryptionEnabled`), independent of whether biometric Autofill unlock (7.12) has ever been set up; a master-password change re-wraps the biometric-Autofill key too if it was already set up (revoking it if that re-wrap's biometric prompt fails, rather than leave a stale wrapped key around).
- `PasswordRepository`'s own async methods (`getAll`, `getAllForBackup`, `getById`, `create`, `update`, `importMany`) all go through the cipher helpers, so import, export, backup and duplicate detection (which only ever call those methods) get correct plaintext/ciphertext handling automatically. The two call sites that subscribe directly to a Drizzle query builder via `useLiveQuery` (`libs/category_groups.ts`, `(password-manager)/category-passwords.tsx`) bypass those methods and decrypt explicitly instead.
- **Autofill is encryption-aware, gated behind a separate opt-in** -- see 7.12.

### 7.12 Encryption-aware Android Autofill
The Android Autofill native path (`modules/passcodes-autofill-service`, `modules/passcodes-native-database-service`) decrypts/encrypts `username`/`password`/`notes` when 7.11's vault encryption is on, using `modules/passcodes-native-crypto` (`VaultCipher`/`VaultKeyManager`) -- entirely native-to-native, no JS bridge round-trip at fill/save time.

- **Two independent signals, both native-side:** `VaultKeyManager.isEncryptionEnabled` (mirrors `feat_enc_isEncryptionEnabled`; decides whether columns are ciphertext at all) and `VaultKeyManager.isStored`/`VaultKeyCache` (whether a usable key is actually available *right now*). A user can turn encryption on without ever opting in to biometric Autofill unlock -- the two must never be conflated.
- **`VaultKeyCache`** (`modules/passcodes-native-crypto`) holds the already-unwrapped raw vault key in process memory only, for one shared, user-configurable TTL -- always one of 2/5/10/15 minutes (default 10), persisted as `VaultKeyManager.getCacheTtlMinutes`/`setCacheTtlMinutes` and applied automatically by `VaultKeyManager.cacheVaultKey`/`getCachedVaultKey`/`clearVaultKeyCache`. Neither the main app nor Autofill pick their own timeout anymore (no `AUTOFILL_KEY_CACHE_TTL_MILLIS` JS constant, no separate native fallback constant) -- both are the same process (no `android:process` override anywhere in this project) and go through the same `VaultKeyManager` entry points, so this is one literal shared cache, not just matching config: a fingerprint scan for either concern covers the other for the same window. It exists because a `FillRequest` is answered synchronously with no Activity context -- it cannot show a `BiometricPrompt` -- so fill-time decryption only ever reads this cache, never the Keystore directly. Populated by `features/vault/vault.ts` on every unlock/lock (no biometric prompt) and by `AutofillUnlockActivity` after its own biometric-gated Keystore unwrap -- via `cacheVaultKey`/`clearVaultKeyCache`, never `VaultKeyCache` directly. The TTL is no longer silently defaulted-only: `encryption-settings.tsx`'s "Stay unlocked for" card (`SegmentedButtons`, Android only) reads/writes it directly via `getVaultKeyCacheTtlMinutes`/`setVaultKeyCacheTtlMinutes`, so the user picks their own window.
- **"Unlock with biometrics"** (`(settings)/encryption-settings.tsx`, Android only, shown only while encryption is on; labelled "Use biometrics to unlock Autofill" before this did double duty) is the user's one opt-in for *both* Autofill and the main app's own biometric unlock: `enableBiometricAutofillUnlock`/`disableBiometricAutofillUnlock` (`features/vault/vault.ts`) wrap/revoke the vault key via the already-built `modules/passcodes-native-crypto` bridge (`storeVaultKey`/`revokeVaultKey`). Off by default -- without it, Autofill still works fine while the main app was recently unlocked (warm cache), but after that cache expires it safely declines encrypted rows rather than guessing, and the main app always falls back to the master password. `disableBiometricAutofillUnlock` only revokes the Keystore-wrapped key -- it deliberately does **not** clear the shared `VaultKeyCache` (that would instantly relock the main app's own already-unlocked session the moment this toggle is switched off, since that cache is also the main app's sole "is unlocked" signal).
- **Hardware/enrollment gating.** `isBiometricHardwareAvailable()` (native, synchronous, needs only a `Context` -- no Activity, no prompt, no stored key touched) lets `encryption-settings.tsx` disable the toggle up front when there's no `BIOMETRIC_STRONG` hardware/enrollment, instead of only finding out via an `ERR_BIOMETRIC_UNAVAILABLE` rejection after the user tries it; it's re-checked on screen focus (`useFocusEffect`) since enrollment changes happen outside the app. Re-enrolling a *different* biometric or clearing the screen lock invalidates the Keystore key itself, so the native side already auto-revokes on the next use (see 7.11's `VaultUnlockScreen` bullet); removing all enrollment outright does **not** invalidate the key (`canAuthenticate` just refuses before it's touched), so nothing revokes it on its own -- `features/vault/vault.ts`'s `cleanUpBiometricUnlockIfUnavailable()` handles that case explicitly, called both reactively (`useVaultSession.ts`'s `unlockWithBiometrics` catch, on `ERR_BIOMETRIC_UNAVAILABLE`) and proactively (the Settings screen's focus effect), so the toggle never reads "on" while silently failing forever -- it's always either genuinely on, or off with the master password as the one way in.
- **The main app's own biometric unlock reuses the same wrapped key and bridge functions as Autofill, not a new mechanism.** `useVaultSession.ts`'s `biometricAvailable`/`unlockWithBiometrics` call `isVaultKeyStored()`/`unlockVaultKey()` (`modules/passcodes-native-crypto`) -- the exact same Keystore-wrapped blob `AutofillUnlockActivity` unwraps, just triggered from JS instead of that native Activity. It's a shortcut around typing the master password, never the only way in: the master password field is always available too.
- **The unlock gate is keyed off two independent reasons, not one.** `PasscodesAutofillService.resolveBiometricGateActive` routes a row through the locked/"tap to unlock" presentation (which can launch `AutofillUnlockActivity` and do the real Keystore unwrap) if *either* the user's older, separate "lock my saved logins" preference (`AutofillPreferences.biometricLockEnabled`, a UX choice, off by default, unrelated to encryption) is on, *or* `AutofillVaultCrypto.needsUnlockToDecrypt` is true (encryption on, `VaultKeyCache` cold, but a wrapped key is stored because the user opted in above). The second condition matters a lot in practice: a cold-started Autofill process (main app not running) only ever gets a key by being allowed to prompt for one -- without it, Autofill would offer nothing until the main app was reopened, even with the opt-in on, because `decryptForDisplay`/`decryptOne` only ever read the cache and never prompt on their own (a `FillRequest` can't show a `BiometricPrompt` synchronously). This was a real bug found in testing (fresh key cache after a process restart, opt-in on, nothing shown) and fixed by adding the second condition.
- **The safe stopgap, not a special case:** every read/write in `AutofillVaultCrypto` (`modules/passcodes-autofill-service`) checks for a usable key first. No key → reads drop the affected rows (never shown/filled as ciphertext, and still true for reads today -- see `NEXT.md`'s locked-placeholder-for-fills item) and writes are refused (`SaveCallback.onFailure`), rather than ever falling back to plain text. This degrades automatically, per device, with no separate "Autofill is blocked" mode to maintain.
- **Save-time unlock.** `onSaveRequest` has no Activity context either, same as a fill, so a cold cache used to always mean the refusal above -- even for a brand-new signup form filled without the main app ever opening this session. `PasscodesAutofillService.handleSaveRequest` now checks `AutofillVaultCrypto.needsUnlockToDecrypt` the same way the fill path's gate does: if a wrapped key is stored, it starts `AutofillUnlockActivity` directly (via plain `startActivity`, not `setAuthentication`/`IntentSender` -- there's no dataset tap to hang that off here) and suspends (bounded at 60s, `AutofillSaveUnlock`'s `CompletableDeferred` bridge) on the outcome before resolving/encrypting/writing. No wrapped key stored at all still refuses outright -- nothing to prompt for. The already-warm-cache case (the common one) never shows a prompt.
- **Username can't be matched with SQL once it's ciphertext.** `PasswordWriter.upsertFromAutofill`'s `(domain, username)` SQL match only runs when encryption is off. When it's on, `AutofillVaultCrypto.prepareSave` fetches same-domain candidates (`PasscodesDatabase.getPasswordsByExactDomain`, domain stays plaintext always) and decrypts each candidate's username in Kotlin to find the row to update, then calls `PasscodesDatabase.saveResolvedPassword` with the already-resolved id and already-encrypted values -- bypassing `PasswordWriter`'s plaintext-assuming match and notes-merge logic entirely for that path.
- `modules/passcodes-native-database-service` itself stays crypto-unaware on purpose -- it still just reads/writes exactly what's in the columns (its own README still says so). All encryption decisions live in `passcodes-autofill-service`'s `AutofillVaultCrypto`, which depends on `passcodes-native-crypto` for exactly this reason.
- **Defense in depth against a stale/wrong "is encryption on" flag:** that flag (`VaultKeyManager.isEncryptionEnabled`) is persisted with `commit()`, not `apply()`, specifically because the realistic failure mode is the user flipping it in Settings and immediately switching apps to test Autofill, which could otherwise race an async disk write against the process being backgrounded/killed. On top of that, `AutofillVaultCrypto`'s "encryption is off" branch does not blindly trust the flag: it runs every value through `looksLikeCiphertext` (a strict parse against the Passcodes V2 payload header -- version, KDF id, KDF params range, minimum length) and drops any row that still looks like ciphertext despite the flag saying otherwise, rather than ever filling it into a website. A dropped/missing suggestion is always the safe failure here; a row filled with raw ciphertext is not.
- **`AutofillUnlockActivity`'s crypto-bound `BiometricPrompt` must set an explicit negative button text.** The crypto-unwrap branch (`requireCryptoUnwrap = true`, the one that actually runs the Keystore unwrap) sets `setAllowedAuthenticators(BIOMETRIC_STRONG)` alone -- a `CryptoObject`-bound Keystore key can't combine with `DEVICE_CREDENTIAL`. `BiometricPrompt` requires either `DEVICE_CREDENTIAL` among the allowed authenticators (which supplies its own cancel/fallback) or an explicit `setNegativeButtonText(...)`; omitting both throws `IllegalArgumentException("Negative text must be set and non-empty")` from the framework's own `Builder`, crashing the whole Autofill-hosting process. This only ever surfaced on a real Android 15 device, on the one path that only ever runs with a fully cold cache (app force-closed for hours) -- so it went unnoticed until that exact scenario was tested. Fixed by setting `R.string.autofill_action_cancel` as the negative button text specifically in that branch (the other branch, using `ALLOWED_AUTHENTICATORS` with `DEVICE_CREDENTIAL`, must NOT set one -- the two are mutually exclusive on the framework's `Builder`).

## 8. Code conventions

- **Imports**: use the `@/` alias for anything under `src/`. Relative paths only inside a feature folder.
- **TypeScript flags** (`tsconfig.json`): `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`. Practical consequences: array/index access may be `undefined`; do not pass `undefined` explicitly to an optional property; read index-signature objects with `obj["key"]`.
- **Pure vs. native**: put logic in modules that import no RN/Expo code; put platform glue in a `runtime.ts` / `files.ts` style file. New features should follow this split.
- **Naming**: components `PascalCase.tsx`; `libs/` helpers `snake_case.ts`; feature internals `camelCase.ts`; screen content that is reused lives in `features/<x>/ScreenContent` and the route file only wraps it.
- **Timestamps** are Unix epoch **seconds** (integers, UTC) everywhere in the DB and in the JSON backup. Use `CURRENT_TIMESTAMP_SQL` via `sql.raw(...)` when the database must evaluate "now" (do not bind it as text).
- **Errors shown to users** are short, fixed strings. Repository validation errors use `CategoryValidationError` whose message is safe for a toast.
- **Toasts**: `useToast().showToast(message, "success" | "error")` (default 2200 ms).
- **Destructive UI**: confirm with `Alert.alert`, mark the button `style: "destructive"`, put the safe option first (see `libs/category_actions.tsx`).
- **Lists**: use `FlashList` for long lists; keep per-item state in external stores to avoid re-rendering the whole list.
- **Comments**: this codebase documents *why* (security reasoning, SQLite quirks) at the top of files and next to non-obvious code. Match that style.
- **UI copy**: plain language, no jargon; warn explicitly when something is unencrypted or irreversible.

## 9. Data model

Defined in `src/db/schema.ts` (Drizzle). Timestamps = epoch seconds.

`categories`

| column | type | notes |
|---|---|---|
| `id` | integer PK autoincrement | |
| `name` | text NOT NULL | unique case-insensitively (enforced in `CategoryRepository`, not by a DB constraint) |
| `created_at`, `updated_at` | integer NOT NULL | default now; `updated_at` refreshed on update |

`passwords`

| column | type | notes |
|---|---|---|
| `id` | integer PK autoincrement | |
| `domain` | text NOT NULL | display name / site (matched case-insensitively on import) |
| `username` | text NOT NULL | |
| `password` | text NOT NULL | plaintext, or ciphertext when the vault's encryption flag is on (7.11); the column itself can't tell which, that's a global setting |
| `notes`, `url` | text NULL | |
| `created_at`, `updated_at` | integer NOT NULL | default now |
| `deleted_at` | integer NULL | `NULL` = active, set = in Recently deleted (soft delete) |
| `application_ids` | text NULL | comma-separated Android package names / iOS bundle ids |
| `source` | text enum `IMPORTED` \| `APPLICATION` \| `AUTOFILL` NULL | where the row came from (NULL for legacy / migrated rows) |
| `category_id` | integer NULL FK -> `categories.id` `ON DELETE SET NULL` | `NULL` = Uncategorized; index `passwords_category_id_idx` |

Migrations live in `src/db/drizzle/` (`0000_init_after_migrating_from_room_android`, `0001_v2_unixtimestamp_softdelete_applictionids`), with `meta/_journal.json` and the generated `migrations.js`. Never hand-edit generated snapshot/journal files; run `npm run db:generate -- <name>`.

Not stored in SQLite: autofill settings and personal details (Android DataStore files `passcodes_autofill_settings`, `passcodes_autofill_information`), website icon files (`<documents>/favicons/<host>.png`), app settings (kv-store).

## 10. Native modules (Android / Kotlin)

Package root: `com.jeeldobariya.passcodes`.

### `modules/passcodes-native-database-service`
Single facade `PasscodesDatabase` (the only public class). Opens `<filesDir>/SQLite/master.db` per call; **never creates the file and never runs migrations** (the JS side owns the schema). Never throws (returns empty/`null`/`0`). Blocking I/O: call off the main thread. Functions: `getAllPasswords`, `filterPasswords(webDomain, packageName, fallbackToAll)`, `getPasswordById`, `countPasswords`, `savePassword` (upsert). `schema/`, `storage/`, `repository/` are `internal`. JS bridge is intentionally tiny (`getPasswordCount`) so credentials rarely cross the bridge.

### `modules/passcodes-autofill-service`
Android Autofill provider (API 26+). Fills saved logins and optional personal details, offers "Save password?". Has its own native settings and personal-details activities, biometric unlock activity, three presentation tiers (dropdown / inline keyboard chip / Presentations API). JS bridge: `isAutofillServiceEnabled`, `openAutofillSettings`, inline/biometric/fill-mode getters and setters, `getAutofillInformation` (read-only), `clearAutofillInformation`. Details are in the module's own `README.md` (read it before touching autofill).

Both modules ship `*.web.ts` stubs so the JS side can import them on web.

Native rules for agents:
- A Kotlin change cannot be verified in Expo Go or by `tsc`; say clearly in the PR what was and was not run on a device.
- Keep personal-detail classes redacted in logs (`<redacted>`); do not add `Log` calls that can print form content.
- `modules/passcodes-native-database-service` itself still reads/writes exactly what's in the columns -- **no crypto layer there**. The crypto decisions live one layer up, in `passcodes-autofill-service`'s `AutofillVaultCrypto` (7.12), which decrypts/encrypts `username`/`password`/`notes` when 7.11's vault encryption is on and a usable key is available, and otherwise declines those rows rather than treating ciphertext as a real value. Personal details are a separate, still-unencrypted store (`AutofillInformationStore.encode/decode`) -- not covered by 7.11/7.12, tracked separately in NEXT.md.

## 11. How to... (recipes)

**Add or change a database column**
1. Edit `src/db/schema.ts`.
2. `npm run db:generate -- <descriptive_name>` (updates `src/db/drizzle/*` and `migrations.js`).
3. Update `PasswordsSchema.kt` (and `PasswordReader/Writer`) if native code needs the column.
4. Update `PasswordRepository` / `CategoryRepository` types, import/export (`formats/passcodesJson.ts`, `types.ts`) and `Business rules.md`.
5. Think about existing installs: the migration runs on app start for every user.

**Add a persisted setting**
Add a small store like `libs/home_layout.ts` (sync read, async write, `useSyncExternalStore`), use a `feat_<name>` key, define the default in one place, and add the row to `settings.tsx` and to the table in 6.5.

**Add a new import/export format**
Add a pure `formats/<name>.ts` (parse -> `ParseResult`, serialize), register it in `TransferFormat` and `TRANSFER_FORMAT_OPTIONS`, wire it in `importService.parseFile` and `exportService`, and keep the duplicate analysis untouched (it is format independent). Encrypted formats also take an injected cipher (`BackupCipher`) so services stay free of native imports; document the format in `features/import-export/README.md`.

**Add a screen**
Create the route file under the right group in `src/app`, put reusable content in `features/<x>/ScreenContent.tsx`, wrap in `<Screen>`, register header options in the group's `_layout.tsx`, and use repositories through the context hooks.

**Add a sensitive action** (export, bulk removal, reveal of many secrets)
Call `confirmIdentity("<reason>")` and treat anything other than `isAuthenticated(outcome)` as a refusal; show `describeAuthFailure(outcome)` only when it is non-null (cancel is silent).

## 12. Known gaps, TODOs and inconsistencies (found in code)

Do not "fix" these silently; raise them or fix them deliberately in a dedicated PR.

1. ~~Encryption is optional, off by default.~~ **Resolved:** field-level encryption of `username`/`password`/`notes` (7.11) is now mandatory, set up during onboarding, with no way to turn it off again. What's still true: Autofill only decrypts/encrypts, and the main app only gets a biometric shortcut past the master password, when the user separately opts in to "Unlock with biometrics" (7.12) -- without that opt-in, Autofill safely declines encrypted rows rather than guessing, and the main app always needs the master password. Autofill's personal-details store is still a separate, unencrypted store (`AutofillInformationStore`), not covered by the vault at all. `allowBackup` is still forced off. Exported/backup files can be encrypted separately: see the `.passcodes` format (`features/crypto`, `features/import-export`).
2. **Delete category with "Delete passwords too"**: the confirmation says "permanently ... can't be undone", but `CategoryRepository.delete(id, "delete")` only **soft-deletes** the passwords (they appear in Recently deleted, category cleared). Text and behavior disagree.
3. **Legacy recovery screens can duplicate rows.** "Clear Previous Result (Unsafe)" on the GetBack screen resets the Room-migration marker and re-running inserts the old rows again; the Data Recovery screen (`test2.db`) has no marker at all and copies its rows every time it opens. Neither de-duplicates.
4. `categories` has a TODO for soft delete (`deleted_at`); category delete is permanent today.
5. `PasswordRepository.update` has a leftover `TODO` comment about `updated_at` handling; behavior is correct (`$onUpdateFn` + `pickEditablePasswordFields`).
6. `password-details.tsx`: when the id doesn't exist or is soft-deleted, the screen just returns (TODO: redirect / error state).
7. Duplicate generator routes (`(tabs)/password-generator.tsx` and `(settings)/password-generator.tsx`); the tab layout only declares two tabs, so check whether the first one shows up as an unintended third tab.
8. Web: `react-native-web`, a `web` script, `web` config and `.web.ts` module stubs exist, but `platforms` in `app.config.ts` is `["android", "ios"]`; web is not a supported target yet.
9. Autofill: no automated tests; not verified on a range of devices/keyboards/browsers; open performance, accessibility and security items are listed in the module README ("Future enhancements").
10. Planned (README checklist, not implemented): update checker, secure files, other secret info, non-secret info store, backup manager, custom database, translations, theming, key manager, multi-platform.
11. Memory/security: the import session holds plaintext passwords in memory until the review screen is left (it is cleared on `beforeRemove`).

## 13. Build variants and release

`app.config.ts` is the single place describing variants (`APP_VARIANT` = `development` | `preview` | `production`; anything else = production).

| Variant | Name suffix | Package suffix | ABIs (default) |
|---|---|---|---|
| development | ` Dev` | `.dev` | arm64-v8a, x86_64 |
| preview | ` Preview` | `.preview` | arm64-v8a, x86_64 |
| production | none | none | all four (override with `ANDROID_ABIS=a,b`) |

To release: bump `VERSION`, `BUILD_VERSION`, `BUILD_ANDROID_VERSIONCODE` (and iOS build number if needed) in `src/config.ts`, then build with the `deploy*` scripts. Release notes are generated by GitHub from PR labels per `.github/release.yml` (`highlights`, `feature`/`enhancement`, `bug`, `refactor`, `documentation`, `dependencies`).

## 14. Commits and pull requests

- Commit subject style used in the repo: `Type: Short description (#PR)` e.g. `Refactor: Improve Favicons & Introduce ApplicationIds (#244)`. Types seen/expected: `Feat`, `Fix`, `Refactor`, `Docs`, `Chore`.
- Fill in `.github/pull_request_template.md`: **Changes Made**, **Breaking Changes / Compatibility** (call out database changes, schema/format changes and anything affecting existing installs), **Notes**.
- Mention what you verified (lint, `tsc`, device run) and what you could not.
- Contributions are under the project's MIT license and its contribution terms (see README).

## 15. Quick checklist before you finish a change

- [ ] No secrets or user data in logs, toasts, errors, comments or test fixtures
- [ ] Soft-delete / no-overwrite behavior preserved
- [ ] Schema change => migration generated + Kotlin mirror updated + import/export considered
- [ ] Defaults for security flags unchanged (ON)
- [ ] `npm run lint` and `npx tsc --noEmit` pass
- [ ] `Business rules.md` and this file updated if a rule or structure changed
- [ ] `PRIVACY.md` updated if data handling, network use, permissions or storage changed
- [ ] PR description filled using the template
