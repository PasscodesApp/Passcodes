/**
 * Payload layout (all integers big-endian). Full spec: FORMAT.md
 *
 *   offset    size  field
 *        0       1  format version            (2)
 *        1       1  KDF id                    (1 = Argon2id v1.3)
 *        2       4  opsLimit                  (Argon2 passes)
 *        6       4  memLimitKiB               (Argon2 memory in KiB)
 *       10      16  salt
 *       26      24  nonce                     (XChaCha20-Poly1305)
 *       50  26+n+16 ciphertext of (header || plaintext), + Poly1305 tag
 *
 * Bytes 0..25 (the "header") are stored once in clear here, and are bound to
 * the ciphertext by being encrypted again as its first 26 bytes: decrypting
 * and checking that prefix matches is what makes changing the version, KDF
 * settings or salt fail decryption (see `core.ts`'s `sealWithNonce`/`open`).
 * Not AEAD associated data: react-native-libsodium only accepts a string
 * there, not raw bytes.
 */
import {
  FORMAT_VERSION,
  HEADER_BYTES,
  KDF_ARGON2ID13,
  KDF_LIMITS,
  MIN_PAYLOAD_BYTES,
  NONCE_BYTES,
  SALT_BYTES,
  type KdfParams,
} from './constants';
import { base64Decode } from './encoding';
import { CryptoError } from './errors';

export interface PayloadHeader {
  version: number;
  kdfId: number;
  params: KdfParams;
  salt: Uint8Array;
}

export interface ParsedPayload {
  header: PayloadHeader;
  /** The first HEADER_BYTES bytes exactly as stored (the AEAD associated data). */
  headerBytes: Uint8Array;
  nonce: Uint8Array;
  /** Ciphertext with the 16-byte tag appended. */
  ciphertext: Uint8Array;
}

export function assertSafeKdfParams(params: KdfParams): void {
  const { opsLimit, memLimitKiB } = params;
  if (
    !Number.isInteger(opsLimit) ||
    !Number.isInteger(memLimitKiB) ||
    opsLimit < KDF_LIMITS.minOpsLimit ||
    opsLimit > KDF_LIMITS.maxOpsLimit ||
    memLimitKiB < KDF_LIMITS.minMemLimitKiB ||
    memLimitKiB > KDF_LIMITS.maxMemLimitKiB
  ) {
    throw new CryptoError(
      'UNSAFE_KDF_PARAMS',
      `Argon2 parameters out of range (opsLimit ${KDF_LIMITS.minOpsLimit}-${KDF_LIMITS.maxOpsLimit}, ` +
        `memLimitKiB ${KDF_LIMITS.minMemLimitKiB}-${KDF_LIMITS.maxMemLimitKiB}).`,
    );
  }
}

export function encodeHeader(header: PayloadHeader): Uint8Array {
  const out = new Uint8Array(HEADER_BYTES);
  const view = new DataView(out.buffer);
  out[0] = header.version;
  out[1] = header.kdfId;
  view.setUint32(2, header.params.opsLimit, false);
  view.setUint32(6, header.params.memLimitKiB, false);
  out.set(header.salt, 10);
  return out;
}

export function decodeHeader(bytes: Uint8Array): PayloadHeader {
  if (bytes.length < HEADER_BYTES) {
    throw new CryptoError('INVALID_PAYLOAD', 'Payload header is truncated.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = bytes[0] as number;
  const kdfId = bytes[1] as number;
  if (version !== FORMAT_VERSION) {
    throw new CryptoError('UNSUPPORTED_VERSION', `Unsupported payload version ${version}.`);
  }
  if (kdfId !== KDF_ARGON2ID13) {
    throw new CryptoError('UNSUPPORTED_VERSION', `Unsupported KDF id ${kdfId}.`);
  }
  const params: KdfParams = {
    opsLimit: view.getUint32(2, false),
    memLimitKiB: view.getUint32(6, false),
  };
  assertSafeKdfParams(params);
  return { version, kdfId, params, salt: bytes.slice(10, 10 + SALT_BYTES) };
}

/** Decodes base64 text into its header, nonce and ciphertext. Does no cryptography. */
export function parsePayload(text: unknown): ParsedPayload {
  if (typeof text !== 'string') {
    throw new CryptoError('INVALID_INPUT', 'Payload must be a string.');
  }
  const bytes = base64Decode(text.trim());
  if (bytes.length < MIN_PAYLOAD_BYTES) {
    throw new CryptoError('INVALID_PAYLOAD', 'Payload is too short.');
  }
  return {
    header: decodeHeader(bytes),
    headerBytes: bytes.subarray(0, HEADER_BYTES),
    nonce: bytes.subarray(HEADER_BYTES, HEADER_BYTES + NONCE_BYTES),
    ciphertext: bytes.subarray(HEADER_BYTES + NONCE_BYTES),
  };
}
