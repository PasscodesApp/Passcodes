/**
 * Encrypted Passcodes backup (`.passcodes`), file layout version 1.
 *
 * Pure functions (no React Native / Expo imports) so they run in plain Node.
 * The cipher and the SHA-256 function are passed in (see `BackupCipher`).
 * Full spec: `../README.md`.
 *
 * ```text
 * type: encrypt-backup
 * version: 1
 * encryption-metadata: password-protected; argon2id; xchacha20-poly1305
 * encryption-checksum: <base64 crypto payload of "passcodes encrypt v1 checksum">
 * data-verification: sha256:<64 hex characters>
 * encrypted-at: <unix epoch seconds>
 * ---- End
 * <base64 crypto payload of the Passcodes JSON backup>
 * ```
 *
 * Rules:
 * - The whole file is UTF-8 text. Written with LF line endings; CRLF is
 *   accepted on read.
 * - A header line is `key: value`. Keys are lowercase letters, digits and
 *   hyphens. `type` is line 1 and `version` line 2; the other keys follow in
 *   any order. Duplicate or missing required keys reject the file; unknown
 *   keys are ignored. At most 16 lines / 4 KiB before the `---- End` line.
 * - `encryption-metadata`: the first word is the lock mode
 *   (`password-protected`); anything after is for humans only. The real
 *   Argon2 settings and salt live inside the (authenticated) crypto payloads.
 * - `encryption-checksum`: the known text, encrypted with the same key as the
 *   body. If it decrypts, the password is right.
 * - `data-verification`: SHA-256 of the body's decoded bytes. If it does not
 *   match, the file is damaged or incomplete.
 * - `encrypted-at`: when the file was exported, as Unix epoch seconds. Like
 *   the rest of the header it is plain text and not authenticated, so it is
 *   informational only (shown to the user, never trusted for anything
 *   security related). Optional on read, so backups written before this
 *   field existed still open; always written going forward.
 * - The header says nothing about the contents otherwise (no counts, no
 *   record dates).
 * - The header itself is not authenticated, so nothing security related is
 *   trusted from it: editing a header line can at worst make the file be
 *   refused.
 */

import { base64Decode, bytesEqual } from "@/features/crypto/encoding";
import { parsePayload } from "@/features/crypto/format";
import {
  MAX_UNIX_TIMESTAMP_SECONDS,
  MIN_UNIX_TIMESTAMP_SECONDS,
} from "@/libs/timestamp_unixepoch_utils";

export const ENCRYPTED_FILE_TYPE = "encrypt-backup";
export const ENCRYPTED_FILE_VERSION = 1;
export const ENCRYPTED_FILE_EXTENSION = "passcodes";
export const ENCRYPTION_MODE_PASSWORD = "password-protected";

/** The exact text whose encryption proves the password is right. */
export const ENCRYPTION_CHECKSUM_TEXT = "passcodes encrypt v1 checksum";

/** The line that ends the header. */
export const HEADER_END_LINE = "---- End";

/**
 * Shortest password accepted when LOCKING a backup. The file can be attacked
 * offline, so the password is the only protection it has. (Opening an
 * existing file never checks the length.)
 */
export const MIN_BACKUP_PASSWORD_LENGTH = 8;

const MAX_HEADER_LINES = 16;
const MAX_HEADER_CHARS = 4096;
const KEY_PATTERN = /^[a-z0-9-]+$/;
const VERIFICATION_PATTERN = /^sha256:[0-9a-f]{64}$/;
const ENCRYPTED_AT_PATTERN = /^\d+$/;

export type SHA256Hex = (bytes: Uint8Array) => Promise<string>;

/** Fixed codes: safe to show and log, they never contain file content. */
export type EncryptedBackupErrorCode =
  | "not-a-backup"
  | "unsupported-version"
  | "file-corrupted"
  | "unsafe-settings";

const ERROR_TEXT: Record<EncryptedBackupErrorCode, string> = {
  "not-a-backup": "This file isn't an encrypted Passcodes backup.",
  "unsupported-version":
    "This backup was made by a newer version of Passcodes, or locked in a way this version doesn't support. Update Passcodes and try again.",
  "file-corrupted":
    "The backup file is damaged or incomplete, so it can't be opened.",
  "unsafe-settings":
    "The backup asks for encryption settings this app refuses to use, so it can't be opened.",
};

export type EncryptedBackupResult =
  | { ok: true; file: EncryptedBackupFile }
  | { ok: false; code: EncryptedBackupErrorCode; error: string };

function failure(code: EncryptedBackupErrorCode): EncryptedBackupResult {
  return { ok: false, code, error: ERROR_TEXT[code] };
}

/** What a readable, intact `.passcodes` file holds. */
export interface EncryptedBackupFile {
  /** Crypto payload (base64) of `ENCRYPTION_CHECKSUM_TEXT`. */
  encryptionChecksum: string;
  /** Crypto payload (base64) of the Passcodes JSON. */
  body: string;
  /**
   * When the file was exported (Unix epoch seconds), from the unauthenticated
   * header. `null` for a file written before this field existed, or whose
   * `encrypted-at` value didn't parse (not a reason to reject the file).
   */
  encryptedAt: number | null;
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** Builds the file text from the two crypto payloads. */
export async function serializeEncryptedBackup(
  parts: { checksum: string; body: string },
  sha256Hex: SHA256Hex,
  now: Date = new Date(),
): Promise<string> {
  const digest = await sha256Hex(base64Decode(parts.body));
  const encryptedAt = Math.floor(now.getTime() / 1000);

  return [
    `type: ${ENCRYPTED_FILE_TYPE}`,
    `version: ${ENCRYPTED_FILE_VERSION}`,
    `encryption-metadata: ${ENCRYPTION_MODE_PASSWORD}; argon2id; xchacha20-poly1305`,
    `encryption-checksum: ${parts.checksum}`,
    `data-verification: sha256:${digest}`,
    `encrypted-at: ${encryptedAt}`,
    HEADER_END_LINE,
    parts.body,
    "",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

interface RawBackup {
  header: Map<string, string>;
  body: string;
}

/** Splits the file into its header key/values and the body. No crypto. */
function splitFile(text: string): RawBackup | EncryptedBackupErrorCode {
  const content = text.replace(/^\uFEFF/, "");

  // Only the start of the file is searched: the body can be megabytes long.
  const head = content.slice(0, MAX_HEADER_CHARS + 32);
  const end = /(?:^|\r?\n)---- End(?:\r?\n|$)/.exec(head);

  if (!end) {
    return /^type:/.test(content) ? "file-corrupted" : "not-a-backup";
  }

  const headerText = head.slice(0, end.index);

  if (headerText.length > MAX_HEADER_CHARS) {
    return "file-corrupted";
  }

  const lines = headerText.split(/\r?\n/).filter((line) => line !== "");

  if (lines.length === 0 || lines.length > MAX_HEADER_LINES) {
    return lines.length === 0 ? "not-a-backup" : "file-corrupted";
  }

  const header = new Map<string, string>();
  let position = 0;

  for (const line of lines) {
    const colon = line.indexOf(":");
    const key = colon === -1 ? "" : line.slice(0, colon);

    if (!KEY_PATTERN.test(key)) {
      return position === 0 ? "not-a-backup" : "file-corrupted";
    }

    if (header.has(key)) {
      return "file-corrupted";
    }

    header.set(key, line.slice(colon + 1).trim());

    if (position === 0 && key !== "type") {
      return "not-a-backup";
    }

    if (position === 1 && key !== "version") {
      return "file-corrupted";
    }

    position += 1;
  }

  return {
    header,
    body: content.slice(end.index + end[0].length).trim(),
  };
}

/**
 * Reads a `.passcodes` file and runs every check that needs no password:
 * header rules, `data-verification`, and that both payloads carry the same
 * key settings (so opening the file costs one Argon2 run).
 */
export async function inspectEncryptedBackup(
  text: string,
  sha256Hex: SHA256Hex,
): Promise<EncryptedBackupResult> {
  const split = splitFile(text);

  if (typeof split === "string") {
    return failure(split);
  }

  const { header, body } = split;

  if (header.get("type") !== ENCRYPTED_FILE_TYPE) {
    return failure("not-a-backup");
  }

  const versionText = header.get("version") ?? "";

  if (!/^\d+$/.test(versionText)) {
    return failure("file-corrupted");
  }

  const version = Number(versionText);

  if (version > ENCRYPTED_FILE_VERSION) {
    return failure("unsupported-version");
  }

  if (version < ENCRYPTED_FILE_VERSION) {
    return failure("file-corrupted");
  }

  const metadata = header.get("encryption-metadata");
  const checksum = header.get("encryption-checksum");
  const verification = header.get("data-verification");

  if (!metadata || !checksum || !verification || body === "") {
    return failure("file-corrupted");
  }

  const mode = metadata.split(/[;\s]/)[0];

  if (mode !== ENCRYPTION_MODE_PASSWORD) {
    return failure("unsupported-version");
  }

  if (!VERIFICATION_PATTERN.test(verification)) {
    return failure("file-corrupted");
  }

  const encryptedAtText = header.get("encrypted-at");
  let encryptedAt: number | null = null;

  if (encryptedAtText !== undefined) {
    const parsed = ENCRYPTED_AT_PATTERN.test(encryptedAtText)
      ? Number(encryptedAtText)
      : NaN;

    if (
      Number.isSafeInteger(parsed) &&
      parsed >= MIN_UNIX_TIMESTAMP_SECONDS &&
      parsed <= MAX_UNIX_TIMESTAMP_SECONDS
    ) {
      encryptedAt = parsed;
    }
    // An unparsable or out-of-range value is ignored, not a reason to reject
    // the file: the header is informational and unauthenticated anyway.
  }

  let bodyBytes: Uint8Array;

  try {
    bodyBytes = base64Decode(body);
  } catch {
    // Caught without binding the error, for the same reason as the JSON
    // parser above: nothing from the file content should reach the log.
    console.error("Import: the encrypted backup's body isn't valid base64.");
    return failure("file-corrupted");
  }

  if ((await sha256Hex(bodyBytes)) !== verification.slice("sha256:".length)) {
    return failure("file-corrupted");
  }

  try {
    const checksumPayload = parsePayload(checksum);
    const bodyPayload = parsePayload(body);

    if (!bytesEqual(checksumPayload.headerBytes, bodyPayload.headerBytes)) {
      return failure("file-corrupted");
    }
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code: unknown }).code
        : null;

    return failure(
      code === "UNSAFE_KDF_PARAMS"
        ? "unsafe-settings"
        : code === "UNSUPPORTED_VERSION"
          ? "unsupported-version"
          : "file-corrupted",
    );
  }

  return {
    ok: true,
    file: { encryptionChecksum: checksum, body, encryptedAt },
  };
}
