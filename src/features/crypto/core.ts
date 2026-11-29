/**
 * Internal building blocks shared by the password API and the DerivedKey API.
 * Not exported from index.ts.
 */
import {
  DEFAULT_KDF_PARAMS,
  KEY_BYTES,
  NONCE_BYTES,
  type KdfParams,
} from './constants';
import { concatBytes, utf8Encode } from './encoding';
import { CryptoError, DecryptionError } from './errors';
import { assertSafeKdfParams } from './format';
import { argon2idAlgorithm, type Sodium } from './sodium';

/** Merges caller overrides with the defaults and range-checks the result. */
export function resolveKdfParams(overrides?: Partial<KdfParams>): KdfParams {
  const params: KdfParams = { ...DEFAULT_KDF_PARAMS, ...overrides };
  assertSafeKdfParams(params);
  return params;
}

/**
 * Password -> bytes. The password is normalised to Unicode NFKC first, so the
 * same typed password gives the same key on every platform and keyboard
 * (e.g. "é" typed as one character or as "e" + accent). Kotlin must do the same
 * with java.text.Normalizer.Form.NFKC.
 */
export function passwordToBytes(password: unknown): Uint8Array {
  if (typeof password !== 'string' || password.length === 0) {
    throw new CryptoError('INVALID_INPUT', 'Password must be a non-empty string.');
  }
  if (typeof password.normalize !== 'function') {
    throw new CryptoError(
      'UNSUPPORTED_ENVIRONMENT',
      'String.prototype.normalize is unavailable; cannot normalise the password safely.',
    );
  }
  return utf8Encode(password.normalize('NFKC'));
}

export function toPlaintextBytes(data: unknown): Uint8Array {
  if (typeof data === 'string') return utf8Encode(data);
  if (data instanceof Uint8Array) return data;
  throw new CryptoError('INVALID_INPUT', 'Data must be a string or a Uint8Array.');
}

/** Lets the UI paint (e.g. a spinner) before the blocking key derivation starts. */
function yieldToUi(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** Argon2id: password + salt -> 32-byte key. Slow and memory-hard on purpose. */
export async function deriveKeyBytes(
  sodium: Sodium,
  passwordBytes: Uint8Array,
  salt: Uint8Array,
  params: KdfParams,
): Promise<Uint8Array> {
  await yieldToUi();
  const key = sodium.crypto_pwhash(
    KEY_BYTES,
    passwordBytes,
    salt,
    params.opsLimit,
    params.memLimitKiB * 1024,
    argon2idAlgorithm(sodium),
  );
  if (key.length !== KEY_BYTES) {
    throw new CryptoError('UNSUPPORTED_ENVIRONMENT', 'Key derivation returned an unexpected length.');
  }
  return key;
}

/** Encrypts with an explicit nonce. Only called with a fresh random nonce, except from testing.ts. */
export function sealWithNonce(
  sodium: Sodium,
  key: Uint8Array,
  headerBytes: Uint8Array,
  nonce: Uint8Array,
  plaintext: Uint8Array,
): Uint8Array {
  const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    plaintext,
    headerBytes, // associated data: authenticates version, KDF settings and salt
    null,
    nonce,
    key,
  );
  return concatBytes(headerBytes, nonce, ciphertext);
}

/** Encrypts with a fresh random 192-bit nonce. */
export function seal(
  sodium: Sodium,
  key: Uint8Array,
  headerBytes: Uint8Array,
  plaintext: Uint8Array,
): Uint8Array {
  return sealWithNonce(sodium, key, headerBytes, sodium.randombytes_buf(NONCE_BYTES), plaintext);
}

/** Verifies and decrypts. Any failure becomes one generic DecryptionError. */
export function open(
  sodium: Sodium,
  key: Uint8Array,
  headerBytes: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
): Uint8Array {
  try {
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ciphertext, headerBytes, nonce, key);
  } catch {
    throw new DecryptionError();
  }
}
