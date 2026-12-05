package com.jeeldobariya.passcodes.crypto

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Port of `src/features/crypto/constants.ts` and `format.ts`. Pure JVM code,
 * no native/libsodium dependency -- this is the byte-layout half only.
 *
 * Payload layout (all integers big-endian), identical to the TypeScript
 * side (see FORMAT.md and constants.ts/format.ts for the authoritative
 * spec; keep this file in sync by hand, there is no codegen):
 *
 *   offset    size  field
 *        0       1  format version            (2)
 *        1       1  KDF id                    (1 = Argon2id v1.3)
 *        2       4  opsLimit                  (Argon2 passes)
 *        6       4  memLimitKiB               (Argon2 memory in KiB)
 *       10      16  salt
 *       26      24  nonce                     (XChaCha20-Poly1305)
 *       50  26+n+16 ciphertext of (header || plaintext), + Poly1305 tag
 */
object PayloadFormat {
  const val FORMAT_VERSION: Int = 2
  const val KDF_ARGON2ID13: Int = 1

  const val SALT_BYTES: Int = 16
  const val NONCE_BYTES: Int = 24
  const val KEY_BYTES: Int = 32
  const val TAG_BYTES: Int = 16

  /** version(1) + kdfId(1) + opsLimit(4) + memLimitKiB(4) + salt(16) */
  const val HEADER_BYTES: Int = 26

  /** Ciphertext holds the header again (checked on decrypt) plus the tag, at minimum. */
  const val MIN_PAYLOAD_BYTES: Int = HEADER_BYTES + NONCE_BYTES + HEADER_BYTES + TAG_BYTES

  /** Same range as constants.ts's KDF_LIMITS: stops a tampered payload weakening the KDF or OOM-ing the device. */
  const val MIN_OPS_LIMIT: Int = 2
  const val MAX_OPS_LIMIT: Int = 8
  const val MIN_MEM_LIMIT_KIB: Int = 19 * 1024
  const val MAX_MEM_LIMIT_KIB: Int = 128 * 1024

  data class KdfParams(val opsLimit: Int, val memLimitKiB: Int)

  data class PayloadHeader(
    val version: Int,
    val kdfId: Int,
    val params: KdfParams,
    val salt: ByteArray,
  )

  data class ParsedPayload(
    val header: PayloadHeader,
    /** The first HEADER_BYTES bytes exactly as stored (checked back after decrypt). */
    val headerBytes: ByteArray,
    val nonce: ByteArray,
    /** Ciphertext with the 16-byte tag appended. */
    val ciphertext: ByteArray,
  )

  fun assertSafeKdfParams(params: KdfParams) {
    if (params.opsLimit < MIN_OPS_LIMIT ||
      params.opsLimit > MAX_OPS_LIMIT ||
      params.memLimitKiB < MIN_MEM_LIMIT_KIB ||
      params.memLimitKiB > MAX_MEM_LIMIT_KIB
    ) {
      throw CryptoError.UnsafeKdfParams(
        "Argon2 parameters out of range (opsLimit $MIN_OPS_LIMIT-$MAX_OPS_LIMIT, " +
          "memLimitKiB $MIN_MEM_LIMIT_KIB-$MAX_MEM_LIMIT_KIB).",
      )
    }
  }

  fun decodeHeader(bytes: ByteArray): PayloadHeader {
    if (bytes.size < HEADER_BYTES) {
      throw CryptoError.InvalidPayload("Payload header is truncated.")
    }
    val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN)
    val version = bytes[0].toInt() and 0xFF
    val kdfId = bytes[1].toInt() and 0xFF
    if (version != FORMAT_VERSION) {
      throw CryptoError.UnsupportedVersion("Unsupported payload version $version.")
    }
    if (kdfId != KDF_ARGON2ID13) {
      throw CryptoError.UnsupportedVersion("Unsupported KDF id $kdfId.")
    }
    val opsLimit = buffer.getInt(2)
    val memLimitKiB = buffer.getInt(6)
    val params = KdfParams(opsLimit, memLimitKiB)
    assertSafeKdfParams(params)
    val salt = bytes.copyOfRange(10, 10 + SALT_BYTES)
    return PayloadHeader(version, kdfId, params, salt)
  }

  /** Inverse of [decodeHeader]. Used by `VaultCipher.encrypt` to build a new payload's header. */
  fun encodeHeader(header: PayloadHeader): ByteArray {
    if (header.salt.size != SALT_BYTES) {
      throw CryptoError.InvalidInput("Salt must be $SALT_BYTES bytes.")
    }
    val out = ByteArray(HEADER_BYTES)
    out[0] = header.version.toByte()
    out[1] = header.kdfId.toByte()
    ByteBuffer.wrap(out).order(ByteOrder.BIG_ENDIAN).apply {
      putInt(2, header.params.opsLimit)
      putInt(6, header.params.memLimitKiB)
    }
    header.salt.copyInto(out, 10)
    return out
  }

  /**
   * Decodes a "descriptor" -- base64 of a bare HEADER_BYTES header, as
   * produced by `DerivedKey.descriptor`/`readDescriptor()` on the
   * TypeScript side. This is the non-secret counterpart to the vault key:
   * callers persist it next to the wrapped key (see VaultKeyManager) so a
   * new payload can be encrypted with the same salt/KDF settings as the
   * ones the key was actually derived with.
   */
  fun decodeDescriptor(descriptorBase64: String): PayloadHeader {
    val bytes = strictBase64Decode(descriptorBase64.trim())
    if (bytes.size != HEADER_BYTES) {
      throw CryptoError.InvalidInput("Descriptor must decode to exactly $HEADER_BYTES bytes.")
    }
    return decodeHeader(bytes)
  }

  /** Decodes base64 text into its header, nonce and ciphertext. Does no cryptography. */
  fun parsePayload(text: String): ParsedPayload {
    val bytes = strictBase64Decode(text.trim())
    if (bytes.size < MIN_PAYLOAD_BYTES) {
      throw CryptoError.InvalidPayload("Payload is too short.")
    }
    val header = decodeHeader(bytes)
    val headerBytes = bytes.copyOfRange(0, HEADER_BYTES)
    val nonce = bytes.copyOfRange(HEADER_BYTES, HEADER_BYTES + NONCE_BYTES)
    val ciphertext = bytes.copyOfRange(HEADER_BYTES + NONCE_BYTES, bytes.size)
    return ParsedPayload(header, headerBytes, nonce, ciphertext)
  }

  // Standard alphabet (RFC 4648 section 4) with '=' padding, no line breaks.
  // Hand-rolled (not android.util.Base64 or java.util.Base64) so this object
  // is plain Kotlin/JVM with no Android-framework or minSdk dependency, and
  // so it is exactly as strict as base64Decode() in encoding.ts: malformed
  // input throws instead of being silently "repaired".
  private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  private val LOOKUP = IntArray(128) { -1 }.also { lookup ->
    for (i in ALPHABET.indices) lookup[ALPHABET[i].code] = i
  }
  private val STRICT_BASE64_PATTERN = Regex("^[A-Za-z0-9+/]+={0,2}\$")

  fun strictBase64Decode(text: String): ByteArray {
    if (text.isEmpty() || text.length % 4 != 0 || !STRICT_BASE64_PATTERN.matches(text)) {
      throw CryptoError.InvalidPayload("Payload is not valid base64.")
    }
    val pad = when {
      text.endsWith("==") -> 2
      text.endsWith("=") -> 1
      else -> 0
    }
    val out = ByteArray((text.length / 4) * 3 - pad)
    var o = 0
    var i = 0
    while (i < text.length) {
      val a = LOOKUP[text[i].code]
      val b = LOOKUP[text[i + 1].code]
      val c = if (text[i + 2] == '=') 0 else LOOKUP[text[i + 2].code]
      val d = if (text[i + 3] == '=') 0 else LOOKUP[text[i + 3].code]
      val n = (a shl 18) or (b shl 12) or (c shl 6) or d
      if (o < out.size) out[o++] = ((n shr 16) and 0xFF).toByte()
      if (o < out.size) out[o++] = ((n shr 8) and 0xFF).toByte()
      if (o < out.size) out[o++] = (n and 0xFF).toByte()
      i += 4
    }
    return out
  }

  /** Inverse of [strictBase64Decode]. Needed by `VaultCipher.encrypt` to produce a payload string. */
  fun strictBase64Encode(bytes: ByteArray): String {
    val out = StringBuilder(((bytes.size + 2) / 3) * 4)
    var i = 0
    while (i < bytes.size) {
      val b0 = bytes[i].toInt() and 0xFF
      val b1 = if (i + 1 < bytes.size) bytes[i + 1].toInt() and 0xFF else 0
      val b2 = if (i + 2 < bytes.size) bytes[i + 2].toInt() and 0xFF else 0
      val n = (b0 shl 16) or (b1 shl 8) or b2
      out.append(ALPHABET[(n shr 18) and 0x3F])
      out.append(ALPHABET[(n shr 12) and 0x3F])
      out.append(if (i + 1 < bytes.size) ALPHABET[(n shr 6) and 0x3F] else '=')
      out.append(if (i + 2 < bytes.size) ALPHABET[n and 0x3F] else '=')
      i += 3
    }
    return out.toString()
  }

  fun bytesEqual(a: ByteArray, b: ByteArray): Boolean {
    if (a.size != b.size) return false
    var diff = 0
    // Not strictly constant-time (JIT may still short-circuit), but the real
    // authentication is the AEAD tag check inside libsodium; this is only a
    // secondary header-prefix comparison, same as bytesEqual() in encoding.ts.
    for (i in a.indices) diff = diff or (a[i].toInt() xor b[i].toInt())
    return diff == 0
  }
}
