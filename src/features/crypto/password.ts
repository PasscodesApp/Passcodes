/**
 * Stateless, password-based API: every call derives its own key (Argon2id) from
 * the password and a fresh random salt. Simple and self-contained, but each call
 * pays the full Argon2 cost. For many small items under one master password,
 * use deriveKey() instead.
 */
import { FORMAT_VERSION, KDF_ARGON2ID13, SALT_BYTES, type KdfParams } from './constants';
import {
  deriveKeyBytes,
  open,
  passwordToBytes,
  resolveKdfParams,
  seal,
  toPlaintextBytes,
} from './core';
import { base64Encode, utf8Decode } from './encoding';
import { encodeHeader, parsePayload } from './format';
import { getSodium, wipe } from './sodium';

export interface EncryptOptions {
  /** Override Argon2 cost (e.g. stronger settings for an exported backup file). */
  kdf?: Partial<KdfParams>;
}

/**
 * Encrypts text or bytes with a password.
 * Returns one self-describing base64 string (see FORMAT.md). Encrypting the same
 * input twice gives different output because salt and nonce are random.
 */
export async function encrypt(
  data: string | Uint8Array,
  password: string,
  options: EncryptOptions = {},
): Promise<string> {
  const plaintext = toPlaintextBytes(data);
  const passwordBytes = passwordToBytes(password);
  const params = resolveKdfParams(options.kdf);
  const sodium = await getSodium();

  const salt = sodium.randombytes_buf(SALT_BYTES);
  const key = await deriveKeyBytes(sodium, passwordBytes, salt, params);
  try {
    const headerBytes = encodeHeader({ version: FORMAT_VERSION, kdfId: KDF_ARGON2ID13, params, salt });
    return base64Encode(seal(sodium, key, headerBytes, plaintext));
  } finally {
    wipe(sodium, key);
    wipe(sodium, passwordBytes);
  }
}

/**
 * Decrypts a payload to raw bytes.
 * Throws DecryptionError for a wrong password or modified data, CryptoError for
 * a malformed payload.
 */
export async function decryptToBytes(payload: string, password: string): Promise<Uint8Array> {
  const parsed = parsePayload(payload); // cheap checks first, before the slow KDF
  const passwordBytes = passwordToBytes(password);
  const sodium = await getSodium();

  const key = await deriveKeyBytes(sodium, passwordBytes, parsed.header.salt, parsed.header.params);
  try {
    return open(sodium, key, parsed.headerBytes, parsed.nonce, parsed.ciphertext);
  } finally {
    wipe(sodium, key);
    wipe(sodium, passwordBytes);
  }
}

/** Decrypts a payload to text (UTF-8). Use decryptToBytes() for binary data. */
export async function decrypt(payload: string, password: string): Promise<string> {
  const bytes = await decryptToBytes(payload, password);
  try {
    return utf8Decode(bytes);
  } finally {
    wipe(await getSodium(), bytes);
  }
}
