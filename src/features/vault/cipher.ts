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
import { isEncryptionEnabled } from "@/features/settings-store";

import { vaultSession } from "./sessionController";

/**
 * Thrown when encryption is on but the vault session has no key. Should
 * never actually happen in the app: `src/app/_layout.tsx` only renders
 * the rest of the app once the vault is unlocked (see
 * `VaultUnlockScreen`). A defensive check, not an expected code path.
 */
export class VaultLockedError extends Error {
  constructor() {
    super(
      "Encryption is on, but the vault isn't unlocked yet. This shouldn't " +
        "be reachable -- the app unlocks the vault before showing any screen " +
        "that can call this.",
    );
    this.name = "VaultLockedError";
  }
}

function unlockedKeyOrThrow() {
  const key = vaultSession.getKey();
  if (key === null) {
    throw new VaultLockedError();
  }
  return key;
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
  const key = unlockedKeyOrThrow();
  return {
    ...row,
    username: key.decrypt(row.username),
    password: key.decrypt(row.password),
    notes: row.notes === null ? null : key.decrypt(row.notes),
  };
}

/** Inverse of {@link decryptPasswordRow} -- used by `importMany`, where `notes` is always present too. */
export function encryptPasswordFields<T extends RequiredFields>(fields: T): T {
  if (!isEncryptionEnabled()) {
    return fields;
  }
  const key = unlockedKeyOrThrow();
  return {
    ...fields,
    username: key.encrypt(fields.username),
    password: key.encrypt(fields.password),
    notes: fields.notes === null ? null : key.encrypt(fields.notes),
  };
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
  const key = unlockedKeyOrThrow();
  const result: NewPasswordFields = {
    username: key.encrypt(input.username),
    password: key.encrypt(input.password),
  };
  if (input.notes !== undefined) {
    result.notes = input.notes === null ? null : key.encrypt(input.notes);
  }
  return result;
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
  const key = unlockedKeyOrThrow();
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
}
