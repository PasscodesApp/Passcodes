/**
 * Persisted state for the field-level encryption toggle (Settings ->
 * Encryption). This file only stores plain, non-secret data:
 *
 *  - whether encryption is on at all;
 *  - the vault's "descriptor" (salt + KDF settings, from
 *    `DerivedKey.descriptor` -- see `features/crypto`), needed to
 *    re-derive the same key from the master password later;
 *  - an encrypted checksum marker, used to recognize the WRONG master
 *    password immediately, before touching any real data (same idea as
 *    the encrypted backup's checksum -- see `features/import-export/cipher.ts`).
 *
 * The master password itself, and the derived key, are never persisted
 * anywhere -- see `features/vault` for how the key is held in memory for
 * the current app session only.
 */
import { useSyncExternalStore } from "react";

import { createBooleanSetting, createStringSetting } from "./kv";
import { storage } from "./storage";

const isEncryptionEnabledSetting = createBooleanSetting(
  storage,
  "feat_enc_isEncryptionEnabled",
  false,
);
const descriptorSetting = createStringSetting(storage, "feat_enc_descriptor");
const checksumSetting = createStringSetting(storage, "feat_enc_checksum");

export function isEncryptionEnabled(): boolean {
  return isEncryptionEnabledSetting.get();
}

/** Non-secret. `null` until encryption has been turned on at least once. */
export function getEncryptionDescriptor(): string | null {
  return descriptorSetting.get();
}

/** The encrypted checksum marker, or `null`. See the file doc comment. */
export function getEncryptionChecksum(): string | null {
  return checksumSetting.get();
}

/**
 * Turns encryption on (with its descriptor + checksum) or off (clearing
 * both) in one call, so callers can't persist one without the other.
 * Only `features/vault`'s migration should call this -- it's what runs
 * right after every row has actually been re-encrypted/decrypted, never
 * before.
 */
export function setEncryptionState(
  state:
    | { enabled: true; descriptor: string; checksum: string }
    | { enabled: false },
): void {
  if (state.enabled) {
    descriptorSetting.set(state.descriptor);
    checksumSetting.set(state.checksum);
    isEncryptionEnabledSetting.set(true);
  } else {
    isEncryptionEnabledSetting.set(false);
    descriptorSetting.set(null);
    checksumSetting.set(null);
  }
}

function subscribeToEncryptionState(listener: () => void): () => void {
  const unsubscribeEnabled = isEncryptionEnabledSetting.subscribe(listener);
  const unsubscribeDescriptor = descriptorSetting.subscribe(listener);
  return () => {
    unsubscribeEnabled();
    unsubscribeDescriptor();
  };
}

/** Reactive read for UI (Settings row, the Encryption screen). */
export function useIsEncryptionEnabled(): boolean {
  return useSyncExternalStore(subscribeToEncryptionState, isEncryptionEnabled);
}
