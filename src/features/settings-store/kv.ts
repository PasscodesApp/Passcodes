/**
 * Generic, storage-agnostic key-value setting primitives. This is the one
 * place that knows HOW a persisted setting is shaped (sync read, async
 * write, in-memory cache, listeners for `useSyncExternalStore`) so every
 * setting defined on top of it (see `encryptionSettings.ts`) is a few
 * lines, not a copy of this boilerplate.
 *
 * Mirrors the shape every existing persisted setting already uses by hand
 * (`libs/home_layout.ts`, `features/favicons/setting.ts`,
 * `features/biometrics/flag.ts`) -- this module doesn't replace those
 * (not asked for, and rewriting working settings is an unrelated
 * refactor), it just gives new settings the same shape without
 * re-deriving it each time.
 *
 * No React Native / Expo import here except the `Storage` type itself,
 * which the caller provides (see `storage.ts`) -- keeps this testable
 * with an in-memory fake if that's ever wanted.
 */

/**
 * The slice of `expo-sqlite/kv-store`'s API every setting here needs.
 * `removeItemAsync`'s return value is always discarded (fire-and-forget,
 * same as `setItemAsync`), so it's typed loosely enough to accept
 * `expo-sqlite/kv-store`'s actual `Promise<boolean>` without re-exporting
 * that detail.
 */
export interface Storage {
  getItemSync(key: string): string | null;
  setItemAsync(key: string, value: string): Promise<void>;
  removeItemAsync(key: string): Promise<unknown>;
}

export interface Setting<T> {
  /** Cached sync read; cheap to call often (e.g. every render). */
  get(): T;
  /** Fire-and-forget persisted write; updates the cache and listeners immediately. */
  set(value: T): void;
  /** For `useSyncExternalStore`. */
  subscribe(listener: () => void): () => void;
}

/**
 * A boolean flag. `storage` + `key` identify where it lives; `defaultValue`
 * is returned whenever nothing (or something unrecognized) is stored --
 * never throws on a missing/corrupt value, matching the "never weaken a
 * security default" rule for security-relevant flags (AGENT.md rule 2).
 */
export function createBooleanSetting(
  storage: Storage,
  key: string,
  defaultValue: boolean,
): Setting<boolean> {
  let current: boolean | undefined;
  const listeners = new Set<() => void>();

  return {
    get(): boolean {
      if (current === undefined) {
        const stored = storage.getItemSync(key);
        current = stored === "true" ? true : stored === "false" ? false : defaultValue;
      }
      return current;
    },
    set(value: boolean) {
      current = value;
      void storage.setItemAsync(key, value ? "true" : "false");
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * A nullable string setting -- `null` means "not set" (removes the key
 * entirely rather than storing an empty/sentinel string). Used for
 * non-secret metadata like the encryption descriptor, never for a secret
 * (the master password/derived key are never persisted anywhere, see
 * `features/vault`).
 */
export function createStringSetting(storage: Storage, key: string): Setting<string | null> {
  let current: string | null | undefined;
  const listeners = new Set<() => void>();

  return {
    get(): string | null {
      if (current === undefined) {
        current = storage.getItemSync(key);
      }
      return current;
    },
    set(value: string | null) {
      current = value;
      if (value === null) {
        void storage.removeItemAsync(key);
      } else {
        void storage.setItemAsync(key, value);
      }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
