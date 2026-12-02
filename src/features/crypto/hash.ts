/**
 * SHA-256 for non-secret damage detection (for example, import/export checksums).
 * This is deliberately separate from the encryption primitives in core.ts.
 *
 * react-native-libsodium does not expose crypto_hash_sha256, so use the
 * platform-independent @noble/hashes implementation instead.
 */
import { sha256 } from "@noble/hashes/sha2.js";

const HEX = "0123456789abcdef";

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] as number;
    out += HEX.charAt(byte >> 4) + HEX.charAt(byte & 0xf);
  }
  return out;
}

/** SHA-256 of `bytes`, as 64 lowercase hex characters. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return toHex(sha256(bytes));
}
