# Passcodes encryption module

Drop `src/features/crypto/` into the app. It encrypts and decrypts text or bytes with a
password, using **Argon2id** (password to key) and **XChaCha20-Poly1305** (encryption),
both from **libsodium**.

## Setup

```bash
npm install react-native-libsodium @noble/hashes@^1.8.0
npm install -D libsodium-wrappers-sumo     # only for the Jest test
```

Add the Expo plugin in `app.config.js` and make a dev build (Expo Go will not work):

```js
plugins: [["react-native-libsodium", {}]]
```

All libsodium access is in `sodium.ts`. SHA-256 is implemented separately with
`@noble/hashes`, because `react-native-libsodium` does not expose `crypto_hash_sha256`.

## Use

```ts
import { encrypt, decrypt } from '@/features/crypto';

const payload = await encrypt('my secret', password);   // one base64 string
const text    = await decrypt(payload, password);       // throws if wrong password / tampered
```

Bytes (for example a whole backup file): `encrypt(uint8Array, password)` and
`decryptToBytes(payload, password)`.

Many items under one master password, with Argon2 paid once at unlock:

```ts
import { deriveKey } from '@/features/crypto';

const key = await deriveKey(masterPassword);            // slow, once
await save('descriptor', key.descriptor);               // public, store beside the data
const stored = key.encrypt('site password');            // fast, sync
key.decrypt(stored);

// after an app restart:
const key2 = await deriveKey(masterPassword, { descriptor: await load('descriptor') });
key2.destroy();                                         // on lock
```

Errors are `CryptoError` with a `code`. A wrong password or modified data throws
`DecryptionError` (code `DECRYPTION_FAILED`); the two are deliberately not distinguishable.

## First thing to do on a real phone

```ts
import { runCryptoSelfTest } from '@/features/crypto';
console.log(await runCryptoSelfTest());   // { ok: true, kdfMs: 480 }
```

It checks that the binding works, that it produces the same bytes as the reference
libsodium, and how long one key derivation takes on that phone. Tell me `kdfMs` and
whether `ok` is true.

## Files

| File | Role |
|---|---|
| `index.ts` | Public API |
| `password.ts` | `encrypt`, `decrypt`, `decryptToBytes` |
| `derivedKey.ts` | `deriveKey`, `DerivedKey`, `readDescriptor` |
| `format.ts`, `FORMAT.md` | Byte layout and its spec (the contract for Kotlin) |
| `core.ts`, `sodium.ts`, `encoding.ts` | Internals, libsodium wrapper, UTF-8 and base64 |
| `hash.ts` | `sha256Hex` — SHA-256 via `@noble/hashes` for damage detection (import/export's `.passcodes` files), not for secrets |
| `random.ts` | `randomInt`, `randomReady` — secure random integers for the password generator, not used by encrypt/decrypt |
| `vectors.ts`, `testing.ts`, `__tests__/` | Reference vector and the two sync tests |

## Limits

- JavaScript cannot reliably erase strings or copies it has made. The module wipes the key
  and password bytes it creates, but the master password string stays in memory until
  garbage collected.
- Key derivation blocks the JS thread for a moment (hundreds of ms). Show a spinner before
  calling; the module yields once so it can paint.
