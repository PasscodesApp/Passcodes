/**
 * vault: the master-password session for field-level encryption, built
 * on `features/crypto` (the primitives) and `features/settings-store`
 * (what's persisted). See `migration.ts`'s doc comment for the
 * "Apply settings" flow, and `sessionController.ts`'s for why the key
 * never survives an app restart.
 */
export {
  decryptPasswordRow,
  encryptNewPasswordFields,
  encryptPasswordFields,
  encryptPasswordFieldsPatch,
  VaultLockedError,
} from "./cipher";
export { MIN_MASTER_PASSWORD_LENGTH } from "./constants";
export {
  applyEncryptionSettings,
  changeMasterPassword,
  type ApplyEncryptionSettingsOptions,
} from "./migration";
export { useVaultSession } from "./useVaultSession";
export {
  cleanUpBiometricUnlockIfUnavailable,
  disableBiometricAutofillUnlock,
  enableBiometricAutofillUnlock,
  isBiometricAutofillUnlockEnabled,
  isBiometricHardwareAvailable,
  isVaultUnlocked,
  lockVault,
  VaultNotSetUpError,
} from "./vault";
export { default as VaultUnlockScreen } from "./components/VaultUnlockScreen";
