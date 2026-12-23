/**
 * onboarding: the app-start gate that shows a pending, mandatory
 * onboarding step (if any) instead of the rest of the app. See
 * `ONBOARDING_PLAN.md` for the design. `registry.ts`'s `onboardingSteps`
 * currently has one entry -- mandatory encryption setup -- added as the
 * step is built out; a future biometric-unlock step (maintainer-led, see
 * the plan's section 9) would be a second entry, not a change to this
 * file's shape.
 *
 *   import { useOnboardingScreen } from "@/features/onboarding";
 *
 * `onboardingSteps` and the `OnboardingStep` type are exported too, for
 * whichever file registers a future step.
 */
export { onboardingSteps } from "./registry";
export type { OnboardingStep } from "./types";
export { useOnboardingScreen } from "./useOnboardingScreen";
