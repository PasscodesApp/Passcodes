/**
 * The only file of this feature that picks the native hashing library.
 * Everything else receives the cipher as an argument.
 */

import { createHash } from "react-native-quick-crypto";

import { createBackupCipher } from "./cipher";

/** Lowercase hex SHA-256 (`react-native-quick-crypto` is already a dependency). */
function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export const backupCipher = createBackupCipher(sha256Hex);
