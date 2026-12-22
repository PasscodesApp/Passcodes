# passcodes-native-crypto

Android-only. A small native (Kotlin + JNI + libsodium) module that lets
**Autofill and Autosave encrypt/decrypt Passcodes V2 payloads without the
React Native JS runtime**.

Three milestones done so far:

1. **Encrypt and decrypt given an already-derived 32-byte vault key**
   (`VaultCipher`).
2. **Android Keystore key wrapping, biometric-gated** (`VaultKeyManager`):
   wrap/persist/unwrap/revoke that same vault key (plus its non-secret
   descriptor -- salt/KDF settings), so it never needs to be re-derived
   (no Argon2id) just to unlock after a restart -- as long as biometric
   unlock is enabled.
3. **A JS bridge exposing both** (`PasscodesNativeCryptoModule`), built on
   the standard Expo Modules Kotlin DSL (`Module()`/`ModuleDefinition`),
   which bridges automatically to the New Architecture (TurboModules +
   Fabric) when it's active -- no separate hand-written Codegen spec
   needed.

It still does not do Argon2id itself, or anything database/Autofill-UI
related -- those are later, separate milestones (see "What's NOT here
yet" below), kept apart on purpose so each piece can be reviewed and
tested independently.

## Why this module exists

The RN app's `src/features/crypto` already implements Passcodes V2
encryption/decryption in TypeScript (via `react-native-libsodium`). That
only runs inside the RN JS engine. Android's `AutofillService` and the
"tap to unlock" screen (`modules/passcodes-autofill-service`) run as a
separate OS-level process/surface that does not start the RN JS runtime,
so they cannot call into `features/crypto` directly -- hence a native
Kotlin twin of just the decrypt path.

## What's here

```
android/
  build.gradle                 CMake wiring + locates react-native-libsodium's prebuilt libsodium.so
  CMakeLists.txt                declares the `sodium` IMPORTED target, builds the JNI shim
  src/main/cpp/
    passcodes_native_crypto.cpp JNI shim: sodium_init, crypto_pwhash, crypto_aead_xchacha20poly1305_ietf_{encrypt,decrypt}
  src/main/java/.../crypto/
    NativeSodium.kt             1:1 JNI bindings (external fun)
    PayloadFormat.kt            pure-JVM port of constants.ts + format.ts (header/base64 encode+parse, no native dep)
    VaultCipher.kt               encrypt/decrypt(payloadBase64, vaultKey) -- mirrors core.ts's seal()/open()
    VaultKeyManager.kt           Android Keystore AES-256-GCM wrap/unwrap of the vault key + descriptor, biometric-gated
    CryptoError.kt               mirrors the subset of errors.ts this module needs
    PasscodesNativeCryptoModule.kt  JS-facing bridge: see "The JS bridge" below
  src/test/.../PayloadFormatTest.kt        JVM unit tests (no device needed)
  src/androidTest/.../VaultCipherVectorTest.kt  instrumented cross-platform vector test (needs a device/emulator)
src/
  PasscodesNativeCrypto.types.ts       the bridge's TS interface (doc comments = the real spec)
  PasscodesNativeCryptoModule.ts       requireNativeModule() wrapper (Android)
  PasscodesNativeCryptoModule.web.ts   throwing stub for other platforms (iOS has no implementation either, matching passcodes-autofill-service's own existing gap)
```

Plus `plugins/withLibsodiumPackaging/` at the repo root (an Expo config
plugin, wired into `app.config.ts`) -- see "Packaging" below. Plus
`src/app/(tabs)/(settings)/native-crypto-test.tsx` at the repo root -- a
`__DEV__`-only Settings screen exercising this module end to end (see
"Trying it from RN" below).

## The JS bridge

`PasscodesNativeCryptoModule` (import from
`modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule`) exposes:

- `isAvailable()`, `isVaultKeyStored()`, `revokeVaultKey()` -- status/control.
- `decrypt(payloadBase64, vaultKeyBase64)` / `encrypt(plaintextUtf8,
  vaultKeyBase64, descriptorBase64)` -- pure test entry points, no
  Keystore/biometrics: round-trip against `features/crypto`'s
  `encrypt()`/`open()` given the raw key (+ descriptor, for encrypt).
  This is what proves Kotlin/TS interop.
- `storeVaultKey(vaultKeyBase64, descriptorBase64)` / `unlockVaultKey()` /
  `decryptWithStoredKey(payloadBase64)` / `encryptWithStoredKey(plaintextUtf8)`
  -- the Keystore + biometric path (`VaultKeyManager`). Each shows a
  biometric prompt (BIOMETRIC_STRONG only, no device-credential fallback
  -- see VaultKeyManager.kt's doc comment for why). `storeVaultKey`
  overwrites whatever was stored before, if anything -- there's no
  separate "update" call.
- `setEncryptionEnabled(enabled, descriptorBase64)` -- mirrors the RN
  vault's own on/off state into native `SharedPreferences`
  (`VaultKeyManager.isEncryptionEnabled`), independent of whether a wrapped
  key is stored. This is the one flag every Autofill read/write checks
  first; `revoke()` (used when the user turns the biometric Autofill
  toggle off, or when a stored key is invalidated) deliberately does not
  touch it.
- `cacheVaultKeyForAutofill(vaultKeyBase64, ttlMillis)` /
  `clearCachedVaultKeyForAutofill()` -- populate/clear an in-memory-only
  raw-key cache (`VaultKeyCache`, same process, no persistence) that
  `passcodes-autofill-service` reads from during a `FillRequest`, which
  can't show a `BiometricPrompt` synchronously. Called from `features/vault`
  right after the JS session gets/loses its key, so the native cache never
  outlives the JS session.

**Getting the raw key bytes to hand to `storeVaultKey`/`decrypt`/`encrypt`:**
`features/crypto`'s `DerivedKey` (from `deriveKey()`) deliberately never
exposed its raw key before this module existed -- `DerivedKey.exportKeyBase64()`
is for exactly this one purpose, and `DerivedKey.descriptor` (already
public) is the matching non-secret descriptor. Treat the exported key
like the master password itself (never log it, never store it anywhere
except by immediately handing it to `storeVaultKey`).

This bridge is for RN-side setup (store/revoke the wrapped key when the
user turns biometric Autofill unlock on/off) and for testing -- it is
**not** the production Autofill/Autosave path, which calls
`VaultKeyManager`/`VaultCipher` directly from Kotlin, never crossing the
JS bridge (per the primary goal: encrypt/decrypt independent of the JS
runtime).

## Trying it from RN

A `__DEV__`-only Settings screen,
`src/app/(tabs)/(settings)/native-crypto-test.tsx` ("Native crypto test"),
runs three checks on a real device:

1. **Cross-platform vector test** -- re-derives `features/crypto/vectors.ts`'s
   fixed key with the public `deriveKey()`/`readDescriptor()` API, exports
   it, and asks the native module to decrypt the vector's payload. No
   biometrics involved; this is the most direct TS/Kotlin interop proof.
2. **Keystore + biometric round trip** -- encrypts a note (TypeScript
   side) with a password you type in, stores the derived key + descriptor
   (`storeVaultKey`, biometric prompt), then unwraps it and decrypts the
   note again through the native module (`decryptWithStoredKey`, another
   biometric prompt) -- end-to-end proof that wrap -> persist -> unwrap
   -> decrypt works on a real device.
3. **Autosave round trip** -- using the same stored key from check 2,
   encrypts a brand-new note entirely natively (`encryptWithStoredKey`,
   biometric prompt), then decrypts that output the same way
   (`decryptWithStoredKey`, another prompt) -- proves the native encrypt
   path works on a real device without ever comparing against a
   TypeScript-produced payload.

## The reference: TypeScript is the source of truth

Every byte layout and algorithm choice here is copied from, and must stay
in sync with, these files by hand (no codegen):

- `src/features/crypto/constants.ts` -- `PayloadFormat`'s constants
- `src/features/crypto/format.ts` -- `PayloadFormat`'s decode/parse logic
- `src/features/crypto/encoding.ts` -- the strict base64 decoder
- `src/features/crypto/core.ts` -- `VaultCipher.encrypt`/`decrypt`'s
  `seal()`/`open()` logic (header-prefix construction/verification, empty
  AEAD associated data)
- `src/features/crypto/vectors.ts` -- `VECTOR`, the known-answer payload
  used by `VaultCipherVectorTest` and the "Cross-platform vector test" in
  `native-crypto-test.tsx`
- `src/features/crypto/derivedKey.ts` -- `DerivedKey.exportKeyBase64()`,
  the one sanctioned way to get the raw vault key out of the TS side and
  into `storeVaultKey`/`decrypt`

If any of those change (a new `FORMAT_VERSION`, a different KDF, etc.),
this module needs the matching change, and this README needs updating.

`VaultKeyManager.kt` has no TypeScript equivalent to mirror -- Android
Keystore wrapping is new, Android-only ground (nothing in `features/crypto`
does this; `grep`ing the whole repo for `AndroidKeyStore`/
`KeyGenParameterSpec`/`EncryptedSharedPreferences` before this change found
zero hits anywhere).

## Acquiring libsodium: reuse vs. vendor

The user's instruction was: try reusing the existing bundled `.so` first,
verify it actually works, fall back to a separately packaged official
libsodium build only if necessary.

**What I found (static inspection of `getify/react-native-libsodium`,
since this environment has no `node_modules` and no Android/NDK toolchain
to empirically test a build):**

- Its own `postinstall` script runs `tar -xzf libsodium/build.tgz
  --directory ./libsodium` -- i.e. the package ships a **prebuilt** archive
  of the official libsodium.org Android release binaries, committed inside
  the npm package itself (not downloaded from libsodium.org at install
  time).
- After extraction this produces
  `node_modules/react-native-libsodium/libsodium/build/<abi-dir>/{include/,lib/libsodium.so}`,
  with `<abi-dir>` one of `libsodium-android-armv8-a+crypto`,
  `libsodium-android-armv7-a`, `libsodium-android-i686`,
  `libsodium-android-westmere` (its own `android/CMakeLists.txt` picks the
  directory by `ANDROID_ABI`; I use the identical mapping).
- Its own CMake target for `sodium` is `SHARED IMPORTED`, with no
  symbol-visibility-hiding flags or version script -- the full libsodium C
  API should be exported, in principle.

**What this module does:** `android/build.gradle` resolves
`react-native-libsodium`'s package directory with `node --print
"require.resolve('react-native-libsodium/package.json')"` (a standard
pattern other RN native modules use to find a sibling npm package
regardless of monorepo/hoisting layout), and passes
`<that dir>/libsodium/build` to CMake as
`PASSCODES_LIBSODIUM_BUILD_DIR`. `CMakeLists.txt` then links the exact
same `.so` file, by the same per-ABI path, that react-native-libsodium's
own module links.

**What is NOT verified, because this sandbox cannot run a real Android
build (no Android SDK/NDK/`adb`, no `node_modules` installed, no
`kotlinc`):**

1. That `require.resolve` actually finds the right path in EAS Build's
   environment (it should, if `npm install` ran first and
   react-native-libsodium's `postinstall` extracted its tarball -- but this
   needs confirming on a real CI run, not assumed).
2. That the final app module's Gradle merge of two library modules each
   linking "the same" `libsodium.so` doesn't fail or silently package a
   stale/empty file. I added `packagingOptions { pickFirst
   'lib/*/libsodium.so' }` in both this module's own `build.gradle` (for
   its own AAR) and via a new config plugin,
   `plugins/withLibsodiumPackaging`, which patches the generated
   `android/app/build.gradle` the same way (since that file is generated
   by `expo prebuild`, not committed). This is the standard fix for "More
   than one file was found with OS independent path 'lib/.../libsodium.so'"
   -- but I have not run a real `expo prebuild` + `./gradlew assembleDebug`
   to confirm it actually resolves cleanly.
3. That linking against headers I did not write by hand but assume to
   exist at `<build dir>/include/sodium.h` (and the specific headers that
   declare `crypto_pwhash`/`crypto_aead_xchacha20poly1305_ietf_*`) actually
   matches the ABI of the specific prebuilt `.so` version
   react-native-libsodium@^1.7.0 currently ships. I did not have a way to
   open that tarball in this sandbox to confirm; if the exported symbols
   or struct layouts ever drift from upstream libsodium's stable public
   API (unlikely, but not impossible), this would fail to link or, worse,
   misbehave at runtime.

**If any of the above turns out not to work on a real build:** switch to
vendoring a separately downloaded copy of the exact same official
prebuilt release (same per-ABI artifact names, downloaded from
libsodium.org's own GitHub releases) under
`modules/passcodes-native-crypto/android/third_party/libsodium-android/`,
and pass `-PpasscodesLibsodiumDir=<that path>` to Gradle (already
supported -- see `resolveLibsodiumPackageDir()` in `build.gradle`). No
code changes needed in the `.cpp`/Kotlin files either way, since they only
depend on the standard `sodium.h` API, not on where the `.so` came from.

## What's NOT here yet (explicitly deferred, by the user's own instructions)

- **Argon2id as a public Kotlin API.** `NativeSodium.cryptoPwhash` exists
  at the JNI layer (needed to derive the known-answer vector's key in
  `VaultCipherVectorTest`), but `VaultCipher` only ever takes an
  already-derived key. The RN app still does the real derivation for now;
  master-password unlock after a restart can route through the main RN
  app until native Argon2id (or a secure fallback) is built.
- ~~Any change to `PasswordReader`/`PasscodesDatabase`, column-level
  encryption, or the Autofill service/unlock Activity.~~ **Done** (a later
  change, task #26): `passcodes-autofill-service` now depends on this
  module and does its own encryption-decision logic in a new
  `AutofillVaultCrypto` (inside the autofill-service module), calling
  `VaultCipher`/`VaultKeyManager`/`VaultKeyCache` directly -- never
  crossing the JS bridge for the actual fill/save path, matching this
  README's "not the production path" note above.
  `PasswordReader`/`PasswordWriter`/`PasscodesDatabase` (the database
  module) stayed crypto-unaware on purpose: they only gained new plumbing
  (an exact-domain query, a caller-resolved save path, an exposed
  notes-merge helper), never an actual crypto call, so the "no crypto layer
  in the database module" architecture note below is otherwise still
  accurate. See `modules/passcodes-autofill-service/README.md` and
  `AGENT.md` §7.12 for the design.
- **Plaintext-to-encrypted migration.** To be its own, separately
  reviewed, transactional change.
