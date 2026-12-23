/**
 * Persisted state for onboarding: which onboarding steps (see
 * `features/onboarding`, not built yet) this install has already
 * completed.
 *
 * Stored as a JSON-encoded array of step ids under one string setting,
 * reusing `kv.ts`'s existing string primitive rather than adding a new
 * "list" primitive there -- this is the only setting so far that needs a
 * list rather than a single value, so it isn't worth generalizing `kv.ts`
 * for one caller.
 *
 * This file only tracks *completion*. Deciding which step (if any) is
 * currently pending, and whether a step should be treated as already
 * satisfied by some other signal (e.g. encryption already configured on
 * this install, from a restored backup -- see `ONBOARDING_PLAN.md`
 * section 2) is `features/onboarding`'s job, not this file's. This is
 * pure storage, same layering as `encryptionSettings.ts`.
 */
import { useSyncExternalStore } from "react";

import { createStringSetting } from "./kv";
import { storage } from "./storage";

const completedStepsSetting = createStringSetting(storage, "feat_onboarding_completedSteps");

function parseCompletedSteps(raw: string | null): string[] {
  if (raw === null) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
  } catch {
    // Corrupt/unexpected value -- fall through to "nothing completed yet"
    // rather than throwing. Matches `createBooleanSetting`'s "never throw
    // on a missing/corrupt value" behavior; worst case here is a step
    // gets shown again, never that a step silently gets skipped.
  }

  return [];
}

// `getCompletedOnboardingSteps()` is called from `useSyncExternalStore`'s
// `getSnapshot`, which React expects to return a referentially stable
// result when nothing has changed (otherwise it can re-render in a loop).
// A plain `parseCompletedSteps(completedStepsSetting.get())` would return
// a fresh array every call even when the underlying string is unchanged,
// so the parsed result is cached and only recomputed when the raw string
// actually changes.
let cachedRaw: string | null | undefined;
let cachedParsed: string[] = [];

/** All step ids this install has completed, in no particular order. */
export function getCompletedOnboardingSteps(): string[] {
  const raw = completedStepsSetting.get();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedParsed = parseCompletedSteps(raw);
  }
  return cachedParsed;
}

export function isOnboardingStepCompleted(stepId: string): boolean {
  return getCompletedOnboardingSteps().includes(stepId);
}

/**
 * Records a step as completed. Idempotent -- completing an
 * already-completed step is a no-op, so callers don't need to check
 * first.
 */
export function markOnboardingStepCompleted(stepId: string): void {
  const current = getCompletedOnboardingSteps();
  if (current.includes(stepId)) {
    return;
  }

  completedStepsSetting.set(JSON.stringify([...current, stepId]));
}

/** Reactive read for UI/gating logic (see `features/onboarding`). */
export function useIsOnboardingStepCompleted(stepId: string): boolean {
  return useSyncExternalStore(completedStepsSetting.subscribe, () =>
    isOnboardingStepCompleted(stepId),
  );
}

/** Reactive read of the full completed-step list. */
export function useCompletedOnboardingSteps(): string[] {
  return useSyncExternalStore(completedStepsSetting.subscribe, getCompletedOnboardingSteps);
}
