/**
 * The "Apply settings" action behind the Encryption screen: turns
 * field-level encryption on (deriving a brand-new key and re-encrypting
 * every row) or off (decrypting every row back to plain text), then
 * updates the persisted settings -- in that order, so a failure midway
 * never leaves the settings saying something the data doesn't back up.
 *
 * `PasswordRepository.reencryptAll` does the actual read-every-row/
 * write-every-row work inside one database transaction: either every row
 * ends up in the new state, or (on any error) none of them do. This
 * function only decides what "new state" means for each row, and only
 * touches the settings once that whole transaction has already succeeded.
 *
 * Never log the password, a username, a password value or a note here.
 */
import { deriveKey } from "@/features/crypto";
import { setEncryptionState } from "@/features/settings-store";
import type { PasswordRepository } from "@/repositories/PasswordRepository";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { currentVaultKeyOrThrow } from "./cipher";
import { VAULT_CHECKSUM_TEXT } from "./constants";
import { vaultSession } from "./sessionController";
import { unlockVault } from "./vault";

type ReencryptableRepository = Pick<PasswordRepository, "reencryptAll">;

export type ApplyEncryptionSettingsOptions =
  | { enable: true; password: string }
  | { enable: false; password: string };

/**
 * @param isCurrentlyEnabled pass `isEncryptionEnabled()` (from
 *   `features/settings-store`) -- kept as a parameter rather than read
 *   internally so the Encryption screen can rely on the exact same value
 *   it already read to decide which form (on/off) to show.
 */
export async function applyEncryptionSettings(
  options: ApplyEncryptionSettingsOptions,
  repository: ReencryptableRepository,
  isCurrentlyEnabled: boolean,
): Promise<void> {
  if (options.enable === isCurrentlyEnabled) {
    // Defensive only -- the Encryption screen shouldn't be able to reach
    // this (it shows exactly one of "turn on" / "turn off" at a time).
    throw new Error(
      options.enable
        ? "Encryption is already on."
        : "Encryption is already off.",
    );
  }

  if (options.enable) {
    await enableEncryption(options.password, repository);
  } else {
    await disableEncryption(options.password, repository);
  }
}

async function enableEncryption(
  password: string,
  repository: ReencryptableRepository,
): Promise<void> {
  const key = await deriveKey(password);

  try {
    await repository.reencryptAll((row) => ({
      username: key.encrypt(row.username),
      password: key.encrypt(row.password),
      notes: row.notes === null ? null : key.encrypt(row.notes),
    }));
  } catch (error) {
    key.destroy();
    throw error;
  }

  // Only now, with every row actually re-encrypted, record it as on.
  setEncryptionState({
    enabled: true,
    descriptor: key.descriptor,
    checksum: key.encrypt(VAULT_CHECKSUM_TEXT),
  });

  // Mirror "encryption is on" into native storage so the Android Autofill
  // path can check it without any dependency on expo-sqlite/kv-store's
  // storage layout (no-op off Android), and warm its in-memory key cache
  // so Autofill -- and the main app itself, which no longer holds a key
  // of its own (see sessionController.ts) -- can decrypt right away
  // without a fresh prompt. Neither call shows a biometric prompt or
  // touches the Keystore -- that only happens if the user separately opts
  // in to biometric Autofill unlock (storeVaultKey(), from the Encryption
  // settings screen).
  PasscodesNativeCryptoModule.setEncryptionEnabled(true, key.descriptor);
  PasscodesNativeCryptoModule.cacheVaultKey(key.exportKeyBase64());
  key.destroy();
  vaultSession.setUnlocked(true);
}

async function disableEncryption(
  password: string,
  repository: ReencryptableRepository,
): Promise<void> {
  // Authenticates against the stored checksum (wrong password throws
  // DecryptionError) and, on success, warms the native vault-key cache --
  // currentVaultKeyOrThrow() below reads it straight back out rather than
  // re-deriving the key a second time (the JS side never holds one of its
  // own -- see sessionController.ts).
  await unlockVault(password);
  const key = currentVaultKeyOrThrow();
  try {
    await repository.reencryptAll((row) => ({
      username: key.decrypt(row.username),
      password: key.decrypt(row.password),
      notes: row.notes === null ? null : key.decrypt(row.notes),
    }));
  } finally {
    key.destroy();
  }

  // Every row is plain text now -- record it as off.
  setEncryptionState({ enabled: false });
  vaultSession.clear();

  // Mirror the off state natively, clear the cache, and revoke any
  // wrapped key stored for biometric Autofill unlock -- otherwise
  // Autofill would keep believing encryption is on (or keep a now-stale
  // key cached/wrapped) after this JS side has already decrypted
  // everything back to plain text.
  PasscodesNativeCryptoModule.setEncryptionEnabled(false, null);
  PasscodesNativeCryptoModule.clearVaultKeyCache();
  if (PasscodesNativeCryptoModule.isVaultKeyStored()) {
    PasscodesNativeCryptoModule.revokeVaultKey();
  }
}
