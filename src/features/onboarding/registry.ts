import { isEncryptionEnabled } from "@/features/settings-store";
import EncryptionSetupScreen from "./components/EncryptionSetupScreen";
import type { OnboardingStep } from "./types";

/**
 * All onboarding steps, in the order they should be presented.
 *
 * A plain mutable array, not a `Setting` -- this is static, in-code
 * configuration (which steps exist at all), not persisted per-install
 * state. "Which of these an install has completed" is
 * `features/settings-store/onboardingSettings.ts`'s job.
 */
export const onboardingSteps: OnboardingStep[] = [
  {
    id: "encryption-setup",
    mandatory: true,
    // Self-healing per ONBOARDING_PLAN.md section 2: if encryption is
    // already on (e.g. an install that opted in before this step shipped),
    // treat the step as satisfied without ever showing this screen, rather
    // than trusting a separate "onboarded" flag that could get out of sync.
    isSatisfied: isEncryptionEnabled,
    Screen: EncryptionSetupScreen,
  },
];
