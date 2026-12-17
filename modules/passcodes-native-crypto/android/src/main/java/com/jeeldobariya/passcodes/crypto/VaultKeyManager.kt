package com.jeeldobariya.passcodes.crypto

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Wraps/unwraps the (already Argon2id-derived, by the RN side) 32-byte
 * vault key with a hardware-backed, biometric-gated Android Keystore
 * AES-256-GCM key. Only the WRAPPED (encrypted) key, its GCM IV, and its
 * plaintext (non-secret) descriptor are ever persisted -- never the raw
 * vault key (decision #3: "Never store the raw vault key in DataStore or
 * SQLite"). This module uses a plain SharedPreferences file instead (no
 * new dependency), which is fine: the wrapped key bytes are useless
 * without also passing the Keystore's own biometric gate, so the storage
 * mechanism itself doesn't need to be encrypted again -- and the
 * descriptor was never secret to begin with (see [StoredVaultKey]).
 *
 * The Keystore key requires a FRESH biometric authentication for every
 * single use (wrap AND unwrap) -- see getOrCreateSecretKey()'s
 * doc comment for why this only ever uses BIOMETRIC_STRONG, never
 * combined with DEVICE_CREDENTIAL like the existing (UI-only, no
 * CryptoObject) Autofill unlock gate in
 * modules/passcodes-autofill-service does.
 */
object VaultKeyManager {
  private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
  private const val KEYSTORE_ALIAS = "passcodes_vault_key_wrap"
  private const val TRANSFORMATION = "${KeyProperties.KEY_ALGORITHM_AES}/${KeyProperties.BLOCK_MODE_GCM}/${KeyProperties.ENCRYPTION_PADDING_NONE}"
  private const val GCM_TAG_BITS = 128

  private const val PREFS_NAME = "passcodes_native_crypto_vault_key"
  private const val PREF_WRAPPED_KEY = "wrapped_key"
  private const val PREF_IV = "iv"
  private const val PREF_DESCRIPTOR = "descriptor"

  // These two mirror the JS-side "is field-level encryption on" setting
  // (features/settings-store) and are intentionally separate from the
  // wrapped-key entries above: a user can turn encryption on before ever
  // opting in to biometric Autofill unlock, and revoke()ing the wrapped
  // key (opting back out) must not make it look like encryption itself
  // turned off. See setEncryptionEnabled/isEncryptionEnabled/getDescriptor.
  private const val PREF_ENCRYPTION_ENABLED = "encryption_enabled"
  private const val PREF_ENCRYPTION_DESCRIPTOR = "encryption_descriptor"

  class KeyInvalidatedException(cause: Throwable) :
    Exception(
      "The Keystore key was invalidated (e.g. a new fingerprint/face was " +
        "enrolled, or the screen lock was disabled). The stored vault key " +
        "can no longer be unwrapped; call revoke() then storeVaultKey() " +
        "again after the user re-authenticates with their master password.",
      cause,
    )

  /**
   * Everything persisted for one vault key. [wrappedKey]+[iv] are useless
   * without the Keystore's own biometric gate; [descriptor] (the plain
   * HEADER_BYTES header -- salt + KDF settings) is NOT secret and is
   * stored alongside only so `VaultCipher.encrypt` always has the right
   * header to use without the RN side re-supplying it every call.
   */
  data class StoredVaultKey(val wrappedKey: ByteArray, val iv: ByteArray, val descriptor: ByteArray)

  private fun keyStore(): KeyStore =
    KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }

  /**
   * Creates the Keystore key on first use. Deliberately BIOMETRIC_STRONG
   * only (never combined with device credential): this key gates actual
   * key-wrapping cryptography via BiometricPrompt.CryptoObject, and
   * combining a crypto-bound key with DEVICE_CREDENTIAL authenticators is
   * unsupported (throws) on API < 30 and adds unnecessary ambiguity on
   * API 30+. This is a stricter guarantee than the Autofill module's
   * existing "tap to unlock" gate, which is UI-only today and so can
   * freely allow DEVICE_CREDENTIAL as a fallback.
   *
   * `timeout = 0` (API 30+) / `validityDurationSeconds = -1` (older) both
   * mean "every single use of this key needs its own fresh biometric
   * authentication", enforced by binding the Cipher to a
   * BiometricPrompt.CryptoObject rather than a time window.
   */
  private fun getOrCreateSecretKey(): SecretKey {
    val existing = keyStore().getKey(KEYSTORE_ALIAS, null) as? SecretKey
    if (existing != null) return existing

    val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
    val specBuilder = KeyGenParameterSpec.Builder(
      KEYSTORE_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setUserAuthenticationRequired(true)
      .setInvalidatedByBiometricEnrollment(true)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      specBuilder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
    } else {
      @Suppress("DEPRECATION")
      specBuilder.setUserAuthenticationValidityDurationSeconds(-1)
    }

    keyGenerator.init(specBuilder.build())
    return keyGenerator.generateKey()
  }

  /**
   * A Cipher initialised for ENCRYPT_MODE, NOT YET authorized -- pass it
   * to a BiometricPrompt.CryptoObject and only call doFinal() on the
   * Cipher BiometricPrompt hands back after success (see
   * PasscodesNativeCryptoModule.kt).
   *
   * @throws KeyInvalidatedException if the Keystore key was invalidated
   * since it was created (new biometric enrolled, lock screen removed).
   */
  fun createWrapCipher(): Cipher {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    try {
      cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
    } catch (e: KeyPermanentlyInvalidatedException) {
      throw KeyInvalidatedException(e)
    }
    return cipher
  }

  /**
   * A Cipher initialised for DECRYPT_MODE with the stored IV, not yet
   * authorized -- same CryptoObject pattern as [createWrapCipher].
   *
   * @throws KeyInvalidatedException see [createWrapCipher].
   */
  fun createUnwrapCipher(iv: ByteArray): Cipher {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    try {
      cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
    } catch (e: KeyPermanentlyInvalidatedException) {
      throw KeyInvalidatedException(e)
    }
    return cipher
  }

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  /** Overwrites whatever was previously stored, if anything -- callers never need to clear first. */
  fun persistKey(context: Context, key: StoredVaultKey) {
    prefs(context).edit()
      .putString(PREF_WRAPPED_KEY, Base64.encodeToString(key.wrappedKey, Base64.NO_WRAP))
      .putString(PREF_IV, Base64.encodeToString(key.iv, Base64.NO_WRAP))
      .putString(PREF_DESCRIPTOR, Base64.encodeToString(key.descriptor, Base64.NO_WRAP))
      .apply()
  }

  /** Null if nothing is stored, or if an older version stored a key without a descriptor. */
  fun loadKey(context: Context): StoredVaultKey? {
    val stored = prefs(context)
    val wrappedKeyB64 = stored.getString(PREF_WRAPPED_KEY, null) ?: return null
    val ivB64 = stored.getString(PREF_IV, null) ?: return null
    val descriptorB64 = stored.getString(PREF_DESCRIPTOR, null) ?: return null
    return StoredVaultKey(
      Base64.decode(wrappedKeyB64, Base64.NO_WRAP),
      Base64.decode(ivB64, Base64.NO_WRAP),
      Base64.decode(descriptorB64, Base64.NO_WRAP),
    )
  }

  fun isStored(context: Context): Boolean = loadKey(context) != null

  /**
   * Clears the persisted wrapped key AND deletes the Keystore key itself,
   * so a revoked key cannot be unwrapped even if the wrapped bytes were
   * somehow recovered. The RN side must call storeVaultKey() again (after
   * the user re-authenticates with their master password) to re-enable
   * biometric unlock.
   *
   * Deliberately leaves PREF_ENCRYPTION_ENABLED/PREF_ENCRYPTION_DESCRIPTOR
   * untouched: revoking biometric Autofill unlock is not the same thing
   * as turning field-level encryption off, and this module must not make
   * Autofill start treating ciphertext columns as plain text just because
   * the wrapped key went away.
   */
  fun revoke(context: Context) {
    prefs(context).edit()
      .remove(PREF_WRAPPED_KEY)
      .remove(PREF_IV)
      .remove(PREF_DESCRIPTOR)
      .apply()
    runCatching { keyStore().deleteEntry(KEYSTORE_ALIAS) }
  }

  /**
   * Mirrors the JS-side "is field-level encryption on" setting
   * (features/settings-store's feat_enc_isEncryptionEnabled) so native
   * Autofill code can check it without depending on expo-sqlite/kv-store's
   * storage layout. Independent of [isStored] -- see the field comments
   * above. [descriptor] is the plain HEADER_BYTES header (salt + KDF
   * settings); pass null when disabling (nothing left to describe).
   *
   * Call via PasscodesNativeCryptoModule.setEncryptionEnabled, itself
   * called from features/vault/migration.ts right after the JS side's
   * own setEncryptionState(...) has already succeeded.
   *
   * Uses `commit()` (synchronous), not `apply()`, deliberately: this flag
   * is what every Autofill read/write trusts to decide "is a column
   * ciphertext or plain text", so it must be durable the instant this
   * call returns rather than racing an async disk write against the app
   * being backgrounded/killed moments later (exactly what happens in
   * practice -- the user flips this in Settings, then immediately
   * switches to another app to test Autofill). This function is only
   * ever called from an interactive Settings action, never a hot path,
   * so the small synchronous-write cost is the right trade here.
   */
  fun setEncryptionEnabled(context: Context, enabled: Boolean, descriptor: ByteArray?) {
    prefs(context).edit().apply {
      putBoolean(PREF_ENCRYPTION_ENABLED, enabled)
      if (descriptor != null) {
        putString(PREF_ENCRYPTION_DESCRIPTOR, Base64.encodeToString(descriptor, Base64.NO_WRAP))
      } else {
        remove(PREF_ENCRYPTION_DESCRIPTOR)
      }
    }.commit()
  }

  /**
   * Whether Autofill should treat username/password/notes as ciphertext
   * at all. False (the default) means every existing install sees zero
   * behaviour change -- this must stay false until the RN side explicitly
   * calls setEncryptionEnabled(true, ...).
   */
  fun isEncryptionEnabled(context: Context): Boolean =
    prefs(context).getBoolean(PREF_ENCRYPTION_ENABLED, false)

  /**
   * The header (salt + KDF params) new rows should be encrypted with.
   * Prefers the wrapped-key's own descriptor (set together with it, so
   * the two always agree) and falls back to the standalone one recorded
   * by [setEncryptionEnabled] -- the wrapped key may not exist yet even
   * though encryption is already on. Null if neither is stored.
   */
  fun getDescriptor(context: Context): ByteArray? {
    loadKey(context)?.let { return it.descriptor }
    val descriptorB64 = prefs(context).getString(PREF_ENCRYPTION_DESCRIPTOR, null) ?: return null
    return Base64.decode(descriptorB64, Base64.NO_WRAP)
  }

  // --- Shared vault-key cache (VaultKeyCache) -------------------------
  //
  // One in-memory cache, one TTL, used identically by the main app's own
  // unlock flow and by Autofill -- neither owns its own timeout anymore.
  // The main app and Autofill run in the same Android process (no
  // android:process override anywhere in this project), so this is a
  // literal single shared instance, not just matching configuration.

  private const val PREF_CACHE_TTL_MINUTES = "cache_ttl_minutes"
  private const val DEFAULT_CACHE_TTL_MINUTES = 10
  val ALLOWED_CACHE_TTL_MINUTES = setOf(2, 5, 10, 15)

  /**
   * The one TTL (in minutes) governing [VaultKeyCache], however it was
   * populated. Always one of [ALLOWED_CACHE_TTL_MINUTES]; an unset or
   * corrupted value reads back as [DEFAULT_CACHE_TTL_MINUTES] rather than
   * ever returning something a caller didn't ask for.
   */
  fun getCacheTtlMinutes(context: Context): Int {
    val stored = prefs(context).getInt(PREF_CACHE_TTL_MINUTES, DEFAULT_CACHE_TTL_MINUTES)
    return if (stored in ALLOWED_CACHE_TTL_MINUTES) stored else DEFAULT_CACHE_TTL_MINUTES
  }

  fun getCacheTtlMillis(context: Context): Long = getCacheTtlMinutes(context) * 60_000L

  /**
   * @throws IllegalArgumentException if [minutes] isn't one of
   * [ALLOWED_CACHE_TTL_MINUTES] (2, 5, 10, or 15).
   */
  fun setCacheTtlMinutes(context: Context, minutes: Int) {
    require(minutes in ALLOWED_CACHE_TTL_MINUTES) {
      "Vault key cache TTL must be one of $ALLOWED_CACHE_TTL_MINUTES minutes, got $minutes"
    }
    prefs(context).edit().putInt(PREF_CACHE_TTL_MINUTES, minutes).apply()
  }

  /**
   * Caches [key] in [VaultKeyCache] for this device's currently configured
   * TTL. The one call site both the main app's unlock flow and
   * Autofill's own biometric unwrap should use -- neither decides its own
   * timeout, so a fingerprint scan for either concern covers the other
   * for the same window.
   */
  fun cacheVaultKey(context: Context, key: ByteArray) {
    VaultKeyCache.set(key, getCacheTtlMillis(context))
  }

  /** The cached key, or null if nothing is cached right now or it has expired. */
  fun getCachedVaultKey(): ByteArray? = VaultKeyCache.get()

  fun clearVaultKeyCache() {
    VaultKeyCache.clear()
  }
}
