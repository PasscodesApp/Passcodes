/** Minimum length for the master password, same reasoning as the encrypted backup's (`MIN_BACKUP_PASSWORD_LENGTH`): short enough to remember, long enough that an offline attack on a stolen device isn't trivial. */
export const MIN_MASTER_PASSWORD_LENGTH = 8;

/**
 * Fixed plaintext encrypted with the vault key and stored (as ciphertext)
 * in settings-store. Decrypting it back to this exact string with a
 * freshly-typed password proves the password is right -- or wrong --
 * before anything real (an actual password/note) is touched. Same idea
 * as `features/import-export/formats/passcodesEncrypted.ts`'s
 * `ENCRYPTION_CHECKSUM_TEXT`, kept as its own constant so the two
 * features don't depend on each other over an implementation detail.
 */
export const VAULT_CHECKSUM_TEXT = "passcodes-vault-checksum-v1";

/**
 * How long `modules/passcodes-native-crypto`'s in-memory
 * VaultKeyCache (native, Android only) stays warmed after
 * `cacheVaultKeyForAutofill()` is called, before Autofill needs a fresh
 * biometric unlock to use it again. This is independent of this JS vault
 * session itself, which has no inactivity timeout of its own today --
 * it stays unlocked until `lockVault()`/app process death. Deliberately
 * finite rather than "forever": the native cache holds a raw key outside
 * the Keystore's own per-use authentication, so it shouldn't outlive a
 * reasonable "still probably the same user" window.
 */
export const AUTOFILL_KEY_CACHE_TTL_MILLIS = 15 * 60 * 1000;
