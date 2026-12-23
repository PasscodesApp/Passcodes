import { isEncryptionEnabled } from "@/features/settings-store";
import EncryptionSetupScreen from "./components/EncryptionSetupScreen";
import type { OnboardingStep } from "./types";

import PasscodesNativeCryptoModule from "../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";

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
    // Satisfied (skip the screen, no prompt) when either:
    //  - encryption is already on -- e.g. an install that opted in before
    //    this step shipped (self-healing per ONBOARDING_PLAN.md section 2,
    //    rather than trusting a separate "onboarded" flag that could get
    //    out of sync), or
    //  - the native vault-key cache this whole feature depends on isn't
    //    available on this platform (ONBOARDING_PLAN.md edge case 6 --
    //    the app is Android-only today; `cipher.ts`'s decrypt path calls
    //    PasscodesNativeCryptoModule.getCachedVaultKey() on every read,
    //    which always returns null on the web/iOS stub, so turning
    //    encryption on there would brick the vault with no way to unlock
    //    it again). Never get stuck on a mandatory step that can't be
    //    completed safely.
    isSatisfied: () => isEncryptionEnabled() || !PasscodesNativeCryptoModule.isAvailable(),
    Screen: EncryptionSetupScreen,
  },
];
