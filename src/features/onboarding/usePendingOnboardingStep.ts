import { useEffect, useMemo } from "react";

import {
  markOnboardingStepCompleted,
  useCompletedOnboardingSteps,
} from "@/features/settings-store";

import { onboardingSteps } from "./registry";
import type { OnboardingStep } from "./types";

/**
 * The first `mandatory` step that is neither completed nor already
 * satisfied, or `null` if there's nothing left to do. A non-mandatory
 * step (none exist yet, see `types.ts`) is skipped here -- it never
 * blocks the app the way this is used for (see `useOnboardingScreen`).
 *
 * Pure/read-only on purpose: computing what to render must never itself
 * write anything (React may call this more than once, or discard a
 * render). Persisting a step that turned out to already be satisfied is
 * `usePendingOnboardingStep`'s job, as a side effect, not this function's.
 */
function computePendingMandatoryStep(completedSteps: string[]): OnboardingStep | null {
  for (const step of onboardingSteps) {
    if (!step.mandatory) {
      continue;
    }
    if (completedSteps.includes(step.id)) {
      continue;
    }
    if (step.isSatisfied?.()) {
      continue;
    }
    return step;
  }
  return null;
}

/**
 * The onboarding step (if any) that should currently block the app. See
 * `ONBOARDING_PLAN.md` section 2 for why "is it satisfied" is checked
 * fresh here, rather than only ever trusting the persisted completed-step
 * list: an install can end up with its real state (e.g. encryption
 * already configured, from a restored backup) ahead of what's recorded.
 */
export function usePendingOnboardingStep(): OnboardingStep | null {
  const completedSteps = useCompletedOnboardingSteps();
  const pendingStep = useMemo(
    () => computePendingMandatoryStep(completedSteps),
    [completedSteps],
  );

  // Lazily persist any step found satisfied above, so a later launch
  // doesn't need to re-ask `isSatisfied()` to reach the same answer.
  // Doesn't change what's rendered right now -- `computePendingMandatoryStep`
  // already treats a satisfied step as non-blocking before this runs.
  useEffect(() => {
    for (const step of onboardingSteps) {
      if (!completedSteps.includes(step.id) && step.isSatisfied?.()) {
        markOnboardingStepCompleted(step.id);
      }
    }
  }, [completedSteps]);

  return pendingStep;
}
