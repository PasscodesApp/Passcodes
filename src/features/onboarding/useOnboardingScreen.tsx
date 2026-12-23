import type { ReactNode } from "react";

import { markOnboardingStepCompleted } from "@/features/settings-store";

import { usePendingOnboardingStep } from "./usePendingOnboardingStep";

/**
 * The single thing `src/app/_layout.tsx` needs: render this in place of
 * the rest of the app while it's non-null. Decided to sit **above** the
 * existing app-lock (`useAppLock`/`LockScreen`) and vault-unlock
 * (`useVaultSession`/`VaultUnlockScreen`) gates -- onboarding takes
 * priority over both (see `ONBOARDING_PLAN.md`, edge case 8).
 *
 *   const onboardingScreen = useOnboardingScreen();
 *   if (onboardingScreen) return onboardingScreen;
 *   if (locked) return <LockScreen ... />;
 *   if (needsUnlock) return <VaultUnlockScreen ... />;
 *   return <Slot />;
 */
export function useOnboardingScreen(): ReactNode | null {
  const pendingStep = usePendingOnboardingStep();

  if (pendingStep === null) {
    return null;
  }

  const { Screen } = pendingStep;
  return <Screen onComplete={() => markOnboardingStepCompleted(pendingStep.id)} />;
}
