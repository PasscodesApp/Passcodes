import { PasscodesNativeCryptoModuleInterface } from "./PasscodesNativeCrypto.types";

const WARNING = "passcodes-native-crypto is only implemented on Android.";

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

  async decrypt(): Promise<string> {
    console.warn(WARNING);
    throw new Error(WARNING);
  },

  async storeVaultKey(): Promise<void> {
    console.warn(WARNING);
    throw new Error(WARNING);
  },

  async unlockVaultKey(): Promise<string> {
    console.warn(WARNING);
    throw new Error(WARNING);
  },

  async decryptWithStoredKey(): Promise<string> {
    console.warn(WARNING);
    throw new Error(WARNING);
  },
};

export default PasscodesNativeCryptoWeb;
