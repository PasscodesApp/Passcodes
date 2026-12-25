/**
 * settings-store: generic key-value settings infrastructure, plus the
 * concrete settings built on top of it -- the encryption toggle, and
 * which onboarding steps (see `features/onboarding`) this install has
 * completed.
 *
 *   import { isEncryptionEnabled, useIsEncryptionEnabled } from "@/features/settings-store";
 *   import { isOnboardingStepCompleted, markOnboardingStepCompleted } from "@/features/settings-store";
 *
 * `kv.ts`'s `createBooleanSetting`/`createStringSetting` are exported too,
 * for the next persisted setting that wants this shape without
 * re-deriving it.
 */
export { createBooleanSetting, createStringSetting, type Setting, type Storage } from "./kv";
export {
  getEncryptionChecksum,
  getEncryptionDescriptor,
  isEncryptionEnabled,
  setEncryptionState,
  useIsEncryptionEnabled,
} from "./encryptionSettings";
export {
  getCompletedOnboardingSteps,
  isOnboardingStepCompleted,
  markOnboardingStepCompleted,
  useCompletedOnboardingSteps,
  useIsOnboardingStepCompleted,
} from "./onboardingSettings";
