import { CryptoError } from "@/features/crypto";
import { useIsEncryptionEnabled } from "@/features/settings-store";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { vaultSession } from "./sessionController";
import { cleanUpBiometricUnlockIfUnavailable, unlockVault } from "./vault";

/** How often to check the native vault-key cache while the app is foregrounded. Cheap -- one sync native call. */
const CACHE_LIVENESS_POLL_MS = 20_000;

/**
 * Drives `VaultUnlockScreen` (see `src/app/_layout.tsx`): whether the app
 * needs the master password right now, and the unlock action itself.
 */
export function useVaultSession() {
  const encryptionEnabled = useIsEncryptionEnabled();
  const unlocked = useSyncExternalStore(vaultSession.subscribe, vaultSession.isUnlocked);

  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The JS side no longer holds the vault key itself -- cipher.ts asks
  // the shared native cache fresh on every decrypt/encrypt (see
  // sessionController.ts). That cache has a TTL, so "unlocked" can become
  // stale: nothing here would otherwise notice until the next decrypt is
  // attempted and throws. This watches for that and relocks proactively,
  // so VaultUnlockScreen reappears as soon as the cache goes cold rather
  // than only after some action visibly fails.
  useEffect(() => {
    if (Platform.OS !== "android") {
      // The native cache this watches is Android-only; nothing to poll
      // elsewhere (this app isn't shipping on iOS today either).
      return;
    }

    function checkCacheLiveness() {
      if (vaultSession.isUnlocked() && PasscodesNativeCryptoModule.getCachedVaultKey() === null) {
        vaultSession.setUnlocked(false);
      }
    }

    checkCacheLiveness();
    const interval = setInterval(checkCacheLiveness, CACHE_LIVENESS_POLL_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        checkCacheLiveness();
      }
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  const unlock = useCallback(async (password: string) => {
    setUnlocking(true);
    setError(null);
    try {
      await unlockVault(password);
    } catch (e) {
      setError(
        e instanceof CryptoError && e.code === "DECRYPTION_FAILED"
          ? "Wrong password."
          : "Couldn't unlock the vault.",
      );
    } finally {
      setUnlocking(false);
    }
  }, []);

  const needsUnlock = encryptionEnabled && !unlocked;

  // Biometric unlock reuses the exact same Keystore-wrapped key Autofill
  // already uses (storeVaultKey(), the "Unlock with biometrics" toggle in
  // Encryption settings) -- a separate, Keystore-bound mechanism
  // from `features/biometrics`'s app-level lock screen (PIN/pattern/
  // password/biometric, no key material involved). If a key is stored,
  // biometric hardware was available and enrolled at opt-in time; if it
  // later regresses by being *replaced* (a new fingerprint enrolled, the
  // screen lock cleared), the Keystore key itself is invalidated and the
  // native side rejects with ERR_KEY_INVALIDATED and revokes the stored
  // key itself, so `isVaultKeyStored()` naturally goes back to `false` on
  // the very next check below. If instead all enrollment is simply
  // *removed* (no replacement), the Keystore key is still technically
  // valid -- `canAuthenticate` just refuses before it's ever touched, so
  // nothing revokes it on its own; `unlockWithBiometrics` below handles
  // that case (ERR_BIOMETRIC_UNAVAILABLE) explicitly.
  const biometricAvailable =
    Platform.OS === "android" && needsUnlock && PasscodesNativeCryptoModule.isVaultKeyStored();

  const [unlockingWithBiometrics, setUnlockingWithBiometrics] = useState(false);

  const unlockWithBiometrics = useCallback(async () => {
    if (Platform.OS !== "android") return;
    setUnlockingWithBiometrics(true);
    try {
      const { vaultKeyBase64 } = await PasscodesNativeCryptoModule.unlockVaultKey();
      PasscodesNativeCryptoModule.cacheVaultKey(vaultKeyBase64);
      vaultSession.setUnlocked(true);
    } catch (e) {
      // Cancelled, lockout, no longer enrolled, or any other failure --
      // fail closed and quietly leave the master password field working.
      // No alarming message: biometrics are just an optional shortcut
      // here, never the only way in.
      if ((e as { code?: string } | null)?.code === "ERR_BIOMETRIC_UNAVAILABLE") {
        // All enrollment was removed outright (not replaced) -- the
        // Keystore key itself is still valid, so nothing revokes it on
        // its own (see the comment on biometricAvailable above). Revoke
        // it here so the opt-in stops silently failing forever and
        // Settings reflects reality the next time it's opened.
        cleanUpBiometricUnlockIfUnavailable();
      }
    } finally {
      setUnlockingWithBiometrics(false);
    }
  }, []);

  // Try biometrics once, automatically, the instant the vault needs
  // unlocking ("app opens -> asks biometric"). Only once per lock -- the
  // user can retry manually (see VaultUnlockScreen) if they cancel or it
  // fails, rather than being re-prompted on every render.
  const triedBiometricsRef = useRef(false);
  useEffect(() => {
    if (!needsUnlock) {
      triedBiometricsRef.current = false; // reset for the next time it's needed
      return;
    }
    if (triedBiometricsRef.current || !biometricAvailable) {
      return;
    }
    triedBiometricsRef.current = true;
    void unlockWithBiometrics();
  }, [needsUnlock, biometricAvailable, unlockWithBiometrics]);

  return {
    /** The rest of the app should stay hidden behind `VaultUnlockScreen` while this is true. */
    needsUnlock,
    unlocking,
    error,
    unlock,
    /** Whether a biometric shortcut is available (Android, opted in to biometric Autofill unlock, vault currently locked). */
    biometricAvailable,
    unlockingWithBiometrics,
    unlockWithBiometrics,
  };
}
