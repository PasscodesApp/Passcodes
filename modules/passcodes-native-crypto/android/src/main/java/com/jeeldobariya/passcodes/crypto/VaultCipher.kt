package com.jeeldobariya.passcodes.crypto

import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.security.SecureRandom

/**
 * Encrypts/decrypts a Passcodes V2 payload given an already-derived
 * 32-byte vault key. Mirrors `features/crypto/core.ts`'s `seal()`/`open()`
 * exactly, including the header-as-ciphertext-prefix construction (see
 * that file's doc comment for why it isn't passed as AEAD associated
 * data). This is the module's whole public API for Autofill/Autosave to
 * call directly in Kotlin.
 *
 * Deliberately takes no password: Argon2id stays on the React Native side
 * for now (`NativeSodium.cryptoPwhash` exists at the JNI layer only, for
 * the cross-platform vector test -- see android/README.md).
 */
object VaultCipher {
  private val secureRandom = SecureRandom()

  /**
   * Decrypts a base64 Passcodes V2 payload to raw plaintext bytes.
   *
   * @throws CryptoError.InvalidPayload if the payload is malformed/too short/not valid base64.
   * @throws CryptoError.UnsupportedVersion if the version or KDF id isn't one this code understands.
   * @throws CryptoError.UnsafeKdfParams if the header's Argon2 cost is outside the accepted range.
   * @throws CryptoError.DecryptionFailed for a wrong key or tampered data.
   */
  fun decrypt(payloadBase64: String, vaultKey: ByteArray): ByteArray {
    requireKeyLength(vaultKey)

    // Cheap format checks first, before touching the native library.
    val parsed = PayloadFormat.parsePayload(payloadBase64)

    NativeSodium.ensureInitialized()
    val decrypted = NativeSodium.cryptoAeadXChaCha20Poly1305IetfDecrypt(
      parsed.ciphertext,
      parsed.nonce,
      vaultKey,
    ) ?: throw CryptoError.DecryptionFailed()

    if (decrypted.size < parsed.headerBytes.size ||
      !PayloadFormat.bytesEqual(decrypted.copyOfRange(0, parsed.headerBytes.size), parsed.headerBytes)
    ) {
      throw CryptoError.DecryptionFailed()
    }

    return decrypted.copyOfRange(parsed.headerBytes.size, decrypted.size)
  }

  /**
   * Convenience wrapper: decrypts to a UTF-8 string. Use [decrypt] for binary
   * data. Strict like utf8Decode() in encoding.ts: malformed UTF-8 throws
   * rather than being silently replaced with U+FFFD (java.lang.String's
   * default `String(bytes, charset)` constructor would do that instead).
   */
  fun decryptToString(payloadBase64: String, vaultKey: ByteArray): String {
    return decodeUtf8Strict(decrypt(payloadBase64, vaultKey))
  }

  /**
   * Encrypts `plaintext` into a new base64 Passcodes V2 payload, using a
   * fresh random nonce. `header` carries the same salt/KDF settings the
   * vault key was derived with (its `header.salt` is NOT re-checked
   * against anything -- callers must pass the header that actually
   * matches `vaultKey`, normally `PayloadFormat.decodeDescriptor(...)` of
   * whatever descriptor was stored alongside it; see VaultKeyManager).
   *
   * @throws CryptoError.InvalidInput if `vaultKey` isn't [PayloadFormat.KEY_BYTES] long.
   */
  fun encrypt(plaintext: ByteArray, vaultKey: ByteArray, header: PayloadFormat.PayloadHeader): String {
    requireKeyLength(vaultKey)
    PayloadFormat.assertSafeKdfParams(header.params)

    val headerBytes = PayloadFormat.encodeHeader(header)
    val nonce = ByteArray(PayloadFormat.NONCE_BYTES).also { secureRandom.nextBytes(it) }

    NativeSodium.ensureInitialized()
    val ciphertext = NativeSodium.cryptoAeadXChaCha20Poly1305IetfEncrypt(
      headerBytes + plaintext,
      nonce,
      vaultKey,
    ) ?: throw CryptoError.InvalidInput("Encryption failed unexpectedly.")

    return PayloadFormat.strictBase64Encode(headerBytes + nonce + ciphertext)
  }

  /** Convenience wrapper: encrypts a UTF-8 string. Use [encrypt] for binary data. */
  fun encryptString(plaintext: String, vaultKey: ByteArray, header: PayloadFormat.PayloadHeader): String {
    return encrypt(plaintext.toByteArray(StandardCharsets.UTF_8), vaultKey, header)
  }

  private fun requireKeyLength(vaultKey: ByteArray) {
    if (vaultKey.size != PayloadFormat.KEY_BYTES) {
      throw CryptoError.InvalidInput("Vault key must be ${PayloadFormat.KEY_BYTES} bytes.")
    }
  }

  private fun decodeUtf8Strict(bytes: ByteArray): String {
    val decoder = StandardCharsets.UTF_8.newDecoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT)
    return try {
      decoder.decode(ByteBuffer.wrap(bytes)).toString()
    } catch (e: Exception) {
      throw CryptoError.InvalidInput(
        "Decrypted data is not valid UTF-8 text. Use decrypt() for binary data.",
      )
    }
  }
}
