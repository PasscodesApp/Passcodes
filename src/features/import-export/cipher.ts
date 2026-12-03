/**
 * Builds the `BackupCipher` the encrypted backup uses, on top of
 * `features/crypto` (Argon2id + XChaCha20-Poly1305).
 *
 * One Argon2 run per call: the key is derived once and used for both the
 * checksum and the data, then wiped. SHA-256 is passed in (see `runtime.ts`)
 * so this file does not pick a hashing library.
 *
 * Never log passwords, keys or decrypted text here.
 */

import { DecryptionError, deriveKey, readDescriptor } from "@/features/crypto";

import { ENCRYPTION_CHECKSUM_TEXT } from "./formats/passcodesEncrypted";
import type { BackupCipher } from "./types";

export function createBackupCipher(
  sha256Hex: (bytes: Uint8Array) => Promise<string>,
): BackupCipher {
  return {
    sha256Hex,

    async seal(password, json) {
      const key = await deriveKey(password);

      try {
        return {
          checksum: key.encrypt(ENCRYPTION_CHECKSUM_TEXT),
          body: key.encrypt(json),
        };
      } finally {
        key.destroy();
      }
    },

    async unlock(password, checksum, body) {
      // Same salt and Argon2 settings as the file: its checksum says which.
      const key = await deriveKey(password, {
        descriptor: readDescriptor(checksum),
      });

      try {
        let known: string;

        try {
          known = key.decrypt(checksum);
        } catch (error) {
          if (error instanceof DecryptionError) {
            return { ok: false, reason: "wrong-password" };
          }

          throw error;
        }

        if (known !== ENCRYPTION_CHECKSUM_TEXT) {
          return { ok: false, reason: "wrong-password" };
        }

        try {
          return { ok: true, json: key.decrypt(body) };
        } catch (error) {
          if (error instanceof DecryptionError) {
            return { ok: false, reason: "data-tampered" };
          }

          throw error;
        }
      } finally {
        key.destroy();
      }
    },
  };
}
