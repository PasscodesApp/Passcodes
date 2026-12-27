/**
 * The mandatory-onboarding action that turns field-level encryption on:
 * derives a brand-new key, re-encrypts every row, and only then updates
 * the persisted settings -- in that order, so a failure midway never
 * leaves the settings saying something the data doesn't back up.
 *
 * Encryption, once on, can never be turned off again from within the app
 * (see BUSINESS_RULES.md) -- there is no "disable" path here at all.
 *
 * `PasswordRepository.reencryptAll` does the actual read-every-row/
 * write-every-row work inside one database transaction: either every row
 * ends up re-encrypted, or (on any error) none of them do. This function
 * only decides what the new state is for each row, and only touches the
 * settings once that whole transaction has already succeeded.
 *
 * Never log the password, a username, a password value or a note here.
 */
import { deriveKey } from "@/features/crypto";
import { setEncryptionState } from "@/features/settings-store";
import type { PasswordRepository } from "@/repositories/PasswordRepository";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { VAULT_CHECKSUM_TEXT } from "./constants";
import { vaultSession } from "./sessionController";

type ReencryptableRepository = Pick<PasswordRepository, "reencryptAll">;

export type ApplyEncryptionSettingsOptions = { enable: true; password: string };

/**
 * @param isCurrentlyEnabled pass `isEncryptionEnabled()` (from
 *   `features/settings-store`) -- kept as a parameter rather than read
 *   internally so the onboarding step can rely on the exact same value it
 *   already read.
 */
export async function applyEncryptionSettings(
  options: ApplyEncryptionSettingsOptions,
  repository: ReencryptableRepository,
  isCurrentlyEnabled: boolean,
): Promise<void> {
  if (isCurrentlyEnabled) {
    // Defensive only -- onboarding shouldn't be able to reach this (it only
    // ever runs once, before encryption is on).
    throw new Error("Encryption is already on.");
  }

  await enableEncryption(options.password, repository);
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
