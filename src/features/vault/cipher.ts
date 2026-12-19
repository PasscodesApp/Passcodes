/**
 * Encrypt/decrypt-if-enabled helpers for `PasswordRepository`. Only
 * `username`, `password` and `notes` are ever touched -- `domain`, `url`,
 * `applicationIds` and `categoryId` stay as-is so search and Autofill
 * matching on them keeps working (BR-PW-07, BR-AF-xx). See
 * `BUSINESS_RULES.md` for which rule this backs.
 *
 * Every function here is a no-op passthrough when encryption is off, so
 * `PasswordRepository` can call these unconditionally without an
 * `if (isEncryptionEnabled())` at every call site.
 *
 * Never log a field value, encrypted or not, anywhere in this file.
 */
import { CryptoError, getSodiumSync, keyFromRawBytes } from "@/features/crypto";
import { base64Decode } from "@/features/crypto/encoding";
import { getEncryptionDescriptor, isEncryptionEnabled } from "@/features/settings-store";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { vaultSession } from "./sessionController";

/**
 * Thrown when encryption is on but no usable vault key is available right
 * now. This is genuinely reachable: the shared native vault-key cache
 * (`modules/passcodes-native-crypto`) has a TTL, and this file asks it
 * fresh on every call rather than holding a key of its own -- so this can
 * fire mid-session, not just at a cold launch. Whichever call site raises
 * it has already called `vaultSession.setUnlocked(false)` first, so the
 * app re-shows `VaultUnlockScreen` immediately rather than leaving the
 * caller's screen as if nothing happened.
 */
export class VaultLockedError extends Error {
  constructor() {
    super(
      "Encryption is on, but no vault key is available right now (the " +
        "cache may have expired). The vault needs to be unlocked again.",
    );
    this.name = "VaultLockedError";
  }
}

/**
 * Asks `modules/passcodes-native-crypto`'s shared cache for the raw vault
 * key, fresh, every call -- this file never holds one of its own (see
 * `features/vault/sessionController.ts`). Returns an ephemeral `DerivedKey`
 * built straight from those raw bytes (no Argon2id cost); callers must
 * `destroy()` it once done, same as any other `DerivedKey`.
 *
 * Exported (not just used internally) for the one other place in this
 * feature that needs a real `DerivedKey` to do its own bulk
 * encrypt/decrypt loop: `migration.ts`'s `disableEncryption`, which
 * decrypts every row back to plain text.
 */
export function currentVaultKeyOrThrow() {
  const rawBase64 = PasscodesNativeCryptoModule.getCachedVaultKey();
  if (rawBase64 === null) {
    // Relock the UI right away rather than waiting for the next periodic
    // check in useVaultSession.ts -- whatever screen called this should
    // see VaultUnlockScreen on its very next render.
    vaultSession.setUnlocked(false);
    throw new VaultLockedError();
  }

  const descriptor = getEncryptionDescriptor();
  if (descriptor === null) {
    // Shouldn't happen: a cached key implies encryption was turned on,
    // which always records a descriptor alongside it. Defensive only.
    throw new CryptoError("INVALID_INPUT", "No encryption descriptor is recorded.");
  }

  return keyFromRawBytes(getSodiumSync(), base64Decode(rawBase64), descriptor);
}

interface RequiredFields {
  username: string;
  password: string;
  notes: string | null;
}

/** For rows already in the database: `notes` is always present (`string | null`), never omitted. */
export function decryptPasswordRow<T extends RequiredFields>(row: T): T {
  if (!isEncryptionEnabled()) {
    return row;
  }
  const key = currentVaultKeyOrThrow();
  try {
    return {
      ...row,
      username: key.decrypt(row.username),
      password: key.decrypt(row.password),
      notes: row.notes === null ? null : key.decrypt(row.notes),
    };
  } finally {
    key.destroy();
  }
}

/** Inverse of {@link decryptPasswordRow} -- used by `importMany`, where `notes` is always present too. */
export function encryptPasswordFields<T extends RequiredFields>(fields: T): T {
  if (!isEncryptionEnabled()) {
    return fields;
  }
  const key = currentVaultKeyOrThrow();
  try {
    return {
      ...fields,
      username: key.encrypt(fields.username),
      password: key.encrypt(fields.password),
      notes: fields.notes === null ? null : key.encrypt(fields.notes),
    };
  } finally {
    key.destroy();
  }
}

interface NewPasswordFields {
  username: string;
  password: string;
  notes?: string | null;
}

/**
 * For `PasswordRepository.create`'s input, where `notes` may be entirely
 * omitted (not the same as `null`) -- only ever set on the result when it
 * was present on `input`, so an omitted `notes` stays omitted.
 */
export function encryptNewPasswordFields(input: NewPasswordFields): NewPasswordFields {
  if (!isEncryptionEnabled()) {
    return input;
  }
  const key = currentVaultKeyOrThrow();
  try {
    const result: NewPasswordFields = {
      username: key.encrypt(input.username),
      password: key.encrypt(input.password),
    };
    if (input.notes !== undefined) {
      result.notes = input.notes === null ? null : key.encrypt(input.notes);
    }
    return result;
  } finally {
    key.destroy();
  }
}

interface PasswordFieldsPatch {
  username?: string;
  password?: string;
  notes?: string | null;
}

/** For `PasswordRepository.update`'s input: each field is encrypted only if it was included in the patch. */
export function encryptPasswordFieldsPatch(input: PasswordFieldsPatch): PasswordFieldsPatch {
  if (!isEncryptionEnabled()) {
    return input;
  }
  const key = currentVaultKeyOrThrow();
  try {
    const result: PasswordFieldsPatch = {};
    if (input.username !== undefined) {
      result.username = key.encrypt(input.username);
    }
    if (input.password !== undefined) {
      result.password = key.encrypt(input.password);
    }
    if (input.notes !== undefined) {
      result.notes = input.notes === null ? null : key.encrypt(input.notes);
    }
    return result;
  } finally {
    key.destroy();
  }
}
