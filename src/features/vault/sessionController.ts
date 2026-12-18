/**
 * The vault session: holds the derived vault key in memory for as long as
 * the app process is alive, and nowhere else. Pure state machine, no
 * React/RN import (same split as `features/biometrics/lockController.ts`)
 * -- `vault.ts` is the runtime glue, `useVaultSession.ts` the hook.
 *
 * There is deliberately no persistence here: killing the app always
 * clears this, and the user must type the master password again (see
 * `VaultUnlockScreen`). That's a real UX cost, accepted for now -- see
 * NEXT.md for the biometric-gated alternative
 * (`modules/passcodes-native-crypto`'s Keystore wrapping) this could use
 * later, Android only, not wired up yet.
 */
import type { DerivedKey } from "@/features/crypto";

export interface VaultSessionState {
  key: DerivedKey | null;
}

export interface VaultSession {
  getState(): VaultSessionState;
  subscribe(listener: () => void): () => void;
  isUnlocked(): boolean;
  /** `null` when locked. Never log or otherwise expose what this returns. */
  getKey(): DerivedKey | null;
  /** Takes ownership of `key` -- the session destroys it on `clear()`/`setKey()`. */
  setKey(key: DerivedKey): void;
  /** Destroys the held key (if any) and locks the session. */
  clear(): void;
}

export function createVaultSession(): VaultSession {
  let state: VaultSessionState = { key: null };
  const listeners = new Set<() => void>();

  function setState(next: VaultSessionState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isUnlocked: () => state.key !== null,
    getKey: () => state.key,
    setKey(key: DerivedKey) {
      // Replacing an already-set key (shouldn't normally happen) -- destroy
      // the old one rather than leaking it.
      state.key?.destroy();
      setState({ key });
    },
    clear() {
      state.key?.destroy();
      setState({ key: null });
    },
  };
}

/** One session for the whole app -- there is only ever one vault. */
export const vaultSession = createVaultSession();
