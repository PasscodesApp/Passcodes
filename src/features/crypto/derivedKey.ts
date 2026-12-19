/**
 * Session API for the master-password vault: pay the Argon2 cost ONCE at unlock,
 * then encrypt/decrypt many items quickly with the same key held in memory.
 *
 * Every payload is still the same self-describing format as encrypt() produces
 * (header + fresh random nonce per item), so a payload made by DerivedKey can be
 * opened with decrypt(payload, password) and vice versa. Only the key is reused;
 * nonces are never reused.
 */
import { FORMAT_VERSION, HEADER_BYTES, KDF_ARGON2ID13, SALT_BYTES, type KdfParams } from './constants';
import {
  deriveKeyBytes,
  open,
  passwordToBytes,
  resolveKdfParams,
  seal,
  toPlaintextBytes,
} from './core';
import { base64Decode, base64Encode, bytesEqual, utf8Decode } from './encoding';
import { CryptoError, DecryptionError } from './errors';
import { decodeHeader, encodeHeader, parsePayload, type PayloadHeader } from './format';
import { getSodium, wipe, type Sodium } from './sodium';

export interface DeriveKeyOptions {
  /** Cost for a NEW key. Cannot be combined with `descriptor`. */
  kdf?: Partial<KdfParams>;
  /**
   * Re-derive an EXISTING key: pass the descriptor saved when the key was created
   * (or read from any stored payload with readDescriptor()).
   */
  descriptor?: string;
}

export class DerivedKey {
  /**
   * Public, non-secret text (salt + KDF settings). Store it next to your data so
   * the same key can be re-derived from the master password after a restart.
   */
  readonly descriptor: string;

  private key: Uint8Array | null;
  private readonly sodium: Sodium;
  private readonly headerBytes: Uint8Array;

  /** @internal use deriveKey() */
  constructor(sodium: Sodium, key: Uint8Array, header: PayloadHeader) {
    this.sodium = sodium;
    this.key = key;
    this.headerBytes = encodeHeader(header);
    this.descriptor = base64Encode(this.headerBytes);
  }

  get isDestroyed(): boolean {
    return this.key === null;
  }

  private requireKey(): Uint8Array {
    if (this.key === null) {
      throw new CryptoError('INVALID_INPUT', 'This key was destroyed (vault locked).');
    }
    return this.key;
  }

  /** Encrypts text or bytes. Fast: no key derivation. */
  encrypt(data: string | Uint8Array): string {
    const key = this.requireKey();
    return base64Encode(seal(this.sodium, key, this.headerBytes, toPlaintextBytes(data)));
  }

  decryptToBytes(payload: string): Uint8Array {
    const key = this.requireKey();
    const parsed = parsePayload(payload);
    if (!bytesEqual(parsed.headerBytes, this.headerBytes)) {
      // Made with a different salt/settings, so this key cannot open it.
      throw new DecryptionError();
    }
    return open(this.sodium, key, parsed.headerBytes, parsed.nonce, parsed.ciphertext);
  }

  decrypt(payload: string): string {
    const bytes = this.decryptToBytes(payload);
    try {
      return utf8Decode(bytes);
    } finally {
      wipe(this.sodium, bytes);
    }
  }

  /**
   * Exports the raw derived key as base64. The ONLY intended use is handing
   * it to `modules/passcodes-native-crypto`'s `storeVaultKey()` bridge
   * function, so the Android Autofill path can wrap it with the device's
   * Keystore for biometric unlock. Treat the return value exactly like the
   * master password itself: never log it, persist it anywhere else (it must
   * never reach SQLite or any JS-side storage), or send it off-device.
   */
  exportKeyBase64(): string {
    return base64Encode(this.requireKey());
  }

  /** Wipes the key from memory. Call when the vault locks. Safe to call twice. */
  destroy(): void {
    if (this.key !== null) {
      wipe(this.sodium, this.key);
      this.key = null;
    }
  }
}

/**
 * Derives a key from the master password (slow, ~one Argon2 run).
 * - New vault:      deriveKey(password)                       -> save key.descriptor
 * - Unlock later:   deriveKey(password, { descriptor })       -> same key again
 */
export async function deriveKey(password: string, options: DeriveKeyOptions = {}): Promise<DerivedKey> {
  const passwordBytes = passwordToBytes(password);
  const sodium = await getSodium();

  let header: PayloadHeader;
  if (options.descriptor !== undefined) {
    if (options.kdf !== undefined) {
      throw new CryptoError('INVALID_INPUT', 'Pass either `descriptor` or `kdf`, not both.');
    }
    const bytes = base64Decode(options.descriptor.trim());
    if (bytes.length !== HEADER_BYTES) {
      throw new CryptoError('INVALID_INPUT', 'Key descriptor has the wrong length.');
    }
    header = decodeHeader(bytes);
  } else {
    header = {
      version: FORMAT_VERSION,
      kdfId: KDF_ARGON2ID13,
      params: resolveKdfParams(options.kdf),
      salt: sodium.randombytes_buf(SALT_BYTES),
    };
  }

  try {
    const key = await deriveKeyBytes(sodium, passwordBytes, header.salt, header.params);
    return new DerivedKey(sodium, key, header);
  } finally {
    wipe(sodium, passwordBytes);
  }
}

/** Extracts the descriptor from a stored payload so the key can be re-derived at unlock. */
export function readDescriptor(payload: string): string {
  return base64Encode(parsePayload(payload).headerBytes);
}

/**
 * Wraps an already-derived raw key (e.g. fetched fresh from
 * `modules/passcodes-native-crypto`'s shared vault-key cache) in a
 * `DerivedKey`, skipping Argon2id entirely -- the fast path for a key
 * that's already live somewhere, as opposed to `deriveKey()`, which pays
 * the full KDF cost from a password. Same descriptor validation as
 * `deriveKey({ descriptor })`.
 */
export function keyFromRawBytes(sodium: Sodium, rawKey: Uint8Array, descriptor: string): DerivedKey {
  const bytes = base64Decode(descriptor.trim());
  if (bytes.length !== HEADER_BYTES) {
    throw new CryptoError('INVALID_INPUT', 'Key descriptor has the wrong length.');
  }
  return new DerivedKey(sodium, rawKey, decodeHeader(bytes));
}
