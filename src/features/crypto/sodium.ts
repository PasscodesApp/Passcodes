/**
 * The ONLY file that touches the libsodium binding.
 *
 * Today it imports `react-native-libsodium` (same API as `libsodium-wrappers`).
 * For web later, this is the one place to switch to the sumo build
 * (react-native-libsodium's loadSumoVersion(), or libsodium-wrappers-sumo).
 */
import * as sodiumModule from 'react-native-libsodium';
import { CryptoError } from './errors';

/** The small slice of libsodium this module uses. */
export interface Sodium {
  ready: Promise<void>;
  crypto_pwhash_ALG_ARGON2ID13?: number;
  crypto_pwhash(
    keyLength: number,
    password: Uint8Array,
    salt: Uint8Array,
    opsLimit: number,
    memLimitBytes: number,
    algorithm: number,
  ): Uint8Array;
  crypto_aead_xchacha20poly1305_ietf_encrypt(
    message: Uint8Array,
    additionalData: string,
    secretNonce: Uint8Array | null,
    publicNonce: Uint8Array,
    key: Uint8Array,
  ): Uint8Array;
  crypto_aead_xchacha20poly1305_ietf_decrypt(
    secretNonce: Uint8Array | null,
    ciphertext: Uint8Array,
    additionalData: string,
    publicNonce: Uint8Array,
    key: Uint8Array,
  ): Uint8Array;
  randombytes_buf(length: number): Uint8Array;
  /** Unbiased random integer in [0, upperBound). Used for the password generator. */
  randombytes_uniform?(upperBound: number): number;
  /** Plain (unkeyed) SHA-256. Used for damage detection, never for secrets. */
  crypto_hash_sha256?(message: Uint8Array): Uint8Array;
  memzero?(bytes: Uint8Array): void;
}

const REQUIRED: ReadonlyArray<keyof Sodium> = [
  'crypto_pwhash',
  'crypto_aead_xchacha20poly1305_ietf_encrypt',
  'crypto_aead_xchacha20poly1305_ietf_decrypt',
  'randombytes_buf',
];

/** libsodium's crypto_pwhash_ALG_ARGON2ID13 value, used if the binding does not expose it. */
const ARGON2ID13_FALLBACK = 2;

let cached: Promise<Sodium> | undefined;
let resolved: Sodium | undefined;

/** Loads and initialises libsodium once. A failed load is retried on the next call. */
export function getSodium(): Promise<Sodium> {
  if (!cached) {
    cached = (async () => {
      const mod = sodiumModule as unknown as { default?: Sodium } & Sodium;
      const lib: Sodium = mod.default ?? mod;
      await lib.ready;
      const missing = REQUIRED.filter((name) => typeof lib[name] !== 'function');
      if (missing.length > 0) {
        throw new CryptoError(
          'UNSUPPORTED_ENVIRONMENT',
          `libsodium binding is missing: ${missing.join(', ')}`,
        );
      }
      resolved = lib;
      return lib;
    })().catch((error: unknown) => {
      cached = undefined;
      throw error;
    });
  }
  return cached;
}

/**
 * The already-loaded libsodium instance, for callers that can only work
 * synchronously (e.g. `features/vault/cipher.ts`'s per-call key fetch).
 * Safe to call once `getSodium()` has resolved at least once in this
 * process -- every decrypt/encrypt path that reaches this is downstream of
 * an `unlockVault()` call, which always awaits `getSodium()` first via
 * `deriveKey()`.
 *
 * @throws CryptoError('UNSUPPORTED_ENVIRONMENT') if libsodium hasn't
 * finished loading yet -- this would be a real bug (a decrypt reachable
 * before any unlock), not an expected runtime condition.
 */
export function getSodiumSync(): Sodium {
  if (!resolved) {
    throw new CryptoError('UNSUPPORTED_ENVIRONMENT', 'libsodium is not loaded yet.');
  }
  return resolved;
}

export function argon2idAlgorithm(sodium: Sodium): number {
  return sodium.crypto_pwhash_ALG_ARGON2ID13 ?? ARGON2ID13_FALLBACK;
}

/** Overwrites secret bytes in place (best effort: JS cannot wipe strings or copies). */
export function wipe(sodium: Sodium, bytes: Uint8Array): void {
  if (typeof sodium.memzero === 'function') {
    sodium.memzero(bytes);
  } else {
    bytes.fill(0);
  }
}
