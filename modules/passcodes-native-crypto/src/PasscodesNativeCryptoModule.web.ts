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

  isBiometricHardwareAvailable(): boolean {
    // No biometric-gated Keystore path outside Android; never offer it.
    return false;
  },

  revokeVaultKey(): void {
    // Nothing is ever stored outside Android native builds; no-op.
  },

  setEncryptionEnabled(): void {
    // No native Autofill path outside Android; nothing to mirror. The JS
    // side's own settings-store remains the source of truth here.
  },

  cacheVaultKey(): void {
    // No native Autofill path outside Android; no-op.
  },

  getCachedVaultKey(): string | null {
    // No native Autofill path outside Android; nothing is ever cached.
    return null;
  },

  clearVaultKeyCache(): void {
    // No native Autofill path outside Android; no-op.
  },

  getVaultKeyCacheTtlMinutes(): number {
    // Matches VaultKeyManager's DEFAULT_CACHE_TTL_MINUTES; meaningless
    // outside Android builds, but a settings screen may still read it.
    return 10;
  },

  setVaultKeyCacheTtlMinutes(): void {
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
