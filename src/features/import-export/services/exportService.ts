/**
 * Export workflow. No React Native / Expo imports: the repositories, the
 * Save As function and the cipher are passed in so it can be tested in plain
 * Node. Messages never contain password values.
 *
 * Google CSV holds the active passwords only. The two Passcodes formats hold
 * EVERYTHING (including Recently deleted and all categories), so a restore
 * reproduces the app's state.
 */

import type { CategoryRepository } from "@/repositories/CategoryRepository";
import type { PasswordRepository } from "@/repositories/PasswordRepository";

import { serializeGoogleCsv } from "../formats/googleCsv";
import {
  ENCRYPTED_FILE_EXTENSION,
  MIN_BACKUP_PASSWORD_LENGTH,
  serializeEncryptedBackup,
} from "../formats/passcodesEncrypted";
import { serializePasscodesJson } from "../formats/passcodesJson";
import type { ExportEncryption, ExportOutcome, TransferFormat } from "../types";
import { isEncryptedFormat } from "../types";

export interface ExportRepositories {
  passwords: Pick<PasswordRepository, "getAll" | "getAllForBackup">;
  categories: Pick<CategoryRepository, "getAll">;
}

export interface SaveRequest {
  fileName: string;
  mimeType: string;
  content: string;
}

/** Resolves once the user's chosen destination was actually written. */
export type SaveFile = (request: SaveRequest) => Promise<"saved" | "cancelled">;

function dateStamp(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Never throws. `encryption` is required for the encrypted format. */
export async function exportPasswords(
  format: TransferFormat,
  repositories: ExportRepositories,
  save: SaveFile,
  now: Date = new Date(),
  encryption?: ExportEncryption,
): Promise<ExportOutcome> {
  if (isEncryptedFormat(format)) {
    if (
      !encryption ||
      encryption.password.length < MIN_BACKUP_PASSWORD_LENGTH
    ) {
      return {
        status: "failed",
        message: `The backup password must be at least ${MIN_BACKUP_PASSWORD_LENGTH} characters. Nothing was exported.`,
      };
    }
  }

  let passwordRows: Awaited<
    ReturnType<ExportRepositories["passwords"]["getAllForBackup"]>
  >;

  try {
    // The CSV only holds active passwords; the Passcodes formats hold all.
    passwordRows =
      format === "google-csv"
        ? await repositories.passwords.getAll()
        : await repositories.passwords.getAllForBackup();
  } catch (e: unknown) {
    console.error(e);
    return {
      status: "failed",
      message: "Your passwords couldn't be read. Nothing was exported.",
    };
  }

  if (passwordRows.length === 0) {
    return { status: "empty" };
  }

  let request: SaveRequest;

  try {
    if (format === "google-csv") {
      request = {
        fileName: `passcodes-export-${dateStamp(now)}.csv`,
        mimeType: "text/csv",
        content: serializeGoogleCsv(passwordRows),
      };
    } else {
      const categoryRows = await repositories.categories.getAll();
      const json = serializePasscodesJson(passwordRows, categoryRows, now);

      if (isEncryptedFormat(format) && encryption) {
        const sealed = await encryption.cipher.seal(encryption.password, json);

        request = {
          fileName: `passcodes-backup-${dateStamp(now)}.${ENCRYPTED_FILE_EXTENSION}`,
          mimeType: "application/octet-stream",
          content: await serializeEncryptedBackup(
            sealed,
            (bytes) => encryption.cipher.sha256Hex(bytes),
            now,
          ),
        };
      } else {
        request = {
          fileName: `passcodes-backup-${dateStamp(now)}.json`,
          mimeType: "application/json",
          content: json,
        };
      }
    }
  } catch (e: unknown) {
    console.error(e);
    return {
      status: "failed",
      message: "The export file couldn't be created. Nothing was exported.",
    };
  }

  try {
    const result = await save(request);

    return result === "saved"
      ? {
          status: "saved",
          count: passwordRows.length,
          fileName: request.fileName,
        }
      : { status: "cancelled" };
  } catch (e: unknown) {
    console.error(e);
    return {
      status: "failed",
      message: "The file couldn't be saved. Nothing was exported.",
    };
  }
}
