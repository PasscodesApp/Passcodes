package com.jeeldobariya.passcodes.crypto

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Minimal Expo module registration. This module exists mainly so the
 * Autofill service (a separate native module, outside the RN JS runtime)
 * can call VaultCipher directly; it does not yet need its own JS-facing
 * API. The one function below is only a dev health check, mirroring
 * `features/crypto/selfTest.ts` on the TypeScript side.
 */
class PasscodesNativeCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PasscodesNativeCrypto")

    // Confirms the native library loads and libsodium initializes on this
    // build/device/ABI. Returns a plain boolean -- never logs or returns
    // anything else, since there's nothing sensitive involved here.
    Function("isAvailable") {
      try {
        NativeSodium.ensureInitialized()
        true
      } catch (e: Throwable) {
        false
      }
    }
  }
}
