# NEXT.md

A guide for moving Passcodes forward: what is inconsistent today, which business
rules need attention, what to improve, and in which order. Everything here was
found by reading the code (see [`AGENT.md`](./AGENT.md) and
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md)); nothing was changed or run on a
device. Treat it as a proposal for the maintainer, not a decision.

Priority legend: **P0** = do before calling it a stable release / security or
data-loss relevant, **P1** = next, **P2** = later / nice to have.
Effort: **S** (under a day), **M** (a few days), **L** (a week or more).

---

## 1. Inconsistencies found

### 1.1 Behavior vs. what the user is told

| # | What I found | Where | Why it matters |
|---|---|---|---|
| I-01 | *Delete passwords too* says "permanently ... can't be undone", but the repository only **soft-deletes** those passwords (they go to Recently deleted, category cleared). | `libs/category_actions.tsx`, `CategoryRepository.delete` | The UI promises something the code does not do; a user who wants a secret gone may think it is gone. |
| I-02 | Screenshot Prevention is described as "Doesn't allow screenshot", but it only blocks capture **while a password field is revealed**. Its text also says changes need a restart, yet the flag is read on every call. | `settings.tsx`, `features/screenshot-prevention/runtime.ts` | Over-promises protection; the restart note looks outdated. |
| I-03 | README features list shows *Import/Export* and *Encryption* unchecked, and says the stable release would be "around AUG, 2026". Import/Export exists now, and it is already past that date. App version string says `STABLE RC.3` while the README badge says BETA. | `README.md`, `src/config.ts` | Users cannot tell what is real or how stable it is. |
| I-04 | The "Autofill" and "Autofill Settings" rows in Settings both call `openAutofillSettings()`. | `settings.tsx` | Duplicate entry, likely leftover. |

### 1.2 Validation and data rules that disagree across layers

| # | What I found | Where |
|---|---|---|
| I-05 | Saving a password checks `!domain \|\| !username \|\| !password` **without trimming**, so a value of only spaces is accepted. Import rejects blank-after-trim domain/username. Edit does not re-check required fields at all. | `save-password.tsx`, `password-details.tsx`, `formats/*.ts` |
| I-06 | **Domain normalization differs**: JS import compares trim + lower-case; the app stores the domain exactly as typed; the Kotlin autofill save also strips scheme, `www.`, path, port and trailing dot. The same site can become two entries. | `utils/duplicates.ts`, `PasswordWriter.kt`, `DomainHelper.kt` |
| I-07 | Nothing enforces uniqueness of (domain, username). Kotlin picks "newest updated wins" when duplicates exist; JS import deliberately allows several versions. | `db/schema.ts`, `PasswordWriter.findExisting` |
| I-08 | The Passcodes JSON carries **category timestamps**, but import creates categories with `repository.create(name)` and **ignores** them. Password timestamps are kept. | `importService.resolveCategories`, `formats/passcodesJson.ts` |
| I-09 | Import duplicate analysis compares active rows with active rows only; deleted rows are handled separately (fixed for deleted candidates, see BR-JSON-09). | `utils/duplicates.ts` |
| I-11 | The reserved category name check compares against `UNCATEGORIZED_LABEL` **and** the literal `"uncategorized"`; changing the label would leave the old name reserved. | `CategoryRepository.validateName` |

### 1.3 Security posture that is uneven

| # | What I found | Where |
|---|---|---|
| I-12 | ~~In-app lock defaults to ON, Autofill biometric lock defaults to OFF.~~ **Resolved differently.** The separate in-app lock screen (`features/biometrics`) was removed outright -- the master password, now mandatory from onboarding (BR-SEC-13), is the app's only lock, so there's no longer a toggle that could default either way. Autofill's own "Unlock with biometrics" (BR-SEC-17) is still a separate, off-by-default opt-in. | `features/vault/`, `(settings)/encryption-settings.tsx` |
| I-13 | Revealing a password needs no re-authentication. Export, bulk removal and raw DB export also no longer require it (the separate step-up identity check was removed along with the in-app lock feature). Copy exists only for generated passwords; saved passwords have no copy action and therefore no clipboard auto-clear to design yet. | `SecureTextField.tsx`, `ScreenContent.tsx` |
| I-14 | ~~Autofill personal details are unencrypted~~ **Done.** `AutofillInformationStore.encode/decode` now encrypts the whole JSON blob with `VaultCipher`/the shared `VaultKeyCache` the same way passwords are (see item 2 below) -- a no-op when encryption is off. The password database's own field-level encryption (BR-SEC-13..18) is wired into Autofill (BR-SEC-17, BR-AF-10), gated behind a single "Unlock with biometrics" opt-in that also covers the main app's own biometric unlock (BR-SEC-18). | autofill module README, `features/vault/` |
| I-15 | ~~Auto-lock time is a fixed 2 minutes; not configurable, and no "lock immediately" option.~~ **Resolved differently.** `lockController.ts` (the in-app lock's own fixed 2-minute auto-lock) is gone along with the rest of `features/biometrics`. The vault's own shared key-cache TTL (2/5/10/15 min, BR-SEC-17) is already user-configurable from Settings -> Encryption and now the only "how long before I'm asked again" setting in the app. |  |
| I-16 | The "Open" action navigates to the stored URL through `router.navigate(state.url as Href)` with a cast and no check of the scheme or an empty value. Worth reviewing how non-web or malformed values behave. | `password-details.tsx` |
| I-17 | Plaintext import data lives in an in-memory session until the review screen is left. Cleared on `beforeRemove`, but there is no clear if the process is backgrounded mid-review. | `importSession.ts` |

### 1.4 Housekeeping and structure

| # | What I found | Where |
|---|---|---|
| I-18 | Legacy recovery screens re-insert rows: GetBack can be re-run after resetting its marker; Data Recovery (`test2.db`) has no marker at all. Neither de-duplicates. | `get-back-passwords.android.tsx`, `data-recovery.tsx` |
| I-19 | `(tabs)/password-generator.tsx` is not declared in `Tabs.Screen`, so expo-router may show it as an extra tab, and a second copy lives under Settings. | `(tabs)/_layout.tsx` |
| I-20 | `package.json` version is `1.0.0` while the app is `v4.0.1`; no `typecheck` script; CI runs CodeQL only (no lint or `tsc`). | `package.json`, `.github/workflows` |
| I-21 | Web is half-supported: `react-native-web`, a `web` script, `web` config and `.web.ts` stubs exist, but `platforms` is `["android","ios"]`. | `app.config.ts`, `package.json` |
| I-22 | Some screens still use `SafeAreaView` directly instead of the central `Screen` wrapper, against the "one place" rule. | `settings.tsx`, `save-password.tsx`, others |
| I-23 | Categories have no soft delete (commented TODO); `password-details` has a TODO for the missing-id case; `PasswordRepository.update` has a stale TODO. | `schema.ts`, `password-details.tsx`, `PasswordRepository.ts` |
| I-24 | iOS bundle id still ends in `.earlybeta`; iOS has no autofill and the native modules are Android-only. | `app.config.ts` |

---

## 2. Business rules that need attention or change

| Rule | Today | Recommendation | Priority |
|---|---|---|---|
| BR-CAT-04 | "Delete passwords too" soft-deletes but is worded as permanent | Either make the wording honest ("moves to Recently deleted") or hard-delete after a clear confirmation. Prefer fixing the wording. | P0 / S |
| BR-PW-01 | Required fields not trimmed on save; edit does not enforce them | One shared validator (trim, required, max lengths) used by Add, Edit, import and autofill | P0 / S |
| BR-SEC-* (storage) | Field-level encryption exists but is off by default (BR-SEC-13..17); Autofill and the main app's own biometric unlock are now wired into it (BR-SEC-17, BR-SEC-18, BR-AF-10) behind one shared "Unlock with biometrics" opt-in | Turn encryption on by default once this has had real device testing (maintainer: v4.1.0 beta opt-in, default-on from v5.0.0), and consider defaulting the biometric opt-in on too once a screen lock exists | P0 / L |
| BR-AF-05 | Autofill biometric lock off by default | Default ON when a screen lock exists (it already skips safely if not), or at least prompt on first enable | P0 / S |
| BR-RD-01 | Recently deleted never purges | Add a retention policy (for example 30 days, user-configurable, "never" allowed) and tell the user in the UI | P1 / S |
| BR-IMP-02 | Duplicates only vs. active rows | Also compare against Recently deleted, or offer "restore instead" | P1 / M |
| BR-IMP-06 | Category timestamps dropped on import | Preserve them, or document as intended | P2 / S |
| BR-ENC-02 | Backup password only has a length rule | Add a strength hint; consider a key-file or recovery option | P2 / M |
| BR-DB-05/06 | Legacy recovery can duplicate | Add a completion marker and de-duplicate by (domain, username, password), or retire them after a few releases | P2 / S |
| BR-SEC-06 | Screenshot blocking only on reveal | Fix wording; consider blocking the whole app (recents thumbnail and screenshots) as the stronger default | P1 / S |
| Domain rule (new) | Three different normalizations | Define one `normalizeDomain` and mirror it in Kotlin; apply at save time | P1 / M |

---

## 3. What to build, in priority order

### 3.1 P0: before a stable release

1. **Encryption at rest (L).** One master password unlocks the vault. Use a well-known, audited library and a modern password-based key derivation (Argon2id) with an authenticated cipher (XChaCha20-Poly1305 or AES-256-GCM), random salt and nonce per record or container, versioned header. **Done so far:** the generic TypeScript encrypt/decrypt module (`features/crypto`, Argon2id + XChaCha20-Poly1305 via `react-native-libsodium`) exists with its own test vectors (`features/crypto/vectors.ts`, `__tests__/`), and it already backs the encrypted `.passcodes` backup format (see BR-ENC-01..04). `modules/passcodes-native-crypto` (Android Kotlin/JNI twin) -- encrypt/decrypt given an already-derived key (`VaultCipher`), Android Keystore AES-GCM key wrapping with biometric-gated unwrap (`VaultKeyManager`, BR-ENC-05), and a shared, user-configurable TTL cache (`VaultKeyCache`, Settings → Encryption, BR-SEC-17) -- is now the vault's actual source of truth for "is a usable key live right now": JS (`features/vault/cipher.ts`) no longer holds the derived key at all, asking native for it fresh on every encrypt/decrypt instead. **Also done:** JS-side field-level encryption of `username`/`password`/`notes` (`features/settings-store`, `features/vault`, BR-SEC-13..18), the Settings screen to turn it on/off and pick the cache TTL (`(settings)/encryption-settings.tsx`), the one-transaction migration of existing rows both ways (`PasswordRepository.reencryptAll`), the per-launch unlock screen (`VaultUnlockScreen`, wired into `app/_layout.tsx`), and the main app's own biometric unlock (BR-SEC-18) -- it tries the same Keystore-wrapped key Autofill uses before falling back to the master password, so a forgotten/cold cache no longer always means re-typing it, now with hardware/enrollment gating: the opt-in is disabled up front when there's no biometric to enroll, and is cleaned up automatically (revoked, falls back to the master password) if enrollment is later removed outright rather than silently failing forever. It is **off by default**. **Still open:** native Argon2id (or accepting the JS-side derivation as sufficient) still needs deciding. What happens if the user forgets the master password (there is no recovery) is implemented as "permanently unreadable" and is said so in the Settings screen and `PRIVACY.md`, but hasn't been reviewed by the maintainer as the intended final wording.
2. **Autofill must work with encryption (M). Done, opt-in, device-tested.** `modules/passcodes-autofill-service` now checks the native `encryption_enabled` flag (mirrored from JS via `PasscodesNativeCryptoModule.setEncryptionEnabled`) before touching a row, and never reads or writes ciphertext as plain text: a new `AutofillVaultCrypto` (in the autofill-service module, keeping `passcodes-native-database-service` crypto-unaware on purpose, BR-AF-10) decrypts for display and encrypts on save using the shared, TTL-bound `VaultKeyCache`, populated either by the main app's own unlock (while the app is unlocked) or via a real Keystore-bound biometric unwrap in `AutofillUnlockActivity` if the user has opted in to "Unlock with biometrics" on the Encryption settings screen. With no cached key and no opt-in, Autofill safely declines affected rows instead of showing garbage. A real cold-start crash (Android 15, `BiometricPrompt` negative-button requirement) found by on-device testing has been fixed; the cold-cache "offers nothing until the main app reopens" gap has also been fixed for fills (`PasscodesAutofillService.resolveBiometricGateActive` routes a cold-cache row through the locked/"tap to unlock" presentation, same as the older, separate "lock my saved logins" preference already did). **Save-time biometric confirmation is done:** a save landing while the cache is cold, with a wrapped key stored, now starts `AutofillUnlockActivity` directly (`AutofillSaveUnlock` bridges `onSaveRequest`'s coroutine to its outcome, since neither callback gets an Activity of its own) instead of refusing outright -- the opt-in-off / no-stored-key case still refuses, and an already-warm cache still never shows a prompt. **The personal-details DataStore is now encrypted too (I-14, done):** `AutofillInformationStore.encode/decode` encrypts the whole JSON record with the same `VaultCipher`/`VaultKeyCache` passwords use. The identity-unlock path (`AutofillUnlockActivity.startIdentityUnlock`) now also does a crypto-bound Keystore unwrap when the cache is cold and a key is stored, so the same tap that authenticates also warms the cache for the read that follows. A locked fill never decrypts real details just to plan suggestions: `PasscodesAutofillService` offers one generic, placeholder-only dataset per on-screen field group (contact/address/birth date) built from the screen's own structure, with no "+1 more email/phone" alternatives until the user actually unlocks (a fresh fill request then shows the full breakdown). The native "Personal details" edit screen (`AutofillPersonalDetailsActivity`) now shows a "open Passcodes first" state instead of loading/saving when the cache is cold, rather than risk showing a blank form that looks like "nothing saved" and inviting an overwrite. **Still open:** on a device with no biometric enrolled at all, a cold-cache fill still just drops the rows (passwords) or shows nothing (personal details) rather than offering a locked placeholder, since there's nothing for a prompt to authenticate against; retiring the old opt-in framing (the separate "lock my saved logins" preference, and the encryption on/off toggle itself) once encryption is mandatory rather than opt-in.
3. **Fix the misleading text and validation (S):** I-01, I-02, I-05, I-12.
4. **Enable Android backup only after encryption (S)** and exclude the autofill DataStore file as the module README suggests.
5. **CI (S):** add a workflow running `npm ci`, `npm run lint` and `npx tsc --noEmit` on PRs; add a `typecheck` script.
6. **Truthful release metadata (S):** README status, feature checklist, version, privacy policy finalised (see `PRIVACY.md`).

### 3.2 P1: next

- **Retention for Recently deleted**, configurable auto-lock, optional "lock on leaving the app".
- **Copy actions** for saved username/password with a **clipboard auto-clear** timeout and an identity check option.
- **One domain normalizer** shared by JS and Kotlin; decide whether (domain, username) should be unique.
- **Import polish:** compare with Recently deleted, preserve category timestamps, show a final summary of what will change before writing.
- **Password health:** weak/reused/old password report using the existing strength function (local only).
- **Accessibility pass** on the JS screens and the native autofill screens (module README lists items).
- **Performance on large vaults:** index on the normalized domain, `LIMIT` in SQL for "dumb" mode, short-lived caching of personal details (module README lists measured-not-profiled ideas; profile first).

### 3.3 P2: later

- Soft delete for categories; nested categories only if users ask.
- Update checker; secure notes/files; other secret info types (README roadmap).
- Translations and theme customization.
- Decide web: either finish it (async DB path already exists, add to `platforms`) or remove the scaffolding.
- Digital Asset Links verification before offering personal details to native apps; per-site consent for sensitive fields.
- Passkeys / TOTP storage (only after encryption is stable).

### 3.4 Process and quality (continuous)

- **Tests:** the project convention is *no automated tests*. `features/crypto` is now the one exception: it has known-answer/self-tests (`__tests__/`, `vectors.ts`) because crypto bugs are both easy to get subtly wrong and costly to miss. The other pure modules (`formats/*`, `utils/duplicates`, `authentication`, `lockController`, `application_ids`) are just as cheap to test and cover the next-highest-risk logic (data loss, security); recommend the maintainer reconsider the no-tests convention for those too.
- **Release checklist:** bump `src/config.ts` versions, update `PRIVACY.md` and `Business rules.md`, run lint and `tsc`, test on a real device with autofill on and off.
- **Security reporting:** keep `SECURITY.md` current; consider a published threat model (what Passcodes does and does not protect against).
- **Docs for contributors:** keep `AGENT.md`, `Business rules.md`, `NEXT.md` and `PRIVACY.md` in the same PR as the behavior they describe.

---

## 4. Suggested order of work (a simple roadmap)

1. **Quick wins (about a week, all S):** I-01, I-02, I-04, I-05, I-12, I-19, CI workflow, README/version cleanup, `typecheck` script.
2. ~~**Crypto module** (TypeScript, then Kotlin) with shared test vectors; no app integration yet.~~ **Done, and now the vault's actual key source:** `features/crypto` (TypeScript, with test vectors) and `modules/passcodes-native-crypto` (Kotlin) — encrypt/decrypt given an already-derived key, Keystore key wrapping/biometric unlock of that key and its descriptor, and the shared TTL cache JS now reads on every operation instead of holding its own copy; native Argon2id still open.
3. ~~**Vault integration:** master password setup/unlock, encrypt/decrypt in `PasswordRepository`, migrate existing rows, adapt autofill, then turn on backup.~~ **Done, including Autofill and the main app's own biometric unlock:** master password setup/unlock (`features/vault`, `(settings)/encryption-settings.tsx`), encrypt/decrypt in `PasswordRepository`, migration of existing rows (`reencryptAll`), Autofill (item 2 above), and wrapping the main app's own session key with the Keystore/biometric module (it now survives a cold cache the same way Autofill does, sharing one opt-in and one configurable TTL) are all in, device-tested, and encryption is still off by default. **Still open:** turn on Android backup -- the Autofill DataStore gap (I-14) that blocked it is now closed.
4. ~~**Encrypted export/import** (`.passcodes`) using the same module; freeze Passcodes JSON v1.~~ **Done:** see BR-ENC-01..04.
5. **Behavior polish:** retention, configurable lock, copy with auto-clear, domain normalization, import improvements.
6. **Stable release:** finalised privacy policy, release notes, real-device test pass.
7. After release: P2 items based on user feedback.

## 5. How to use this file

- Pick items by ID (I-xx, BR-xx) in issues and PRs.
- When an item is done, delete it here and update the matching rule in `Business rules.md`.
- If you disagree with a priority, change it here; this file is meant to be edited.
