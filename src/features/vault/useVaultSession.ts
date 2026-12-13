import { CryptoError } from "@/features/crypto";
import { useIsEncryptionEnabled } from "@/features/settings-store";
import { useCallback, useState, useSyncExternalStore } from "react";

import { vaultSession } from "./sessionController";
import { unlockVault } from "./vault";

/**
 * Drives `VaultUnlockScreen` (see `src/app/_layout.tsx`): whether the app
 * needs the master password right now, and the unlock action itself.
 */
export function useVaultSession() {
  const encryptionEnabled = useIsEncryptionEnabled();
  const unlocked = useSyncExternalStore(vaultSession.subscribe, vaultSession.isUnlocked);

  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
