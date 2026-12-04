package com.jeeldobariya.passcodes.crypto

import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.Cipher

/**
 * JS-facing surface of this module.
 *
 * `decrypt()` is the plain, no-storage test entry point: given a payload
 * and an explicit base64 vault key, prove Kotlin decrypts the same way
 * `features/crypto` does on the TS side (e.g. feed it an `encrypt()`
 * output from the RN app, or features/crypto/vectors.ts's VECTOR, and
 * compare).
 *
 * `storeVaultKey` / `unlockVaultKey` / `decryptWithStoredKey` /
 * `revokeVaultKey` / `isVaultKeyStored` exercise the full Android-Keystore
 * + BiometricPrompt path (VaultKeyManager) -- these are what the RN app
 * calls when the user turns biometric unlock on/off, and what a test
 * screen can use to prove the whole wrap -> persist -> biometric unwrap
 * -> decrypt chain works end to end.
 *
 * None of this is the production Autofill decrypt path yet (that stays
 * entirely native-to-native, independent of the JS runtime, per the
 * primary goal) -- this bridge exists for RN-side setup (storing/revoking
 * the wrapped key when the user changes their biometric-unlock
 * preference) and for testing.
 */
class PasscodesNativeCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PasscodesNativeCrypto")

    // Confirms the native library loads and libsodium initializes on this
    // build/device/ABI. Mirrors features/crypto/selfTest.ts's intent.
    Function("isAvailable") {
      try {
        NativeSodium.ensureInitialized()
        true
      } catch (e: Throwable) {
        false
      }
    }

    Function("isVaultKeyStored") {
      val context = appContext.reactContext ?: return@Function false
      VaultKeyManager.isStored(context)
    }

    // No biometric prompt needed to revoke: deleting is always allowed,
    // matching "revoked key" from the request -- the RN side calls this
    // when the user turns biometric unlock off, or after a
    // ERR_KEY_INVALIDATED rejection from unlockVaultKey/decryptWithStoredKey.
    Function("revokeVaultKey") {
      val context = appContext.reactContext ?: return@Function Unit
      VaultKeyManager.revoke(context)
      return@Function Unit
    }

    // Pure function: no Keystore, no storage, no biometric prompt. Lets
    // the RN side test cross-platform decryption directly against an
    // explicit key (e.g. derived with features/crypto, or a fixed vector).
    AsyncFunction("decrypt") { payloadBase64: String, vaultKeyBase64: String, promise: Promise ->
      try {
        val vaultKey = PayloadFormat.strictBase64Decode(vaultKeyBase64)
        promise.resolve(VaultCipher.decryptToString(payloadBase64, vaultKey))
      } catch (e: CryptoError) {
        promise.reject(errorCode(e), e.message, e)
      } catch (e: Throwable) {
        promise.reject("ERR_UNEXPECTED", e.message ?: "Unexpected error.", e)
      }
    }

    // Wraps `vaultKeyBase64` with the biometric-gated Keystore key and
    // persists only the wrapped bytes + IV. Shows a biometric prompt (the
    // RN side should call this right after the user unlocks with their
    // master password and opts in to biometric autofill unlock).
    AsyncFunction("storeVaultKey") { vaultKeyBase64: String, promise: Promise ->
      val context = appContext.reactContext
      val activity = appContext.currentActivity as? FragmentActivity
      if (context == null || activity == null) {
        promise.reject("ERR_NO_ACTIVITY", "No foreground activity to show the biometric prompt from.", null)
        return@AsyncFunction
      }

      val vaultKey = try {
        PayloadFormat.strictBase64Decode(vaultKeyBase64)
      } catch (e: CryptoError) {
        promise.reject(errorCode(e), e.message, e)
        return@AsyncFunction
      }
      if (vaultKey.size != PayloadFormat.KEY_BYTES) {
        promise.reject("ERR_INVALID_INPUT", "Vault key must be ${PayloadFormat.KEY_BYTES} bytes.", null)
        return@AsyncFunction
      }

      val cipher = try {
        VaultKeyManager.createWrapCipher()
      } catch (e: VaultKeyManager.KeyInvalidatedException) {
        VaultKeyManager.revoke(context)
        promise.reject("ERR_KEY_INVALIDATED", e.message, e)
        return@AsyncFunction
      }

      authenticateAndRun(
        activity = activity,
        cipher = cipher,
        title = "Enable biometric unlock",
        subtitle = "Confirm it's you to protect your vault key on this device",
        promise = promise,
      ) { authorizedCipher ->
        val ciphertext = authorizedCipher.doFinal(vaultKey)
        VaultKeyManager.persistWrappedKey(
          context,
          VaultKeyManager.WrappedVaultKey(ciphertext, authorizedCipher.iv),
        )
        promise.resolve(null)
      }
    }

    // Unwraps the stored vault key and hands the raw bytes back to JS
    // (base64). Exists for testing / RN-side use, NOT for the Autofill
    // path (which will call VaultKeyManager + VaultCipher directly in
    // Kotlin, never crossing the JS bridge).
    AsyncFunction("unlockVaultKey") { promise: Promise ->
      unwrapVaultKey(promise) { vaultKey ->
        promise.resolve(Base64.encodeToString(vaultKey, Base64.NO_WRAP))
      }
    }

    // One call exercising the whole chain: biometric unwrap, then decrypt
    // -- the most direct way for an RN test screen to prove "Autofill's
    // future decrypt path would actually work on this device".
    AsyncFunction("decryptWithStoredKey") { payloadBase64: String, promise: Promise ->
      unwrapVaultKey(promise) { vaultKey ->
        try {
          promise.resolve(VaultCipher.decryptToString(payloadBase64, vaultKey))
        } catch (e: CryptoError) {
          promise.reject(errorCode(e), e.message, e)
        }
      }
    }
  }

  /** Shared by unlockVaultKey and decryptWithStoredKey. */
  private fun unwrapVaultKey(promise: Promise, onUnwrapped: (ByteArray) -> Unit) {
    val context = appContext.reactContext
    val activity = appContext.currentActivity as? FragmentActivity
    if (context == null || activity == null) {
      promise.reject("ERR_NO_ACTIVITY", "No foreground activity to show the biometric prompt from.", null)
      return
    }

    val wrapped = VaultKeyManager.loadWrappedKey(context)
    if (wrapped == null) {
      promise.reject("ERR_NO_VAULT_KEY_STORED", "No vault key has been stored (call storeVaultKey first).", null)
      return
    }

    val cipher = try {
      VaultKeyManager.createUnwrapCipher(wrapped.iv)
    } catch (e: VaultKeyManager.KeyInvalidatedException) {
      VaultKeyManager.revoke(context)
      promise.reject("ERR_KEY_INVALIDATED", e.message, e)
      return
    }

    authenticateAndRun(
      activity = activity,
      cipher = cipher,
      title = "Unlock your vault",
      subtitle = "Confirm it's you to decrypt your passwords",
      promise = promise,
    ) { authorizedCipher ->
      val vaultKey = try {
        authorizedCipher.doFinal(wrapped.ciphertext)
      } catch (e: Throwable) {
        // The wrapped bytes failed to authenticate under the Keystore key
        // (corrupted prefs, or a key mismatch) -- same remedy as
        // ERR_KEY_INVALIDATED: the stored blob is unusable, start over.
        VaultKeyManager.revoke(context)
        promise.reject("ERR_KEY_INVALIDATED", "Stored vault key could not be unwrapped.", e)
        return@authenticateAndRun
      }
      onUnwrapped(vaultKey)
    }
  }

  /**
   * Shows a BiometricPrompt bound to `cipher` via CryptoObject (so the
   * cipher is unusable until the user authenticates), then on success
   * calls [onAuthorized] with the now-authorized Cipher (the one
   * BiometricPrompt hands back in the result, not the original
   * reference). BIOMETRIC_STRONG only -- see VaultKeyManager's doc
   * comment for why this never falls back to device credential.
   */
  private fun authenticateAndRun(
    activity: FragmentActivity,
    cipher: Cipher,
    title: String,
    subtitle: String,
    promise: Promise,
    onAuthorized: (Cipher) -> Unit,
  ) {
    val biometricManager = BiometricManager.from(activity)
    if (biometricManager.canAuthenticate(BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) {
      promise.reject(
        "ERR_BIOMETRIC_UNAVAILABLE",
        "No biometric is enrolled/available on this device.",
        null,
      )
      return
    }

    activity.runOnUiThread {
      val callback = object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          val authorizedCipher = result.cryptoObject?.cipher
          if (authorizedCipher == null) {
            promise.reject("ERR_UNEXPECTED", "Biometric prompt succeeded without a Cipher.", null)
            return
          }
          try {
            onAuthorized(authorizedCipher)
          } catch (e: Throwable) {
            promise.reject("ERR_UNEXPECTED", e.message ?: "Unexpected error after authentication.", e)
          }
        }

        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          // Covers user cancel, lockout, negative button, etc.
          promise.reject("ERR_BIOMETRIC_FAILED", errString.toString(), null)
        }

        // onAuthenticationFailed (one non-matching fingerprint) is
        // intentionally not overridden -- the system prompt stays open
        // and lets the user retry, same as AutofillUnlockActivity.
      }

      val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
      val promptInfo = BiometricPrompt.PromptInfo.Builder()
        .setTitle(title)
        .setSubtitle(subtitle)
        .setAllowedAuthenticators(BIOMETRIC_STRONG)
        .setNegativeButtonText("Cancel")
        .build()

      prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
    }
  }

  private fun errorCode(e: CryptoError): String = when (e) {
    is CryptoError.InvalidInput -> "ERR_INVALID_INPUT"
    is CryptoError.InvalidPayload -> "ERR_INVALID_PAYLOAD"
    is CryptoError.UnsupportedVersion -> "ERR_UNSUPPORTED_VERSION"
    is CryptoError.UnsafeKdfParams -> "ERR_UNSAFE_KDF_PARAMS"
    is CryptoError.DecryptionFailed -> "ERR_DECRYPTION_FAILED"
  }
}
