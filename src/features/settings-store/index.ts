/**
 * settings-store: generic key-value settings infrastructure, plus the
 * concrete settings for the encryption toggle (its first consumer).
 *
 *   import { isEncryptionEnabled, useIsEncryptionEnabled } from "@/features/settings-store";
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
