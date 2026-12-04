# passcodes-native-crypto

Android-only. A small native (Kotlin + JNI + libsodium) module that lets
**Autofill decrypt Passcodes V2 payloads without the React Native JS
runtime**. First milestone only: **decrypt given an already-derived 32-byte
vault key**. It does not yet do Argon2id, encryption, Android Keystore key
wrapping, or anything database/Autofill-UI related -- those are later,
separate milestones (see "What's NOT here yet" below), kept apart on
purpose so this piece can be reviewed and tested on its own first.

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
    passcodes_native_crypto.cpp JNI shim: sodium_init, crypto_pwhash, crypto_aead_xchacha20poly1305_ietf_decrypt
  src/main/java/.../crypto/
    NativeSodium.kt             1:1 JNI bindings (external fun)
    PayloadFormat.kt            pure-JVM port of constants.ts + format.ts (header/base64 parsing, no native dep)
    VaultCipher.kt               public API: decrypt(payloadBase64, vaultKey) -- mirrors core.ts's open()
    CryptoError.kt               mirrors the subset of errors.ts this module needs
    PasscodesNativeCryptoModule.kt  minimal Expo module registration (one dev health-check function)
  src/test/.../PayloadFormatTest.kt        JVM unit tests (no device needed)
  src/androidTest/.../VaultCipherVectorTest.kt  instrumented cross-platform vector test (needs a device/emulator)
```

Plus `plugins/withLibsodiumPackaging/` at the repo root (an Expo config
plugin, wired into `app.config.ts`) -- see "Packaging" below.

## The reference: TypeScript is the source of truth

Every byte layout and algorithm choice here is copied from, and must stay
in sync with, these files by hand (no codegen):

- `src/features/crypto/constants.ts` -- `PayloadFormat`'s constants
- `src/features/crypto/format.ts` -- `PayloadFormat`'s decode/parse logic
- `src/features/crypto/encoding.ts` -- the strict base64 decoder
- `src/features/crypto/core.ts` -- `VaultCipher.decrypt`'s `open()` logic
  (header-prefix verification, empty AEAD associated data)
- `src/features/crypto/vectors.ts` -- `VECTOR`, the known-answer payload
  used by `VaultCipherVectorTest`

If any of those change (a new `FORMAT_VERSION`, a different KDF, etc.),
this module needs the matching change, and this README needs updating.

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

## Verification checklist (none of this has been run; needs a real machine/CI)

- [ ] `npx expo prebuild --platform android --clean` succeeds and
      `android/app/build.gradle` contains the injected `packagingOptions`
      block (confirms the config plugin ran).
- [ ] `./gradlew :passcodes-native-crypto:externalNativeBuildDebug` (or a
      full `assembleDebug`) succeeds for all four ABIs in
      `eas.json`/`app.config.ts` (`arm64-v8a`, `armeabi-v7a`, `x86`,
      `x86_64`) -- confirms the CMake path resolution and linking actually
      work, and that there is no duplicate-`.so` packaging failure.
- [ ] `./gradlew :passcodes-native-crypto:testDebugUnitTest` passes
      (`PayloadFormatTest` -- pure JVM, should Just Work once Gradle is
      available).
- [ ] `./gradlew :passcodes-native-crypto:connectedAndroidTest` passes on
      a real device or emulator for at least one ABI
      (`VaultCipherVectorTest` -- the actual cross-platform proof: Kotlin
      decrypting a TypeScript-generated payload to the exact same
      plaintext).
- [ ] Spot-check on a physical low-end device if possible (Argon2id at the
      app's default cost, `opsLimit: 3, memLimitKiB: 64 * 1024`, can be
      slow on constrained hardware -- `runCryptoSelfTest()`'s `kdfMs` on
      the TS side already measures this for the RN runtime; worth
      comparing against the native path once Argon2id is actually wired
      up there too).

## What's NOT here yet (explicitly deferred, by the user's own instructions)

- **Argon2id as a public Kotlin API.** `NativeSodium.cryptoPwhash` exists
  at the JNI layer (needed to derive the known-answer vector's key in
  `VaultCipherVectorTest`), but `VaultCipher` only ever takes an
  already-derived key. The RN app still does the real derivation for now;
  master-password unlock after a restart can route through the main RN
  app until native Argon2id (or a secure fallback) is built.
- **Encryption.** Only `crypto_aead_xchacha20poly1305_ietf_decrypt` is
  exposed as a product-facing path; no `_encrypt` binding yet (not needed
  until a save/migration path exists).
- **Android Keystore key wrapping / biometric `CryptoObject` unwrap.** A
  real `VaultKeyManager` (AES-GCM Keystore key wrapping the Argon2id
  vault key, biometric-gated) is the next milestone -- this module just
  needs to exist first so that piece has something to call.
- **Any change to `PasswordReader`/`PasscodesDatabase`, column-level
  encryption, or the Autofill service/unlock Activity.** Out of scope for
  this change entirely; "don't rewrite the existing Autofill or database
  architecture unnecessarily."
- **Plaintext-to-encrypted migration.** To be its own, separately
  reviewed, transactional change.
