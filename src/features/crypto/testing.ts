/**
 * TEST-ONLY helpers. Not exported from index.ts; never import this from app code.
 *
 * Normal encryption always uses a random salt and nonce. Reusing a nonce with the
 * same key breaks the security of the cipher, so the fixed-nonce variant exists
 * only to prove, byte for byte, that two implementations (TypeScript, Kotlin)
 * follow the same format.
 */
import { FORMAT_VERSION, KDF_ARGON2ID13, NONCE_BYTES, SALT_BYTES, type KdfParams } from './constants';
import { deriveKeyBytes, passwordToBytes, resolveKdfParams, sealWithNonce, toPlaintextBytes } from './core';
import { base64Encode } from './encoding';
import { CryptoError } from './errors';
import { encodeHeader } from './format';
import { getSodium, wipe } from './sodium';

export async function encryptWithFixedSaltAndNonce(
  data: string | Uint8Array,
  password: string,
  salt: Uint8Array,
  nonce: Uint8Array,
  kdf?: Partial<KdfParams>,
): Promise<string> {
  if (salt.length !== SALT_BYTES || nonce.length !== NONCE_BYTES) {
    throw new CryptoError('INVALID_INPUT', `Salt must be ${SALT_BYTES} bytes and nonce ${NONCE_BYTES} bytes.`);
  }
  const sodium = await getSodium();
  const params = resolveKdfParams(kdf);
  const passwordBytes = passwordToBytes(password);
  const key = await deriveKeyBytes(sodium, passwordBytes, salt, params);
  try {
    const headerBytes = encodeHeader({ version: FORMAT_VERSION, kdfId: KDF_ARGON2ID13, params, salt });
    return base64Encode(sealWithNonce(sodium, key, headerBytes, nonce, toPlaintextBytes(data)));
  } finally {
    wipe(sodium, key);
    wipe(sodium, passwordBytes);
  }
}
