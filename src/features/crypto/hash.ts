/**
 * Plain SHA-256, for damage detection only (never for secrets: that's
 * `deriveKey` + XChaCha20-Poly1305). Kept out of `core.ts` because it has
 * nothing to do with encryption; this is the only other file that touches
 * the libsodium binding's hashing function.
 */
import { CryptoError } from './errors';
import { getSodium } from './sodium';

const HEX = '0123456789abcdef';

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] as number;
    out += HEX.charAt(byte >> 4) + HEX.charAt(byte & 0xf);
  }
  return out;
}

/** SHA-256 of `bytes`, as 64 lowercase hex characters. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const sodium = await getSodium();
  if (typeof sodium.crypto_hash_sha256 !== 'function') {
    throw new CryptoError(
      'UNSUPPORTED_ENVIRONMENT',
      'libsodium binding is missing: crypto_hash_sha256',
    );
  }
  return toHex(sodium.crypto_hash_sha256(bytes));
}
