/** Resolved by unlockVaultKey() — see its doc comment. */
export interface UnlockedVaultKey {
  vaultKeyBase64: string;
  descriptorBase64: string;
}

export interface PasscodesNativeCryptoModuleInterface {
  /**
   * Confirms the native library loads and libsodium initializes on this
   * build/device/ABI. Mirrors `features/crypto/selfTest.ts`'s intent, but
   * only checks availability — it does not run a known-answer check.
   */
  isAvailable(): boolean;

  /** Whether a vault key has been wrapped and persisted (see storeVaultKey). */
  isVaultKeyStored(): boolean;

  /**
   * Whether this device could show a biometric prompt right now at all --
   * hardware present AND something enrolled (BIOMETRIC_STRONG only, same
   * class storeVaultKey/unlockVaultKey require). Synchronous, needs no
   * Activity, and never touches a stored key, so callers can check this
   * before offering a biometric-unlock toggle rather than letting the
   * user turn it on and only finding out via an
   * ERR_BIOMETRIC_UNAVAILABLE rejection afterwards. Always `false` off
   * Android.
   */
  isBiometricHardwareAvailable(): boolean;

  /**
   * Mirrors the JS-side "is field-level encryption on" setting
   * (`features/settings-store`) into native storage, so the Autofill
   * path can check it without any dependency on expo-sqlite/kv-store's
   * storage layout. Independent of `isVaultKeyStored()` -- a user can
   * turn encryption on before ever opting in to biometric Autofill
   * unlock, and revoking that opt-in later must not look like
   * encryption itself turned off.
   *
   * Call right after `features/settings-store`'s `setEncryptionState(...)`
   * has already succeeded (see `features/vault/migration.ts`).
   * `descriptorBase64` is `DerivedKey.descriptor`; pass `null` when
   * disabling encryption (nothing left to describe).
   */
  setEncryptionEnabled(enabled: boolean, descriptorBase64: string | null): void;

  /**
   * Warms the single native, in-memory vault-key cache shared by the main
   * app and Autofill with an already-derived raw vault key (base64), for
   * as long as `getVaultKeyCacheTtlMinutes()` currently says (native owns
   * the TTL -- there is no per-call override). Call right after this
   * vault session obtains a live key (unlock, or right after turning
   * encryption on). Never persisted; lost on process death same as this
   * JS session's own key.
   */
  cacheVaultKey(vaultKeyBase64: string): void;

  /**
   * Returns the currently cached raw vault key (base64), or `null` if
   * nothing is cached right now (expired, cleared, or never set -- a
   * fresh unlock is needed, not a guess). The JS side no longer holds
   * the vault key itself between uses; it asks here instead, every time
   * it needs to decrypt something.
   */
  getCachedVaultKey(): string | null;

  /**
   * Counterpart to `cacheVaultKey`. Call wherever this vault session
   * itself is cleared (lock, background timeout, turning encryption
   * off) so Autofill stops being able to decrypt the instant the main
   * app considers itself locked.
   */
  clearVaultKeyCache(): void;

  /**
   * The one TTL (in minutes) governing the shared vault-key cache above,
   * for both the main app and Autofill -- always one of 2, 5, 10, or 15
   * (default 10). A settings screen reads this to show the current
   * choice.
   */
  getVaultKeyCacheTtlMinutes(): number;

  /**
   * Sets the shared vault-key cache TTL. Throws synchronously if
   * `minutes` isn't one of 2, 5, 10, or 15.
   */
  setVaultKeyCacheTtlMinutes(minutes: number): void;

  /**
   * Deletes the persisted wrapped vault key AND the underlying Android
   * Keystore key. After this, isVaultKeyStored() is false and
   * unlockVaultKey()/decryptWithStoredKey() will reject with
   * ERR_NO_VAULT_KEY_STORED until storeVaultKey() is called again.
   *
   * Call this when the user turns biometric unlock off, or after an
   * ERR_KEY_INVALIDATED rejection (the stored key can no longer be used —
   * e.g. a new fingerprint was enrolled, or the screen lock was removed).
   */
  revokeVaultKey(): void;

  /**
   * Decrypts a Passcodes V2 payload (base64, as produced by
   * `features/crypto`'s `encrypt()`) given an EXPLICIT 32-byte vault key
   * (base64) — no Keystore, no storage, no biometric prompt involved.
   *
   * This is the direct cross-platform test entry point: encrypt something
   * with `features/crypto` (or use `features/crypto/vectors.ts`'s
   * VECTOR), pass the same key here, and confirm the plaintext matches.
   *
   * Rejects with one of: ERR_INVALID_INPUT, ERR_INVALID_PAYLOAD,
   * ERR_UNSUPPORTED_VERSION, ERR_UNSAFE_KDF_PARAMS, ERR_DECRYPTION_FAILED
   * (wrong key or tampered data — deliberately not distinguished further).
   */
  decrypt(payloadBase64: string, vaultKeyBase64: string): Promise<string>;

  /**
   * Encrypts `plaintextUtf8` into a new Passcodes V2 payload (base64)
   * given an EXPLICIT 32-byte vault key (base64) and its descriptor — no
   * Keystore, no storage, no biometric prompt involved. `descriptorBase64`
   * is `DerivedKey.descriptor` from `features/crypto` and must describe
   * the same salt/KDF settings `vaultKeyBase64` was derived with.
   *
   * Cross-platform test entry point mirroring decrypt(): encrypt here,
   * decrypt with `features/crypto`'s `open()` (or the reverse), and
   * confirm the plaintext round-trips.
   *
   * Rejects with the same codes as decrypt().
   */
  encrypt(
    plaintextUtf8: string,
    vaultKeyBase64: string,
    descriptorBase64: string,
  ): Promise<string>;

  /**
   * Wraps `vaultKeyBase64` (32 raw bytes, base64) with a biometric-gated
   * Android Keystore AES-256-GCM key and persists the wrapped bytes + IV
   * + `descriptorBase64` — never the raw key. Shows a biometric prompt
   * immediately (the Keystore key requires fresh authentication for every
   * use, including this one).
   *
   * Overwrites whatever was previously stored, if anything — there is no
   * separate "update" call; call this again (e.g. after a master password
   * change) and the old wrapped key/descriptor are simply replaced.
   *
   * Call this right after the user unlocks with their master password, if
   * they opt in to biometric Autofill unlock. `descriptorBase64` is
   * `DerivedKey.descriptor` and is what lets `encryptWithStoredKey`/
   * Autosave later encrypt with the same salt/KDF settings without the RN
   * side supplying them again.
   *
   * Rejects with: ERR_INVALID_INPUT, ERR_NO_ACTIVITY,
   * ERR_BIOMETRIC_UNAVAILABLE (nothing enrolled), ERR_BIOMETRIC_FAILED
   * (cancelled/lockout/etc.), ERR_KEY_INVALIDATED (an existing Keystore
   * key was invalidated — already revoked automatically; just call this
   * again), or ERR_UNEXPECTED.
   */
  storeVaultKey(vaultKeyBase64: string, descriptorBase64: string): Promise<void>;

  /**
   * Shows a biometric prompt and, on success, resolves the raw vault key
   * and its descriptor (both base64) that were previously stored with
   * storeVaultKey().
   *
   * For testing / RN-side use only — NOT the production Autofill/Autosave
   * path, which stays native-to-native and never sends the key over this
   * bridge. Same rejection codes as storeVaultKey(), plus
   * ERR_NO_VAULT_KEY_STORED.
   */
  unlockVaultKey(): Promise<UnlockedVaultKey>;

  /**
   * One call exercising the whole chain: biometric unwrap of the stored
   * vault key, then decrypting `payloadBase64` with it. The most direct
   * way to prove "Autofill's decrypt path actually works on this device"
   * without handling the raw key in JS at all.
   *
   * Same rejection codes as unlockVaultKey(), plus decrypt()'s codes.
   */
  decryptWithStoredKey(payloadBase64: string): Promise<string>;

  /**
   * The encrypt counterpart to decryptWithStoredKey(): biometric unwrap of
   * the stored vault key and descriptor, then encrypting `plaintextUtf8`
   * with them. Proves "Autosave's encrypt path actually works on this
   * device" without handling the raw key in JS at all.
   *
   * Same rejection codes as unlockVaultKey(), plus encrypt()'s codes.
   */
  encryptWithStoredKey(plaintextUtf8: string): Promise<string>;
}
