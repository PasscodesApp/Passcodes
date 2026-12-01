# Passcodes encrypted payload format, version 2

This is the contract between the TypeScript module and the future Kotlin module.
Both must follow it byte for byte. If anything here changes, bump the version byte.

Version 1 of this document (header as AEAD associated data) never shipped to a
real device: `react-native-libsodium`'s `crypto_aead_xchacha20poly1305_ietf_encrypt`
only accepts a plain **string** for the associated-data parameter, not raw
bytes ("input type not yet implemented" for anything else), so it could not
be relied on across platforms. Version 2 gets the identical guarantee a
different way (see below) using only the single, universally supported
message-only AEAD call.

## Algorithms

| Purpose | Algorithm | libsodium function |
|---|---|---|
| Password to key | Argon2id v1.3, 1 lane, 32-byte output | `crypto_pwhash` with `crypto_pwhash_ALG_ARGON2ID13` |
| Encryption + integrity | XChaCha20-Poly1305 (AEAD), 24-byte nonce, 16-byte tag | `crypto_aead_xchacha20poly1305_ietf_encrypt` / `_decrypt` |

Default cost: `opsLimit = 3`, memory `65536 KiB` (64 MiB).
Accepted range when reading a payload: `opsLimit` 2 to 8, memory 19456 to 131072 KiB.
Anything outside is rejected before the expensive step runs.

## Steps (encrypt)

1. **Password bytes** = UTF-8 of the password after Unicode **NFKC** normalisation.
   Kotlin: `java.text.Normalizer.normalize(pw, Normalizer.Form.NFKC)`.
2. `salt` = 16 random bytes.
3. `key` = `crypto_pwhash(32, passwordBytes, salt, opsLimit, memLimitKiB * 1024, ARGON2ID13)`.
4. `header` = the 26 bytes below.
5. `nonce` = 24 random bytes.
6. `ct` = `crypto_aead_xchacha20poly1305_ietf_encrypt(header || plaintext, ad = null, nsec = null, nonce, key)`.
   `ct` is the ciphertext with the 16-byte tag appended (libsodium's combined mode).
   Note `header` is encrypted here as part of the message, **not** passed as `ad`.
7. `payload` = `header || nonce || ct`, then **standard base64** (RFC 4648 section 4,
   `+` and `/`, `=` padding, no line breaks). The header is stored twice: once in
   clear (bytes 0-25, so a reader can see the KDF settings without decrypting),
   and once more inside `ct` (so it is bound to the ciphertext — see below).

## Steps (decrypt)

1. Base64-decode. Read and validate the header (version, KDF id, `opsLimit` /
   `memLimitKiB` within the accepted range).
2. Derive `key` from the stored salt and settings.
3. `message = crypto_aead_xchacha20poly1305_ietf_decrypt(null, ct, ad = null, nonce, key)`.
   A failed tag is one generic error (wrong password and tampering with the
   ciphertext are not distinguished).
4. Check that `message[0:26]` equals the `header` stored in clear at the start
   of the payload. **If it does not match, treat this exactly like a failed
   tag** (same generic error) — the header was changed after encryption. This
   is what makes changing the version, KDF settings or salt fail decryption,
   since `header` is what was encrypted, and it is cryptographically bound to
   `ct` by the authentication tag like any other part of the message.
5. `plaintext = message[26:]`.

## Byte layout (before base64, integers big-endian)

| Offset | Size | Field |
|---:|---:|---|
| 0 | 1 | format version = `2` |
| 1 | 1 | KDF id = `1` (Argon2id v1.3) |
| 2 | 4 | `opsLimit` (uint32) |
| 6 | 4 | `memLimitKiB` (uint32) |
| 10 | 16 | salt |
| 26 | 24 | nonce |
| 50 | 26 + n + 16 | ciphertext of (`header` (26 bytes) `\|\| plaintext` (n bytes)), then Poly1305 tag |

Bytes 0 to 25 are the **header**, stored once in clear here and once more
(encrypted) as the first 26 bytes of the plaintext that gets authenticated.
Minimum payload length is 92 bytes (empty plaintext: 26 + 24 + 26 + 16).

## Key descriptor

`descriptor` = base64 of the 26-byte header. It holds only the salt and settings
(not secret). It is used to re-derive the same key from the master password.

## Cross-platform test vector

Generated with the reference libsodium C library, not with the TypeScript code.

| Field | Value |
|---|---|
| password | `correct horse battery staple` |
| plaintext (UTF-8) | `Passcodes: pässwörd 🔐 test` |
| salt (hex) | `000102030405060708090a0b0c0d0e0f` |
| nonce (hex) | `101112131415161718191a1b1c1d1e1f2021222324252627` |
| opsLimit / memLimitKiB | `3` / `65536` |

Expected payload (base64):

```
AgEAAAADAAEAAAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4fICEiIyQlJidJOKUgqCF57xjA52krpYTgxJzaTI8WtIFj+e0lrcky3s9e/EMBsjHP5flVCTCA1N4f/x1LH8jEBXw+z8+2sstZudDBZg26BlUm
```

Kotlin must pass both checks:

1. **Decrypt:** decrypting the payload with the password gives the plaintext.
2. **Encrypt:** encrypting the plaintext with the fixed salt and nonce gives exactly this payload.

The Kotlin side must implement the same construction: encrypt `header || plaintext`
with `ad = null`, and on decrypt check that the first 26 decrypted bytes equal
the header stored in the payload before trusting the rest as plaintext.

The same vector lives in `vectors.ts`.
