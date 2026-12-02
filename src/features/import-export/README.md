# Import / export

Moves passwords in and out of the app. Three formats:

| Format | File | Contains | Encrypted |
|---|---|---|---|
| Google Password Manager CSV | `passcodes-export-YYYY-MM-DD.csv` | active passwords only | no |
| Passcodes JSON (v1) | `passcodes-backup-YYYY-MM-DD.json` | everything: passwords (including Recently deleted) and categories | no |
| Encrypted Passcodes backup (v1) | `passcodes-backup-YYYY-MM-DD.passcodes` | the Passcodes JSON, locked with a password | yes |

Web is not supported. Dates in file names are UTC.

## Code map

```
formats/googleCsv.ts          pure: parse + serialize Google CSV
formats/passcodesJson.ts      pure: parse + serialize Passcodes JSON v1
formats/passcodesEncrypted.ts pure: header parse/serialize of the .passcodes container
cipher.ts                     BackupCipher: password -> seal/unlock, built on features/crypto
runtime.ts                    the only place that binds real SHA-256 (features/crypto's sha256Hex, libsodium)
services/exportService.ts     export flow (repositories, save callback and cipher are injected)
services/importService.ts     prepare (pick, unlock, parse, analyse) and commit
utils/duplicates.ts           duplicate / conflict analysis (format independent)
usePasswordPrompt.tsx         `await ask({mode})` for the password dialog
components/BackupPasswordDialog.tsx
```

Format modules and services have no React Native or Expo imports, so they can be run in plain Node. Never log, print or put into an error message any imported or exported value; use fixed texts and counts.

---

## 1. Google Password Manager CSV

Header row, in this order: `name,url,username,password,note`.

| Column | Meaning |
|---|---|
| `name` | the domain (Passcodes writes `domain` here) |
| `url` | login URL. `https://local.<domain>` is a placeholder meaning "no URL" |
| `username` | |
| `password` | |
| `note` | free text |

Rules:

- Line endings are CRLF; fields containing commas, quotes or line breaks are quoted.
- **No categories, application IDs or timestamps.** Imported rows are Uncategorized, have no application IDs and get the import time.
- Export holds **active passwords only** (nothing from Recently deleted).
- Export does not escape formula characters (`=`, `+`, `-`, `@`): that would change passwords. Treat exported files as sensitive.
- On import, `domain`, `username` and `password` must be non-blank; bad rows are skipped and counted.
- The file is **not encrypted**.

---

## 2. Passcodes JSON, version 1

```json
{
  "format": "passcodes",
  "version": 1,
  "export-date": 1763350000,
  "counts": { "passwords": 1, "categories": 1 },
  "data": {
    "passwords": [
      {
        "_id": 1,
        "domain": "example.com",
        "username": "alice@example.com",
        "password": "secret",
        "url": null,
        "notes": null,
        "created-at": 1760000000,
        "updated-at": 1760000500,
        "deleted-at": null,
        "application-ids": null,
        "source": "APPLICATION",
        "category-id": 2
      }
    ],
    "categories": [
      { "_id": 2, "name": "Shopping", "created-at": 1759000000, "updated-at": 1759000000 }
    ]
  }
}
```

Key order is fixed as shown. Pretty-printed with 2 spaces.

**File level**

| Key | Rule |
|---|---|
| `format` | must be `"passcodes"` |
| `version` | integer. `1` is read. `0` is rejected (early test version). Greater than 1 is refused ("update the app") |
| `export-date` | epoch **seconds**. Informational: a bad value only adds a warning |
| `counts` | must equal the real list lengths, otherwise the file is rejected (probably incomplete) |
| `data.passwords`, `data.categories` | arrays |

**IDs.** `_id` is unique across the whole file, numbered top to bottom: passwords `1..n`, categories continue at `n+1`. They are file-local, never database ids. `category-id` points at a category `_id` or is `null`.

**Password entry**

| Key | Type | Notes |
|---|---|---|
| `_id` | positive integer | unique in the file |
| `domain`, `username` | string | non-blank |
| `password` | string | non-empty |
| `url`, `notes`, `application-ids` | string or null | blank becomes null |
| `created-at`, `updated-at` | epoch seconds | invalid becomes "import time" plus a warning |
| `deleted-at` | epoch seconds or null | null = active. Not null = in Recently deleted. **An invalid value rejects the record** (guessing could resurrect a deleted password) |
| `source` | `"APPLICATION"`, `"AUTOFILL"`, `"IMPORTED"` or null | unknown value becomes null plus a warning; null is stored as `IMPORTED` |
| `category-id` | integer or null | unknown id: imported as Uncategorized plus a warning |

**Category entry:** `_id`, non-blank `name`, `created-at`, `updated-at`. Category timestamps are read but not yet applied on import.

**Timestamps** are integers in epoch seconds, `0 .. 253402300799`, the same as the database. Milliseconds, strings and fractions are invalid.

**Duplicates on import** (`utils/duplicates.ts`)

- Active rows are compared with active rows only: same domain + username (trim, case-insensitive) with the same password is skipped; with a different password it is a conflict the user decides.
- Rows with `deleted-at` never raise conflicts. They are skipped only when an identical row already exists (so importing the same backup twice adds nothing).
- An active row identical to an existing Recently-deleted one is imported (it brings the password back).

Unknown keys are ignored; additive changes keep version 1. Breaking changes increase the version.

---

## 3. Encrypted Passcodes backup, version 1 (`.passcodes`)

The plaintext of this file is exactly the Passcodes JSON of section 2.

```text
type: encrypt-backup
version: 1
encryption-metadata: password-protected; argon2id; xchacha20-poly1305
encryption-checksum: <base64>
data-verification: sha256:<64 hex characters>
encrypted-at: <unix epoch seconds>
---- End
<base64>
```

**Container rules**

1. UTF-8 text, written with LF. CRLF and a leading BOM are accepted on read.
2. The header ends at the line `---- End`. At most 16 lines and 4096 characters before it.
3. A header line is `key: value`. Keys are lowercase letters, digits and hyphens.
4. Line 1 is `type`, line 2 is `version`; other keys follow in any order. Duplicate keys reject the file. Unknown keys are ignored.
5. Everything after `---- End` is the body: one base64 string.
6. The header does not describe the contents otherwise (no counts, no record dates).

**Keys**

| Key | Meaning |
|---|---|
| `type` | `encrypt-backup`, otherwise "not a Passcodes backup" |
| `version` | container version. `1` is read; higher is "unsupported, update the app" |
| `encryption-metadata` | first word is the lock mode, `password-protected`. The rest is for humans only |
| `encryption-checksum` | the text `passcodes encrypt v1 checksum`, encrypted with the **same key** as the body. If it decrypts, the password is right |
| `data-verification` | `sha256:` + SHA-256 of the **decoded body bytes**. If it does not match, the file is damaged or incomplete |
| `encrypted-at` | when the file was exported, as Unix epoch seconds. Optional on read (older files don't have it) and unauthenticated like the rest of the header, so it is informational only — never trusted for anything security related |
| body | the crypto payload of the JSON backup |

**Three different checks, three different messages**

| Situation | Detected by | Shown as |
|---|---|---|
| Not our file / newer version | header | fixed text, no password asked |
| Truncated, edited, bad base64 | `data-verification` | "damaged or incomplete", no password asked |
| Wrong password | `encryption-checksum` fails to decrypt | "Wrong password" and the dialog asks again |
| Right password, but body fails authentication | AEAD tag of the body | "failed a safety check", nothing imported |

`data-verification` is a plain hash: it detects accidents, not attackers (someone who edits the file can recompute it). Tampering is stopped by the AEAD tag inside the body, which needs the key.

**Crypto payload** (from `src/features/crypto`, see its `FORMAT.md`)

```text
version(1) | kdfId(1) | opsLimit(4, big endian) | memKiB(4, big endian) | salt(16) | nonce(24) | ciphertext + 16-byte tag
```

base64 (standard alphabet). Argon2id (default 3 passes, 64 MiB, 1 lane) turns the NFKC-normalised password into a 32-byte key; XChaCha20-Poly1305 encrypts. The 26 header bytes are bound to the ciphertext by being encrypted again as its first 26 bytes (checked back on decrypt) rather than passed as AEAD associated data — `react-native-libsodium` only accepts a string there, not raw bytes, so a binary associated-data parameter can't be relied on across platforms (see `features/crypto/FORMAT.md`). The checksum and the body use the **same salt and Argon2 settings** (one key derivation), each with its own random nonce. Importers must check that both payload headers are identical, and refuse settings outside ops 2..8 and memory 19456..131072 KiB before doing any work.

**Writing:** derive the key once, encrypt the checksum text, encrypt the JSON, compute the SHA-256 of the decoded body, write the header.
**Reading:** split header/body, run the header rules, verify `data-verification`, compare both payload headers, ask for the password, derive the key, decrypt the checksum (wrong password stops here), decrypt the body, parse the JSON.

Locking a backup needs a password of at least 8 characters (opening never checks the length). Nothing can recover a forgotten password.

### Reference file (for other implementations, e.g. the Kotlin module)

Password: `correct horse battery staple`. It must decrypt to a JSON with one password (`example.com`, `alice@example.com`, `s3cret-päss`, `category-id` 2) and one category (`Shopping`). It was produced independently with the real libsodium, using fixed salt and nonces. It predates `encrypted-at` and has no such line, which readers must accept (the field is optional).

```text
type: encrypt-backup
version: 1
encryption-metadata: password-protected; argon2id; xchacha20-poly1305
encryption-checksum: AgEAAAADAAEAAAABAgMEBQYHCAkKCwwNDg8wMTIzNDU2Nzg5Ojs8PT4/QEFCQ0RFRkdllgTO8FWwWT7hiD/ZrBMkF9Z/xY3+Tb/zLpy3q7nB/0F1ySM4VbNn+SmIP+w+8a6FaT8lPe8iC4/dPOJdrKvgJD6t4qA7RQ==
data-verification: sha256:fe21be1ac140c43b0212fb634d6091325c0057c0dc85bac55d01c4ba70d5321f
---- End
AgEAAAADAAEAAAABAgMEBQYHCAkKCwwNDg9QUVJTVFVWV1hZWltcXV5fYGFiY2RlZmcZc0G6jpgNMwsgStrU1H1Vw6E+CTG6sEZfi46iiWV9ZvePA5c6/C0ujKrBR2kuXrOPnXeAuAAJPzDzOeTG+6z1QYArNhNV6UsXai+vfVj9NrthCoVEzkS5bIYWJTPgt2PO2ORA5wbXAH99uJZ37/A/uBLJqdg6Wkxs0bPH2Iz6bdOrP5bd+meEKqn2kwKbkzovIT7m0hY6lvKdnT51NYGtXUdMIrHAnr8pI/yev7HrHTQuu9BiTIhQZqRDxw8a86ttnrTCdoZNe1BJbL2p2IN0uRjls0KbvwRvT0uDT9ou09sPmtsXXQIdmjitTC67Wof01eJvLM8DeKPsvjxakQHX8u1swo7CQfgLQCCLndgvbWg8z93WC0kRlPIOHRbc94KLmvvT6L7dpUtMFa0Huib0MUgyu+DMDdYHEga0A/SimXPBlK5FECS0tDS0lcDa/CT7/VXZYuU1tQp9BH4S4OCZbpoRLeTJGqOQBR2KH/zGvcTXN0ZdqpoxSWxAZ4fmVwnOVwY16BKs10Q0rc16sWsMekRDj01FMouuvSCsQ4qqn+6UiJpCMY9IC/0O9mz+5DTZdNFczjVRunLq+W6SnuURUI4jFdbsq5/jcpzjc48dAE9sQvgBqjjyh/qO9g3woeYL7VKWArwBO2cQi0ngH+soDB4gjD+cclEPjFeK1Wx/yulJdPv869LxnZvgi8QRzeO6NED+psigsCmYFNt4EukB/IT5ztPasfYdvYnnUjgutXlNgwKIk6Lz4f+PwgPJYuuOHRst4dQj5qN7yFoBLeMwzYEYsgFdcffjPeqzdiC6HOyNLvyTlG5OeZsJkpYu6ubmGLHB4EZXubADjOKL86XswCSA5gZqbfCrOKjZ9GcK+bTV0QjeDIYsi3v7MvH7FfC40BHm+Jd4l8CBVrM6vnZgG21VOrfqiaoALo5ctppSfeM5QoiAP7If0w7CxVemEe3FgxkYEKIarjE1GgZU0Unzjsa8hXmd26faZQ==
```

---

## Open points

- Soft-deleted rows and an import mode that replaces everything are undecided.
- `react-native-libsodium` must be installed (config plugin + development build) before the crypto module works on a device.
- The `.passcodes` name relies on the Android Save dialog keeping the extension; check on a real device.
