/**
 * Unlocking/locking the vault session with the master password. Pure
 * logic (no React) -- `useVaultSession.ts` is the hook for screens.
 *
 * Never log the password or any decrypted text here.
 */
import { DecryptionError, deriveKey } from "@/features/crypto";
import { getEncryptionChecksum, getEncryptionDescriptor } from "@/features/settings-store";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { VAULT_CHECKSUM_TEXT } from "./constants";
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

  // Warms the single native, in-memory vault-key cache shared by the main
  // app and Autofill (no-op off Android) so either can decrypt without a
  // fresh prompt for as long as the configured TTL says. No biometric
  // prompt or Keystore involved here -- that's a separate opt-in
  // (storeVaultKey(), from the Encryption settings screen).
  PasscodesNativeCryptoModule.cacheVaultKey(key.exportKeyBase64());

  // The JS side never holds the key itself beyond this point --
  // `features/vault/cipher.ts` asks native for it fresh on every
  // decrypt/encrypt. Nothing left to keep this one around for.
  key.destroy();
  vaultSession.setUnlocked(true);
}

/** Locks the session. Does not touch anything persisted -- see `features/settings-store`. */
export function lockVault(): void {
  vaultSession.clear();
  PasscodesNativeCryptoModule.clearVaultKeyCache();
}

export function isVaultUnlocked(): boolean {
  return vaultSession.isUnlocked();
}

/** Whether a vault key is currently wrapped with the device's Keystore for Autofill's sake (Android only; always false elsewhere). */
export function isBiometricAutofillUnlockEnabled(): boolean {
  return PasscodesNativeCryptoModule.isVaultKeyStored();
}

/**
 * Whether this device could even show a biometric prompt right now --
 * hardware present AND something enrolled. Checked before offering
 * "Unlock with biometrics" at all (so the toggle isn't offered only to
 * fail), and re-checked afterwards to notice if enrollment was removed
 * entirely while the opt-in was already on (see
 * `cleanUpBiometricUnlockIfUnavailable` below) -- the Keystore key itself
 * only auto-invalidates when biometrics *change* (new enrollment,
 * screen lock cleared), not when they're removed outright.
 */
export function isBiometricHardwareAvailable(): boolean {
  return PasscodesNativeCryptoModule.isBiometricHardwareAvailable();
}

/**
 * Revokes the stored vault key and reports whether it actually needed
 * to, for whenever biometric unlock is on but hardware/enrollment has
 * since gone away entirely. Unlike re-enrolling a *different* biometric
 * or clearing the screen lock -- both of which invalidate the Android
 * Keystore key itself, so the native side already revokes and cleans up
 * on the very next use (see `useVaultSession.ts`) -- removing all
 * enrollment just makes `canAuthenticate` fail before the Keystore key
 * is ever touched, so nothing revokes it on its own. Call this once
 * `isBiometricAutofillUnlockEnabled() && !isBiometricHardwareAvailable()`
 * is noticed (Settings screen on focus, or a biometric unlock attempt
 * that fails with ERR_BIOMETRIC_UNAVAILABLE) so the opt-in's state
 * matches reality instead of silently failing forever.
 */
export function cleanUpBiometricUnlockIfUnavailable(): boolean {
  if (!isBiometricAutofillUnlockEnabled() || isBiometricHardwareAvailable()) {
    return false;
  }
  disableBiometricAutofillUnlock();
  return true;
}

/**
 * Lets Android Autofill decrypt/encrypt saved logins without the main app
 * running, by wrapping the current vault key with the device's Keystore
 * (biometric-gated) and persisting it natively -- never the raw key.
 * Shows its own biometric prompt. Requires the vault to already be
 * unlocked, which holds for any screen that can render while encryption
 * is on (see `VaultUnlockScreen` in `src/app/_layout.tsx`) -- so the
 * native cache is guaranteed warm here; the raw key comes from there
 * rather than from a JS-held key (the JS side no longer holds one -- see
 * `features/vault/sessionController.ts`).
 */
export async function enableBiometricAutofillUnlock(): Promise<void> {
  const vaultKeyBase64 = PasscodesNativeCryptoModule.getCachedVaultKey();
  const descriptor = getEncryptionDescriptor();
  if (vaultKeyBase64 === null || descriptor === null) {
    throw new Error("The vault must be unlocked first.");
  }
  await PasscodesNativeCryptoModule.storeVaultKey(vaultKeyBase64, descriptor);
  PasscodesNativeCryptoModule.cacheVaultKey(vaultKeyBase64);
}

/**
 * Revokes the natively-stored wrapped key -- Autofill (and the main
 * app's own biometric shortcut) fall back to declining/re-prompting
 * once the shared cache next goes cold, until re-enabled. Deliberately
 * does NOT clear the shared `VaultKeyCache` itself: since task #33 that
 * cache is the one source of truth for whether *this* vault session is
 * currently unlocked, not just an Autofill convenience, so wiping it
 * here would instantly relock the main app the moment this opt-in is
 * turned off -- even though the vault itself is still unlocked and the
 * master password still works exactly as before.
 */
export function disableBiometricAutofillUnlock(): void {
  PasscodesNativeCryptoModule.revokeVaultKey();
}
