package com.jeeldobariya.passcodes.crypto

import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets

/**
 * Public product API of this module (so far): decrypt a Passcodes V2
 * payload given an already-derived 32-byte vault key.
 *
 * Deliberately does NOT take a password. Argon2id key derivation stays on
 * the React Native side for now (see android/README.md); the native
 * Autofill/biometric path is expected to obtain the raw key bytes by
 * unwrapping an Android-Keystore-protected blob (a later milestone), not by
 * deriving it here. `NativeSodium.cryptoPwhash` exists at the JNI layer
 * already (for the instrumented cross-platform vector test), but nothing in
 * this file calls it.
 *
 * Mirrors `features/crypto/core.ts`'s `open()` exactly: the header is bound
 * to the ciphertext by being re-encrypted as its first HEADER_BYTES, not
 * passed as AEAD associated data (see that file's comment for why). A
 * header mismatch after a successful AEAD decrypt is treated exactly like a
 * failed decrypt.
 */
object VaultCipher {
  /**
   * Decrypts a base64 Passcodes V2 payload to raw plaintext bytes.
   *
   * @throws CryptoError.InvalidPayload if the payload is malformed/too short/not valid base64.
   * @throws CryptoError.UnsupportedVersion if the version or KDF id isn't one this code understands.
   * @throws CryptoError.UnsafeKdfParams if the header's Argon2 cost is outside the accepted range.
   * @throws CryptoError.DecryptionFailed for a wrong key or tampered data.
   */
  fun decrypt(payloadBase64: String, vaultKey: ByteArray): ByteArray {
    if (vaultKey.size != PayloadFormat.KEY_BYTES) {
      throw CryptoError.InvalidInput("Vault key must be ${PayloadFormat.KEY_BYTES} bytes.")
    }

    // Cheap format checks first, before touching the native library.
    val parsed = PayloadFormat.parsePayload(payloadBase64)

    NativeSodium.ensureInitialized()
    val decrypted = NativeSodium.cryptoAeadXChaCha20Poly1305IetfDecrypt(
      parsed.ciphertext,
      parsed.nonce,
      vaultKey,
    ) ?: throw CryptoError.DecryptionFailed()

    if (decrypted.size < parsed.headerBytes.size) {
      throw CryptoError.DecryptionFailed()
    }
    val decryptedHeaderPrefix = decrypted.copyOfRange(0, parsed.headerBytes.size)
    if (!PayloadFormat.bytesEqual(decryptedHeaderPrefix, parsed.headerBytes)) {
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
    val bytes = decrypt(payloadBase64, vaultKey)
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
