import AsyncStorage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

/**
 * How password lists are ordered.
 *
 * - "name": by domain, then by username as a tie-breaker (both
 *   case-insensitive).
 * - "modified": most recently modified first.
 */
export type PasswordSortMode = "name" | "modified";

const SORT_MODE_KEY = "feat_password_sort_mode";

let current: PasswordSortMode | undefined;
const listeners = new Set<() => void>();

export function getSortMode(): PasswordSortMode {
  if (current === undefined) {
    current =
      AsyncStorage.getItemSync(SORT_MODE_KEY) === "modified"
        ? "modified"
        : "name"; // default
  }

  return current;
}

export function setSortMode(mode: PasswordSortMode) {
  current = mode;
  AsyncStorage.setItemAsync(SORT_MODE_KEY, mode);
  listeners.forEach((listener) => listener());
}

/** Flips between the two modes and returns the new one. */
export function toggleSortMode(): PasswordSortMode {
  const next = getSortMode() === "name" ? "modified" : "name";
  setSortMode(next);
  return next;
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/** Reactive: components re-render when the setting changes. */
export function useSortMode(): PasswordSortMode {
  return useSyncExternalStore(subscribe, getSortMode);
}

/**
 * The fields `sortPasswords` needs. A plain structural type (not imported
 * from the schema / repositories) so it can sort a full `Password` row, or
 * any smaller object that carries the same four fields.
 */
type Sortable = {
  domain: string;
  username: string;
  /** Unix epoch seconds. */
  updatedAt: number;
  id: number;
};

function compareByName(a: Sortable, b: Sortable): number {
  const byDomain = a.domain.localeCompare(b.domain, undefined, {
    sensitivity: "base",
  });

  if (byDomain !== 0) {
    return byDomain;
  }

  return a.username.localeCompare(b.username, undefined, {
    sensitivity: "base",
  });
}

function compareByModified(a: Sortable, b: Sortable): number {
  if (a.updatedAt !== b.updatedAt) {
    // Most recently modified first.
    return b.updatedAt - a.updatedAt;
  }

  // Stable tie-breaker for rows modified in the same second.
  return b.id - a.id;
}

/** Returns a NEW sorted array; `list` is never mutated. */
export function sortPasswords<T extends Sortable>(
  list: readonly T[],
  mode: PasswordSortMode,
): T[] {
  return [...list].sort(
    mode === "modified" ? compareByModified : compareByName,
  );
}
