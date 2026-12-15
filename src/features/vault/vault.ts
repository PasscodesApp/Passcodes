/**
 * Unlocking/locking the vault session with the master password. Pure
 * logic (no React) -- `useVaultSession.ts` is the hook for screens.
 *
 * Never log the password or any decrypted text here.
 */
import { DecryptionError, deriveKey } from "@/features/crypto";
import { getEncryptionChecksum, getEncryptionDescriptor } from "@/features/settings-store";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { AUTOFILL_KEY_CACHE_TTL_MILLIS, VAULT_CHECKSUM_TEXT } from "./constants";
import { vaultSession } from "./sessionController";

/** Encryption was never turned on, so there's nothing stored to unlock. */
export class VaultNotSetUpError extends Error {
  constructor() {
    super("Encryption isn't on, so there's no vault to unlock.");
    this.name = "VaultNotSetUpError";
  }
}

/**
 * Derives the vault key from `password` and the stored descriptor, checks
 * it against the stored checksum, and -- only if it matches -- loads it
 * into the session. Throws `DecryptionError` (from `features/crypto`) for
 * a wrong password, `VaultNotSetUpError` if encryption was never turned on.
 */
export async function unlockVault(password: string): Promise<void> {
  const descriptor = getEncryptionDescriptor();
  const checksum = getEncryptionChecksum();
  if (descriptor === null || checksum === null) {
    throw new VaultNotSetUpError();
  }

  const key = await deriveKey(password, { descriptor });

  let known: string;
  try {
    known = key.decrypt(checksum);
  } catch (error) {
    key.destroy();
    throw error; // DecryptionError for a wrong password; anything else is unexpected and propagates too.
  }

  if (known !== VAULT_CHECKSUM_TEXT) {
    key.destroy();
    throw new DecryptionError();
  }

  vaultSession.setKey(key);

  // Warms the native, in-memory VaultKeyCache (Android Autofill; no-op
  // elsewhere) so Autofill can decrypt without its own prompt for a
  // while. No biometric prompt or Keystore involved here -- that's a
  // separate opt-in (storeVaultKey(), from the Encryption settings
  // screen).
  PasscodesNativeCryptoModule.cacheVaultKeyForAutofill(key.exportKeyBase64(), AUTOFILL_KEY_CACHE_TTL_MILLIS);
}

/** Wipes the in-memory key. Does not touch anything persisted -- see `features/settings-store`. */
export function lockVault(): void {
  vaultSession.clear();
  PasscodesNativeCryptoModule.clearCachedVaultKeyForAutofill();
}

export function isVaultUnlocked(): boolean {
  return vaultSession.isUnlocked();
}

/** Whether a vault key is currently wrapped with the device's Keystore for Autofill's sake (Android only; always false elsewhere). */
export function isBiometricAutofillUnlockEnabled(): boolean {
  return PasscodesNativeCryptoModule.isVaultKeyStored();
}

/**
 * Lets Android Autofill decrypt/encrypt saved logins without the main app
 * running, by wrapping the current vault key with the device's Keystore
 * (biometric-gated) and persisting it natively -- never the raw key.
 * Shows its own biometric prompt. Requires the vault to already be
 * unlocked, which holds for any screen that can render while encryption
 * is on (see `VaultUnlockScreen` in `src/app/_layout.tsx`).
 */
export async function enableBiometricAutofillUnlock(): Promise<void> {
  const key = vaultSession.getKey();
  if (key === null) {
    throw new Error("The vault must be unlocked first.");
  }
  await PasscodesNativeCryptoModule.storeVaultKey(key.exportKeyBase64(), key.descriptor);
  PasscodesNativeCryptoModule.cacheVaultKeyForAutofill(key.exportKeyBase64(), AUTOFILL_KEY_CACHE_TTL_MILLIS);
}

/** Revokes the natively-stored wrapped key -- Autofill falls back to declining encrypted rows until re-enabled. */
export function disableBiometricAutofillUnlock(): void {
  PasscodesNativeCryptoModule.revokeVaultKey();
  PasscodesNativeCryptoModule.clearCachedVaultKeyForAutofill();
}
