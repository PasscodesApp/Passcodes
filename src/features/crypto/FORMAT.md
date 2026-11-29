# Passcodes encrypted payload format, version 1

This is the contract between the TypeScript module and the future Kotlin module.
Both must follow it byte for byte. If anything here changes, bump the version byte.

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
6. `ct` = `crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, ad = header, nsec = null, nonce, key)`.
   `ct` is the ciphertext with the 16-byte tag appended (libsodium's combined mode).
7. `payload` = `header || nonce || ct`, then **standard base64** (RFC 4648 section 4,
   `+` and `/`, `=` padding, no line breaks).

Decrypt is the reverse: base64-decode, read the header, validate it, derive the key
from the stored salt and settings, then decrypt with `ad = header`. Any failure is one
generic error (wrong password and tampering are not distinguished).

## Byte layout (before base64, integers big-endian)

| Offset | Size | Field |
|---:|---:|---|
| 0 | 1 | format version = `1` |
| 1 | 1 | KDF id = `1` (Argon2id v1.3) |
| 2 | 4 | `opsLimit` (uint32) |
| 6 | 4 | `memLimitKiB` (uint32) |
| 10 | 16 | salt |
| 26 | 24 | nonce |
| 50 | n + 16 | ciphertext, then Poly1305 tag |

Bytes 0 to 25 are the **header** and are authenticated as associated data.
Minimum payload length is 66 bytes (empty plaintext).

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
AQEAAAADAAEAAAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4fICEiIyQlJicbWNZTy00di2v6xxjqAvOWtVhkN+E9SBP5Zp0wu8klVXXBJEKZlEkzw99BJ4tgbA==
```

Kotlin must pass both checks:

1. **Decrypt:** decrypting the payload with the password gives the plaintext.
2. **Encrypt:** encrypting the plaintext with the fixed salt and nonce gives exactly this payload.

The same vector lives in `vectors.ts`.
