package com.jeeldobariya.passcodes.crypto

/**
 * Thin 1:1 JNI bindings to passcodes_native_crypto.cpp / libsodium.
 *
 * Do not call these directly from product code except through VaultCipher
 * (or, for cryptoPwhash, the instrumented cross-platform vector test) --
 * they do no validation beyond what libsodium itself enforces.
 */
object NativeSodium {
  @Volatile
  private var initialized = false

  init {
    System.loadLibrary("passcodes_native_crypto")
  }

  /** Must succeed before any other call in this object is made. Idempotent. */
  @Synchronized
  fun ensureInitialized() {
    if (initialized) return
    val result = sodiumInit()
    if (result < 0) {
      throw IllegalStateException("libsodium failed to initialize on this device/ABI.")
    }
    initialized = true
  }

  private external fun sodiumInit(): Int

  /**
   * Argon2id key derivation (libsodium crypto_pwhash, ARGON2ID13). Returns a
   * 32-byte key, or null if derivation failed (e.g. not enough memory for
   * memLimitBytes). Exposed for the instrumented vector test only right now
   * -- see android/README.md for why Argon2id is not yet a public Kotlin API.
   */
  external fun cryptoPwhash(
    password: ByteArray,
    salt: ByteArray,
    opsLimit: Int,
    memLimitBytes: Long,
  ): ByteArray?

  /**
   * XChaCha20-Poly1305 IETF decrypt. `ciphertext` includes the 16-byte
   * Poly1305 tag. Associated data is always empty (see
   * passcodes_native_crypto.cpp's doc comment for why). Returns null on any
   * authentication failure -- treat exactly like a wrong key.
   */
  external fun cryptoAeadXChaCha20Poly1305IetfDecrypt(
    ciphertext: ByteArray,
    nonce: ByteArray,
    key: ByteArray,
  ): ByteArray?
}
