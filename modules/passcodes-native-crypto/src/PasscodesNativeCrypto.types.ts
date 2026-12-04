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
   * Wraps `vaultKeyBase64` (32 raw bytes, base64) with a biometric-gated
   * Android Keystore AES-256-GCM key and persists only the wrapped bytes
   * + IV — never the raw key. Shows a biometric prompt immediately (the
   * Keystore key requires fresh authentication for every use, including
   * this one).
   *
   * Call this right after the user unlocks with their master password, if
   * they opt in to biometric Autofill unlock.
   *
   * Rejects with: ERR_INVALID_INPUT, ERR_NO_ACTIVITY,
   * ERR_BIOMETRIC_UNAVAILABLE (nothing enrolled), ERR_BIOMETRIC_FAILED
   * (cancelled/lockout/etc.), ERR_KEY_INVALIDATED (an existing Keystore
   * key was invalidated — already revoked automatically; just call this
   * again), or ERR_UNEXPECTED.
   */
  storeVaultKey(vaultKeyBase64: string): Promise<void>;

  /**
   * Shows a biometric prompt and, on success, resolves the raw vault key
   * (base64) that was previously stored with storeVaultKey().
   *
   * For testing / RN-side use only — NOT the production Autofill decrypt
   * path, which stays native-to-native and never sends the key over this
   * bridge. Same rejection codes as storeVaultKey(), plus
   * ERR_NO_VAULT_KEY_STORED.
   */
  unlockVaultKey(): Promise<string>;

  /**
   * One call exercising the whole chain: biometric unwrap of the stored
   * vault key, then decrypting `payloadBase64` with it. The most direct
   * way to prove "the Keystore-wrapped key actually decrypts a real
   * payload" without handling the raw key in JS at all.
   *
   * Same rejection codes as unlockVaultKey(), plus decrypt()'s codes.
   */
  decryptWithStoredKey(payloadBase64: string): Promise<string>;
}
