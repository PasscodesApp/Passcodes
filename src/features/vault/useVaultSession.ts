import { CryptoError } from "@/features/crypto";
import { useIsEncryptionEnabled } from "@/features/settings-store";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";
import { vaultSession } from "./sessionController";
import { unlockVault } from "./vault";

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

  return {
    /** The rest of the app should stay hidden behind `VaultUnlockScreen` while this is true. */
    needsUnlock: encryptionEnabled && !unlocked,
    unlocking,
    error,
    unlock,
  };
}
