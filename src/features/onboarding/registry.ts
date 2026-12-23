import type { OnboardingStep } from "./types";

/**
 * All onboarding steps, in the order they should be presented. Empty for
 * now -- this PR is the gating framework only (see `ONBOARDING_PLAN.md`
 * section 9, PR 1); the first real step (mandatory encryption setup) is
 * added here by a later PR, as one extra entry, not a change to this
 * file's shape.
 *
 * A plain mutable array, not a `Setting` -- this is static, in-code
 * configuration (which steps exist at all), not persisted per-install
 * state. "Which of these an install has completed" is
 * `features/settings-store/onboardingSettings.ts`'s job.
 */
export const onboardingSteps: OnboardingStep[] = [];
