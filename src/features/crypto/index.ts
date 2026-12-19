/**
 * Encryption feature module: password-based encryption with
 * Argon2id (key derivation) + XChaCha20-Poly1305 (authenticated encryption),
 * both from libsodium.
 *
 *   import { encrypt, decrypt } from '@/features/crypto';
 *   const payload = await encrypt('my secret', masterPassword);
 *   const text    = await decrypt(payload, masterPassword);
 *
 * Many items under one master password -> deriveKey() (see derivedKey.ts).
 */
export { encrypt, decrypt, decryptToBytes, type EncryptOptions } from './password';
export { deriveKey, readDescriptor, keyFromRawBytes, DerivedKey, type DeriveKeyOptions } from './derivedKey';
export { CryptoError, DecryptionError, type CryptoErrorCode } from './errors';
export { DEFAULT_KDF_PARAMS, KDF_LIMITS, FORMAT_VERSION, type KdfParams } from './constants';
export { runCryptoSelfTest, type SelfTestResult } from './selfTest';
export { sha256Hex } from './hash';
export { randomInt, randomReady } from './random';
export { getSodiumSync } from './sodium';
