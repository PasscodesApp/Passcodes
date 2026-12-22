/**
 * The vault session: tracks whether the vault is unlocked right now, and
 * nothing else. Pure state machine, no React/RN import (same split as
 * `features/biometrics/lockController.ts`) -- `vault.ts` is the runtime
 * glue, `useVaultSession.ts` the hook.
 *
 * This does NOT hold the actual vault key -- that lives only in
 * `modules/passcodes-native-crypto`'s shared, TTL-bound native cache
 * (`VaultKeyManager`/`VaultKeyCache`), which the main app and Android
 * Autofill both read from. `features/vault/cipher.ts` asks native for the
 * raw key fresh on every decrypt/encrypt rather than holding one here, so
 * there is exactly one source of truth for "is a usable key live right
 * now," with one shared TTL. This also means `unlocked` can flip back to
 * `false` on its own mid-session (not just via `clear()`/app quit) --
 * `useVaultSession.ts` watches the native cache and does this -- and
 * `cipher.ts` does the same proactively the moment a decrypt finds the
 * cache has gone cold.
 */
export interface VaultSessionState {
  unlocked: boolean;
}

export interface VaultSession {
  getState(): VaultSessionState;
  subscribe(listener: () => void): () => void;
  isUnlocked(): boolean;
  setUnlocked(value: boolean): void;
  /** Equivalent to `setUnlocked(false)` -- locks the session. */
  clear(): void;
}

export function createVaultSession(): VaultSession {
  let state: VaultSessionState = { unlocked: false };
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
    isUnlocked: () => state.unlocked,
    setUnlocked(value: boolean) {
      if (state.unlocked !== value) {
        setState({ unlocked: value });
      }
    },
    clear() {
      setState({ unlocked: false });
    },
  };
}

/** One session for the whole app -- there is only ever one vault. */
export const vaultSession = createVaultSession();
