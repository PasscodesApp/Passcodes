/**
 * onboarding: the app-start gate that shows a pending, mandatory
 * onboarding step (if any) instead of the rest of the app. See
 * `ONBOARDING_PLAN.md` for the design; `registry.ts`'s `onboardingSteps`
 * is empty until a later PR adds the first real step (mandatory
 * encryption setup).
 *
 *   import { useOnboardingScreen } from "@/features/onboarding";
 *
 * `onboardingSteps` and the `OnboardingStep` type are exported too, for
 * whichever file registers the first step.
 */
export { onboardingSteps } from "./registry";
export type { OnboardingStep } from "./types";
export { useOnboardingScreen } from "./useOnboardingScreen";
