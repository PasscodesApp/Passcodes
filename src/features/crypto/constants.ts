/**
 * Algorithm and wire-format constants.
 *
 * Changing any value that affects the bytes of a payload requires a new
 * FORMAT_VERSION, so old data stays readable. See FORMAT.md.
 */

/**
 * Payload format version (first byte of every payload).
 *
 * 2: the header is encrypted as a prefix of the plaintext and checked back
 * on decrypt, instead of being passed as the AEAD "additional data"
 * parameter (version 1, never shipped to a real device: react-native-libsodium
 * only accepts a string there, not raw bytes). See FORMAT.md and
 * `core.ts`'s `sealWithNonce`/`open`.
 */
export const FORMAT_VERSION = 2;

/** KDF identifier stored in the header: 1 = Argon2id v1.3 (libsodium crypto_pwhash). */
export const KDF_ARGON2ID13 = 1;

export const SALT_BYTES = 16;
/** XChaCha20-Poly1305 uses a 192-bit nonce, so random nonces are safe. */
export const NONCE_BYTES = 24;
export const KEY_BYTES = 32;
/** Poly1305 authentication tag appended to the ciphertext. */
export const TAG_BYTES = 16;

/** version(1) + kdfId(1) + opsLimit(4) + memLimitKiB(4) + salt(16) */
export const HEADER_BYTES = 26;
/** Ciphertext holds the header again (checked on decrypt) plus the tag, at minimum. */
export const MIN_PAYLOAD_BYTES = HEADER_BYTES + NONCE_BYTES + HEADER_BYTES + TAG_BYTES;

export interface KdfParams {
  /** Argon2 passes over memory (libsodium "opslimit"). */
  opsLimit: number;
  /** Argon2 memory cost in KiB (libsodium "memlimit" / 1024). */
  memLimitKiB: number;
}

/**
 * Default cost: 64 MiB, 3 passes, 1 lane. This is above the OWASP minimum
 * (19 MiB, 2 passes) and should take well under a second on mid-range phones.
 * Measure on a real device with runCryptoSelfTest().
 */
export const DEFAULT_KDF_PARAMS: Readonly<KdfParams> = {
  opsLimit: 3,
  memLimitKiB: 64 * 1024,
};

/**
 * Accepted range for parameters read from a payload.
 * - The floor stops a tampered file from silently weakening the KDF.
 * - The ceiling stops a hostile file from making the app allocate gigabytes.
 */
export const KDF_LIMITS = {
  minOpsLimit: 2,
  maxOpsLimit: 8,
  minMemLimitKiB: 19 * 1024,
  maxMemLimitKiB: 128 * 1024,
} as const;
