import {
  PasscodesNativeCryptoModuleInterface,
  UnlockedVaultKey,
} from "./PasscodesNativeCrypto.types";

const WARNING = "passcodes-native-crypto is only implemented on Android.";

function warnAndThrow(): never {
  console.warn(WARNING);
  throw new Error(WARNING);
}

const PasscodesNativeCryptoWeb: PasscodesNativeCryptoModuleInterface = {
  isAvailable(): boolean {
    return false;
  },

  isVaultKeyStored(): boolean {
    return false;
  },

  revokeVaultKey(): void {
    // Nothing is ever stored outside Android native builds; no-op.
  },

  setEncryptionEnabled(): void {
    // No native Autofill path outside Android; nothing to mirror. The JS
    // side's own settings-store remains the source of truth here.
  },

  cacheVaultKeyForAutofill(): void {
    // No native Autofill path outside Android; no-op.
  },

  clearCachedVaultKeyForAutofill(): void {
    // No native Autofill path outside Android; no-op.
  },

  async decrypt(): Promise<string> {
    warnAndThrow();
  },

  async encrypt(): Promise<string> {
    warnAndThrow();
  },

  async storeVaultKey(): Promise<void> {
    warnAndThrow();
  },

  async unlockVaultKey(): Promise<UnlockedVaultKey> {
    warnAndThrow();
  },

  async decryptWithStoredKey(): Promise<string> {
    warnAndThrow();
  },

  async encryptWithStoredKey(): Promise<string> {
    warnAndThrow();
  },
};

export default PasscodesNativeCryptoWeb;
