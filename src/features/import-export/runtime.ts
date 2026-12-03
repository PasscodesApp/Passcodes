/**
 * The only file of this feature that picks the hashing library.
 * Everything else receives the cipher as an argument.
 */

import { sha256Hex } from "@/features/crypto";

import { createBackupCipher } from "./cipher";

export const backupCipher = createBackupCipher(sha256Hex);
