package com.jeeldobariya.passcodes.crypto

/**
 * Mirrors the subset of `features/crypto/errors.ts`'s codes this module
 * needs. Messages are fixed, non-sensitive strings only -- never include
 * payload bytes, keys or any decrypted content.
 */
sealed class CryptoError(message: String) : Exception(message) {
  class InvalidInput(message: String) : CryptoError(message)
  class InvalidPayload(message: String) : CryptoError(message)
  class UnsupportedVersion(message: String) : CryptoError(message)
  class UnsafeKdfParams(message: String) : CryptoError(message)

  /**
   * Wrong password/key, or tampered data. Deliberately generic (matches
   * DecryptionError in errors.ts): never distinguishes "wrong password" from
   * "corrupted file" to an attacker.
   */
  class DecryptionFailed :
    CryptoError("Could not decrypt: wrong key, or the data was modified.")
}
