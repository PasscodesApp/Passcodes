package com.jeeldobariya.passcodes.crypto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure-JVM tests: no native library, no Android framework, no emulator
 * needed -- just the header/base64 parsing logic (PayloadFormat.kt), run
 * against the SAME known-answer payload as `features/crypto/vectors.ts`
 * (VECTOR.payload), so this is checked against real, previously-generated
 * bytes rather than only round-tripping this file's own encoder.
 *
 * NOTE: not yet run in this environment -- no `kotlinc`/Gradle available
 * here. The expected hex values below were independently derived by
 * base64-decoding VECTOR.payload with Python's stdlib `base64` module and
 * slicing by the documented offsets, not by running this Kotlin code. See
 * android/README.md.
 */
class PayloadFormatTest {
  // From src/features/crypto/vectors.ts
  private val vectorPayload =
    "AgEAAAADAAEAAAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4fICEiIyQlJidJOKUgqCF57xjA52krpYTgxJzaTI8WtIFj+e0lrcky3s9e/EMBsjHP5flVCTCA1N4f/x1LH8jEBXw+z8+2sstZudDBZg26BlUm"

  private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

  private fun hexToBytes(hex: String): ByteArray =
    ByteArray(hex.length / 2) { i -> ((Character.digit(hex[i * 2], 16) shl 4) + Character.digit(hex[i * 2 + 1], 16)).toByte() }

  @Test
  fun `parses the real cross-platform vector's header, nonce and ciphertext`() {
    val parsed = PayloadFormat.parsePayload(vectorPayload)

    assertEquals(2, parsed.header.version)
    assertEquals(1, parsed.header.kdfId)
    assertEquals(3, parsed.header.params.opsLimit)
    assertEquals(65536, parsed.header.params.memLimitKiB)
    assertEquals("000102030405060708090a0b0c0d0e0f", hex(parsed.header.salt))

    assertEquals(26, parsed.headerBytes.size)
    assertEquals("02010000000300010000000102030405060708090a0b0c0d0e0f", hex(parsed.headerBytes))

    assertEquals(24, parsed.nonce.size)
    assertEquals("101112131415161718191a1b1c1d1e1f2021222324252627", hex(parsed.nonce))

    assertEquals(73, parsed.ciphertext.size) // 26 (re-encrypted header) + 31 (plaintext) + 16 (tag)
  }

  @Test
  fun `encodeHeader then decodeHeader round-trips`() {
    val salt = hexToBytes("000102030405060708090a0b0c0d0e0f")
    val header = PayloadFormat.PayloadHeader(
      version = PayloadFormat.FORMAT_VERSION,
      kdfId = PayloadFormat.KDF_ARGON2ID13,
      params = PayloadFormat.KdfParams(opsLimit = 3, memLimitKiB = 65536),
      salt = salt,
    )
    val encoded = PayloadFormat.encodeHeader(header)
    assertEquals(PayloadFormat.HEADER_BYTES, encoded.size)
    assertArrayEquals(parsedVectorHeaderBytes(), encoded) // same bytes as the real vector's header

    val decoded = PayloadFormat.decodeHeader(encoded)
    assertEquals(header.version, decoded.version)
    assertEquals(header.kdfId, decoded.kdfId)
    assertEquals(header.params, decoded.params)
    assertArrayEquals(header.salt, decoded.salt)
  }

  @Test
  fun `decodeDescriptor accepts a base64 header and rejects the wrong length`() {
    val headerBytes = parsedVectorHeaderBytes()
    val descriptorBase64 = PayloadFormat.strictBase64Encode(headerBytes)

    val decoded = PayloadFormat.decodeDescriptor(descriptorBase64)
    assertArrayEquals(headerBytes, PayloadFormat.encodeHeader(decoded))

    assertThrows(CryptoError.InvalidInput::class.java) {
      PayloadFormat.decodeDescriptor(PayloadFormat.strictBase64Encode(headerBytes.copyOf(headerBytes.size - 1)))
    }
  }

  @Test
  fun `strictBase64Encode then strictBase64Decode round-trips for every padding length`() {
    // Covers all three padding cases (0, 1, 2 bytes of '=') same as the
    // external Python simulation this was verified against before being
    // wired into VaultCipher.encrypt. Starts at 1, not 0: strictBase64Encode
    // of an empty array is "" and strictBase64Decode intentionally rejects
    // "" (not valid base64 input), matching encoding.ts -- no production
    // caller ever encodes zero bytes (header+nonce+ciphertext is never
    // empty), so that's not exercised here.
    for (length in 1..10) {
      val bytes = ByteArray(length) { it.toByte() }
      val decoded = PayloadFormat.strictBase64Decode(PayloadFormat.strictBase64Encode(bytes))
      assertArrayEquals(bytes, decoded)
    }
  }

  private fun parsedVectorHeaderBytes(): ByteArray = PayloadFormat.parsePayload(vectorPayload).headerBytes

  @Test
  fun `rejects a truncated payload`() {
    assertThrows(CryptoError.InvalidPayload::class.java) {
      PayloadFormat.parsePayload("AAAA")
    }
  }

  @Test
  fun `rejects an unsupported format version`() {
    val badHeader = ByteArray(PayloadFormat.HEADER_BYTES)
    badHeader[0] = 1 // version 1 never shipped; this code only understands version 2
    badHeader[1] = PayloadFormat.KDF_ARGON2ID13.toByte()
    assertThrows(CryptoError.UnsupportedVersion::class.java) {
      PayloadFormat.decodeHeader(badHeader)
    }
  }

  @Test
  fun `rejects KDF parameters outside the accepted range`() {
    assertThrows(CryptoError.UnsafeKdfParams::class.java) {
      PayloadFormat.assertSafeKdfParams(PayloadFormat.KdfParams(opsLimit = 1, memLimitKiB = 65536))
    }
    assertThrows(CryptoError.UnsafeKdfParams::class.java) {
      PayloadFormat.assertSafeKdfParams(PayloadFormat.KdfParams(opsLimit = 3, memLimitKiB = 1024))
    }
  }

  @Test
  fun `rejects malformed base64`() {
    assertThrows(CryptoError.InvalidPayload::class.java) {
      PayloadFormat.strictBase64Decode("not-valid-base64!!")
    }
    assertThrows(CryptoError.InvalidPayload::class.java) {
      PayloadFormat.strictBase64Decode("AAA") // length not a multiple of 4
    }
  }

  @Test
  fun `bytesEqual matches encoding ts semantics`() {
    assertTrue(PayloadFormat.bytesEqual(byteArrayOf(1, 2, 3), byteArrayOf(1, 2, 3)))
    assertFalse(PayloadFormat.bytesEqual(byteArrayOf(1, 2, 3), byteArrayOf(1, 2, 4)))
    assertFalse(PayloadFormat.bytesEqual(byteArrayOf(1, 2), byteArrayOf(1, 2, 3)))
  }
}
