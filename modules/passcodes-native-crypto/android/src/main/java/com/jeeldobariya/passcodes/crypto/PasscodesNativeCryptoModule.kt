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
 * JS-facing surface of this module. Everything here delegates to
 * [VaultCipher] (encrypt/decrypt) and [VaultKeyManager] (Keystore wrap +
 * SharedPreferences persistence) -- this file is only the Promise/
 * BiometricPrompt plumbing around them.
 *
 * `decrypt()` / `encrypt()` are plain, no-storage functions: given an
 * explicit base64 vault key (+ descriptor, for encrypt), prove Kotlin
 * round-trips the same way `features/crypto` does on the TS side (e.g.
 * feed it a `core.ts` vector, or each other's output, and compare).
 *
 * `storeVaultKey` / `unlockVaultKey` / `decryptWithStoredKey` /
 * `encryptWithStoredKey` / `revokeVaultKey` / `isVaultKeyStored` exercise
 * the full Android-Keystore + BiometricPrompt path -- these are what the
 * RN app calls when the user turns biometric unlock on/off, and what a
 * test screen can use to prove the whole
 * wrap -> persist -> biometric unwrap -> encrypt/decrypt chain works end
 * to end. `isBiometricHardwareAvailable` is the proactive counterpart:
 * RN calls it to decide whether to even offer the toggle, rather than
 * only finding out via a rejected promise after the user already tried.
 *
 * `encrypt`/`decrypt`/`encryptWithStoredKey`/`decryptWithStoredKey` are
 * also exactly what the production Autofill/Autosave native path calls --
 * entirely native-to-native and independent of the JS runtime for the
 * actual save/fill flow, but reachable from JS too (same code, no
 * duplication) for RN-side setup and testing.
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

    // Whether this device could show a BIOMETRIC_STRONG prompt right now
    // at all -- hardware present AND something enrolled. Synchronous and
    // needs only a Context (unlike authenticateAndRun's check, this never
    // shows a prompt or touches the stored key), so RN can gate the
    // "Unlock with biometrics" toggle *before* the user tries it, instead
    // of only ever finding out via an ERR_BIOMETRIC_UNAVAILABLE rejection
    // from storeVaultKey/unlockVaultKey after the fact.
    Function("isBiometricHardwareAvailable") {
      val context = appContext.reactContext ?: return@Function false
      BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
    }

    // Mirrors the JS-side "is field-level encryption on" setting so the
    // native Autofill path can check it without any dependency on
    // expo-sqlite/kv-store's storage. Call right after
    // features/settings-store's setEncryptionState(...) has already
    // succeeded (see features/vault/migration.ts). [descriptorBase64] is
    // DerivedKey.descriptor from the TS side; pass null when disabling.
    Function("setEncryptionEnabled") { enabled: Boolean, descriptorBase64: String? ->
      val context = appContext.reactContext ?: return@Function Unit
      val descriptor = descriptorBase64?.let {
        try {
          val bytes = PayloadFormat.strictBase64Decode(it.trim())
          if (bytes.size != PayloadFormat.HEADER_BYTES) {
            throw CryptoError.InvalidInput("Descriptor must decode to exactly ${PayloadFormat.HEADER_BYTES} bytes.")
          }
          bytes
        } catch (e: CryptoError) {
          null // malformed descriptor: still record the on/off flag, just without a descriptor
        }
      }
      VaultKeyManager.setEncryptionEnabled(context, enabled, descriptor)
      return@Function Unit
    }

    // Warms the one shared VaultKeyCache with an already-derived raw key,
    // for this device's currently configured TTL (see
    // setVaultKeyCacheTtlMinutes below) -- not a caller-supplied one. The
    // RN side calls this right after the JS vault session obtains a live
    // key (unlock, or right after turning encryption on). The same cache
    // also serves Autofill's FillRequest handler, which can't show a
    // BiometricPrompt itself and so can only ever consult what's already
    // warm here -- that's also populated this way, from
    // AutofillUnlockActivity after its own biometric unwrap.
    Function("cacheVaultKey") { vaultKeyBase64: String ->
      val context = appContext.reactContext ?: return@Function Unit
      try {
        val vaultKey = PayloadFormat.strictBase64Decode(vaultKeyBase64)
        VaultKeyManager.cacheVaultKey(context, vaultKey)
      } catch (e: CryptoError) {
        // Nothing sensible to do with a malformed key here -- just don't cache it.
      }
      return@Function Unit
    }

    // The JS side no longer holds the vault key itself between uses --
    // it asks here instead, every time it needs to decrypt something.
    // Null means "nothing cached right now" (expired, cleared, or never
    // set): the caller needs a fresh unlock, not a guess.
    Function("getCachedVaultKey") {
      return@Function VaultKeyManager.getCachedVaultKey()?.let { Base64.encodeToString(it, Base64.NO_WRAP) }
    }

    // Counterpart to cacheVaultKey -- call wherever the JS vault session
    // itself is cleared (lock, background timeout, turning encryption
    // off) so Autofill stops being able to decrypt the instant the main
    // app considers itself locked.
    Function("clearVaultKeyCache") {
      VaultKeyManager.clearVaultKeyCache()
      return@Function Unit
    }

    // The one TTL governing the shared cache above, for both the main app
    // and Autofill -- always one of 2, 5, 10, or 15 minutes (default 10).
    // A settings screen reads this to show the current choice.
    Function("getVaultKeyCacheTtlMinutes") { ->
      val context = appContext.reactContext ?: return@Function 10.0
      return@Function VaultKeyManager.getCacheTtlMinutes(context).toDouble()
    }

    // Throws (as a plain JS exception, not a rejected promise -- this is
    // a synchronous Function) if minutes isn't one of VaultKeyManager's
    // ALLOWED_CACHE_TTL_MINUTES (2, 5, 10, 15).
    Function("setVaultKeyCacheTtlMinutes") { minutes: Double ->
      val context = appContext.reactContext ?: return@Function Unit
      VaultKeyManager.setCacheTtlMinutes(context, minutes.toInt())
      return@Function Unit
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

    // Pure counterpart to decrypt(): no Keystore, no storage, no biometric
    // prompt. `descriptorBase64` is `DerivedKey.descriptor` from the TS
    // side (or PayloadFormat.strictBase64Encode(encodeHeader(...)) here) --
    // it must describe the same salt/KDF settings `vaultKeyBase64` was
    // derived with.
    AsyncFunction("encrypt") { plaintextUtf8: String, vaultKeyBase64: String, descriptorBase64: String, promise: Promise ->
      try {
        val vaultKey = PayloadFormat.strictBase64Decode(vaultKeyBase64)
        val header = PayloadFormat.decodeDescriptor(descriptorBase64)
        promise.resolve(VaultCipher.encryptString(plaintextUtf8, vaultKey, header))
      } catch (e: CryptoError) {
        promise.reject(errorCode(e), e.message, e)
      } catch (e: Throwable) {
        promise.reject("ERR_UNEXPECTED", e.message ?: "Unexpected error.", e)
      }
    }

    // Wraps `vaultKeyBase64` with the biometric-gated Keystore key and
    // persists the wrapped bytes + IV + descriptor (overwriting whatever
    // was stored before -- there's no separate "update" call). Shows a
    // biometric prompt (the RN side should call this right after the user
    // unlocks with their master password and opts in to biometric
    // autofill unlock).
    AsyncFunction("storeVaultKey") { vaultKeyBase64: String, descriptorBase64: String, promise: Promise ->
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
      val descriptor = try {
        val bytes = PayloadFormat.strictBase64Decode(descriptorBase64.trim())
        if (bytes.size != PayloadFormat.HEADER_BYTES) {
          throw CryptoError.InvalidInput("Descriptor must decode to exactly ${PayloadFormat.HEADER_BYTES} bytes.")
        }
        PayloadFormat.decodeHeader(bytes) // validates version/KDF id/params; what's stored is the raw bytes below
        bytes
      } catch (e: CryptoError) {
        promise.reject(errorCode(e), e.message, e)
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
        val wrappedKey = authorizedCipher.doFinal(vaultKey)
        VaultKeyManager.persistKey(
          context,
          VaultKeyManager.StoredVaultKey(wrappedKey, authorizedCipher.iv, descriptor),
        )
        promise.resolve(null)
      }
    }

    // Unwraps the stored vault key and hands both the raw key and its
    // descriptor back to JS (base64). Exists for testing / RN-side use,
    // NOT for the Autofill path (which calls VaultKeyManager + VaultCipher
    // directly in Kotlin, never crossing the JS bridge).
    AsyncFunction("unlockVaultKey") { promise: Promise ->
      unwrapVaultKey(promise) { vaultKey, descriptor ->
        promise.resolve(
          mapOf(
            "vaultKeyBase64" to Base64.encodeToString(vaultKey, Base64.NO_WRAP),
            "descriptorBase64" to Base64.encodeToString(descriptor, Base64.NO_WRAP),
          ),
        )
      }
    }

    // One call exercising the whole chain: biometric unwrap, then decrypt
    // -- the most direct way for an RN test screen to prove "Autofill's
    // decrypt path actually works on this device".
    AsyncFunction("decryptWithStoredKey") { payloadBase64: String, promise: Promise ->
      unwrapVaultKey(promise) { vaultKey, _ ->
        try {
          promise.resolve(VaultCipher.decryptToString(payloadBase64, vaultKey))
        } catch (e: CryptoError) {
          promise.reject(errorCode(e), e.message, e)
        }
      }
    }

    // Same idea for the encrypt direction -- "Autosave's encrypt path
    // actually works on this device". Uses the stored descriptor, so the
    // caller only has to supply the plaintext.
    AsyncFunction("encryptWithStoredKey") { plaintextUtf8: String, promise: Promise ->
      unwrapVaultKey(promise) { vaultKey, descriptor ->
        try {
          val header = PayloadFormat.decodeHeader(descriptor)
          promise.resolve(VaultCipher.encryptString(plaintextUtf8, vaultKey, header))
        } catch (e: CryptoError) {
          promise.reject(errorCode(e), e.message, e)
        }
      }
    }
  }

  /** Shared by unlockVaultKey, decryptWithStoredKey and encryptWithStoredKey. */
  private fun unwrapVaultKey(promise: Promise, onUnwrapped: (vaultKey: ByteArray, descriptor: ByteArray) -> Unit) {
    val context = appContext.reactContext
    val activity = appContext.currentActivity as? FragmentActivity
    if (context == null || activity == null) {
      promise.reject("ERR_NO_ACTIVITY", "No foreground activity to show the biometric prompt from.", null)
      return
    }

    val stored = VaultKeyManager.loadKey(context)
    if (stored == null) {
      promise.reject("ERR_NO_VAULT_KEY_STORED", "No vault key has been stored (call storeVaultKey first).", null)
      return
    }

    val cipher = try {
      VaultKeyManager.createUnwrapCipher(stored.iv)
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
        authorizedCipher.doFinal(stored.wrappedKey)
      } catch (e: Throwable) {
        // The wrapped bytes failed to authenticate under the Keystore key
        // (corrupted prefs, or a key mismatch) -- same remedy as
        // ERR_KEY_INVALIDATED: the stored blob is unusable, start over.
        VaultKeyManager.revoke(context)
        promise.reject("ERR_KEY_INVALIDATED", "Stored vault key could not be unwrapped.", e)
        return@authenticateAndRun
      }
      onUnwrapped(vaultKey, stored.descriptor)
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
