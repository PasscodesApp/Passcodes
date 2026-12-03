/**
 * Passcodes JSON backup, format version 1.
 *
 * Pure functions (no React Native / Expo imports) so they run in plain Node.
 * The same text is what the encrypted `.passcodes` file locks
 * (see `passcodesEncrypted.ts`). Full spec: `../README.md`.
 *
 * ```json
 * {
 *   "format": "passcodes",
 *   "version": 1,
 *   "export-date": 1763350000,
 *   "counts": { "passwords": 1, "categories": 1 },
 *   "data": {
 *     "passwords": [
 *       { "_id": 1, "domain": "...", "username": "...", "password": "...",
 *         "url": null, "notes": null,
 *         "created-at": 1767268800, "updated-at": 1769947200, "deleted-at": null,
 *         "application-ids": "com.example.app,com.example.beta",
 *         "source": "APPLICATION", "category-id": 2 }
 *     ],
 *     "categories": [
 *       { "_id": 2, "name": "...", "created-at": 1767268800, "updated-at": 1769947200 }
 *     ]
 *   }
 * }
 * ```
 *
 * Rules:
 * - Every table is an array under `data`, every item has an `_id` that is
 *   unique across the WHOLE file (passwords are numbered 1..n, categories
 *   continue at n+1). `_id`s are file-local: they are never database ids.
 * - Every column of every row is written, `null` when unset, so a restore
 *   reproduces the app's state. That includes soft-deleted passwords
 *   (`deleted-at` set).
 * - References use the target's `_id` (`category-id`), `null` = Uncategorized.
 * - Timestamps (`export-date`, `created-at`, ...) are Unix epoch seconds as
 *   JSON numbers.
 * - New tables = new keys under `data` plus a `counts` entry. Additive
 *   changes keep `version`; breaking changes increase it.
 * - The importer is lenient about cosmetic problems (bad timestamp, dangling
 *   category reference, unknown `source`: the password is still imported and
 *   a warning is added) and strict about structure and about anything that
 *   changes meaning (format, version, counts, a bad `deleted-at`).
 */

import { parseApplicationIds } from "@/libs/application_ids";
import {
  MAX_UNIX_TIMESTAMP_SECONDS,
  MIN_UNIX_TIMESTAMP_SECONDS,
} from "@/libs/timestamp_unixepoch_utils";
import { UNCATEGORIZED_LABEL } from "@/repositories/CategoryRepository";
import {
  PASSWORD_SOURCES,
  type CandidateCategory,
  type CandidatePassword,
  type FailureReason,
  type ParseResult,
  type PasswordSource,
  type RecordFailure,
} from "../types";

export const PASSCODES_FORMAT = "passcodes";

/**
 * Version 0 was the pre-stable test format (`exported-at` as text, no
 * `deleted-at` / `source`). It is rejected on import.
 */
export const PASSCODES_JSON_VERSION = 1;

export interface PasswordExportRow {
  id: number;
  domain: string;
  username: string;
  password: string;
  notes: string | null;
  url: string | null;
  applicationIds: string | null;
  createdAt: number | null;
  updatedAt: number | null;
  deletedAt: number | null;
  source: PasswordSource | null;
  categoryId: number | null;
}

export interface CategoryExportRow {
  id: number;
  name: string;
  createdAt: number | null;
  updatedAt: number | null;
}

export function serializePasscodesJson(
  passwords: readonly PasswordExportRow[],
  categories: readonly CategoryExportRow[],
  exportedAt: Date,
): string {
  const fileIdByCategoryId = new Map<number, number>();

  categories.forEach((category, index) => {
    fileIdByCategoryId.set(category.id, passwords.length + index + 1);
  });

  const document = {
    format: PASSCODES_FORMAT,
    version: PASSCODES_JSON_VERSION,
    "export-date": Math.floor(exportedAt.getTime() / 1000),
    counts: { passwords: passwords.length, categories: categories.length },
    data: {
      passwords: passwords.map((row, index) => ({
        _id: index + 1,
        domain: row.domain,
        username: row.username,
        password: row.password,
        url: row.url,
        notes: row.notes,
        "created-at": row.createdAt,
        "updated-at": row.updatedAt,
        "deleted-at": row.deletedAt,
        "application-ids": row.applicationIds,
        source: row.source,
        "category-id":
          row.categoryId === null
            ? null
            : (fileIdByCategoryId.get(row.categoryId) ?? null),
      })),
      categories: categories.map((row, index) => ({
        _id: passwords.length + index + 1,
        name: row.name,
        "created-at": row.createdAt,
        "updated-at": row.updatedAt,
      })),
    },
  };

  return JSON.stringify(document, null, 2);
}

// ---------------------------------------------------------------------------
// Parsing & validation
// ---------------------------------------------------------------------------

const KNOWN_TABLES = ["passwords", "categories"];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isValidTimestamp(raw: unknown): raw is number {
  return (
    typeof raw === "number" &&
    Number.isSafeInteger(raw) &&
    raw >= MIN_UNIX_TIMESTAMP_SECONDS &&
    raw <= MAX_UNIX_TIMESTAMP_SECONDS
  );
}

type Read<T> = { ok: true; value: T } | { ok: false; reason: FailureReason };

/** Absent / null -> null, a string -> the string, anything else -> invalid. */
function readOptionalString(raw: unknown): Read<string | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }

  if (typeof raw !== "string") {
    return { ok: false, reason: "invalid-field" };
  }

  return { ok: true, value: raw.trim() === "" ? null : raw };
}

/**
 * Read a Unix epoch timestamp in seconds.
 *
 * Missing/null values remain null. Invalid values (including strings,
 * fractional seconds, milliseconds, and dates outside the supported range)
 * become null and increment the warning counter.
 */
function readTimestamp(raw: unknown, counter: { bad: number }): number | null {
  if (raw === undefined || raw === null) {
    return null;
  }

  if (!isValidTimestamp(raw)) {
    counter.bad += 1;
    return null;
  }

  return raw;
}

export function parsePasscodesJson(text: string): ParseResult {
  const content = text.replace(/^﻿/, "");

  if (content.trim() === "") {
    return { ok: false, error: "The file is empty." };
  }

  let root: unknown;

  try {
    root = JSON.parse(content);
  } catch {
    // Caught without binding the error: JSON.parse's message can quote a
    // snippet of the bad content, which may hold real password data.
    console.error("Import: the file isn't valid JSON.");
    return { ok: false, error: "The file isn't valid JSON." };
  }

  const document = asRecord(root);

  if (!document || document["format"] !== PASSCODES_FORMAT) {
    return { ok: false, error: "This file isn't a Passcodes backup." };
  }

  const version = document["version"];

  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 0
  ) {
    return { ok: false, error: "The backup's version number is invalid." };
  }

  if (version < PASSCODES_JSON_VERSION) {
    return {
      ok: false,
      error: `This backup was made by an early test version of Passcodes (version ${version}) and can't be imported.`,
    };
  }

  if (version > PASSCODES_JSON_VERSION) {
    return {
      ok: false,
      error: `This backup uses a newer format (version ${version}) than this app understands (version ${PASSCODES_JSON_VERSION}). Update Passcodes and try again.`,
    };
  }

  const data = asRecord(document["data"]);
  const counts = asRecord(document["counts"]);

  if (!data || !counts) {
    return {
      ok: false,
      error: "The backup is missing its data or item counts.",
    };
  }

  const rawPasswords = data["passwords"];
  const rawCategories = data["categories"];

  if (!Array.isArray(rawPasswords) || !Array.isArray(rawCategories)) {
    return {
      ok: false,
      error: "The backup is missing its passwords or categories list.",
    };
  }

  if (
    counts["passwords"] !== rawPasswords.length ||
    counts["categories"] !== rawCategories.length
  ) {
    return {
      ok: false,
      error:
        "The backup's item counts don't match its contents. The file may be incomplete or edited.",
    };
  }

  const warnings: string[] = [];
  const failures: RecordFailure[] = [];
  const passwords: CandidatePassword[] = [];
  const categories: CandidateCategory[] = [];
  const usedIds = new Set<number>();
  const badTimestamps = { bad: 0 };
  let unknownSources = 0;

  // Informational only: nothing depends on it, so a bad value just warns.
  const exportDate = document["export-date"];

  if (
    exportDate !== undefined &&
    exportDate !== null &&
    !isValidTimestamp(exportDate)
  ) {
    badTimestamps.bad += 1;
  }

  const unknownTables = Object.keys(data).filter(
    (key) => !KNOWN_TABLES.includes(key),
  ).length;

  if (unknownTables > 0) {
    warnings.push(
      `This backup contains ${unknownTables} section(s) this version of Passcodes can't restore. They were ignored.`,
    );
  }

  function claimId(raw: unknown): Read<number> {
    if (!isPositiveInteger(raw)) {
      return { ok: false, reason: "invalid-id" };
    }

    if (usedIds.has(raw)) {
      return { ok: false, reason: "duplicate-id" };
    }

    usedIds.add(raw);
    return { ok: true, value: raw };
  }

  rawPasswords.forEach((raw: unknown, index) => {
    const position = index + 1;
    const fail = (reason: FailureReason) =>
      failures.push({ table: "passwords", position, reason });

    const record = asRecord(raw);

    if (!record) {
      fail("invalid-record");
      return;
    }

    const domain = record["domain"];
    const username = record["username"];
    const password = record["password"];

    if (
      typeof domain !== "string" ||
      typeof username !== "string" ||
      typeof password !== "string"
    ) {
      fail("invalid-field");
      return;
    }

    if (domain.trim() === "") {
      fail("missing-domain");
      return;
    }

    if (username.trim() === "") {
      fail("missing-username");
      return;
    }

    if (password === "") {
      fail("missing-password");
      return;
    }

    const url = readOptionalString(record["url"]);
    const notes = readOptionalString(record["notes"]);
    const applicationIds = readOptionalString(record["application-ids"]);
    const categoryRaw = record["category-id"];
    const deletedRaw = record["deleted-at"];

    if (
      !url.ok ||
      !notes.ok ||
      !applicationIds.ok ||
      (categoryRaw !== undefined &&
        categoryRaw !== null &&
        !isPositiveInteger(categoryRaw)) ||
      // A bad `deleted-at` would silently turn a deleted password into an
      // active one (or the reverse), so it rejects the record.
      (deletedRaw !== undefined &&
        deletedRaw !== null &&
        !isValidTimestamp(deletedRaw))
    ) {
      fail("invalid-field");
      return;
    }

    const id = claimId(record["_id"]);

    if (!id.ok) {
      fail(id.reason);
      return;
    }

    const sourceRaw = record["source"];
    let source: PasswordSource | null = null;

    if (sourceRaw !== undefined && sourceRaw !== null) {
      const known = PASSWORD_SOURCES.find((value) => value === sourceRaw);

      if (known) {
        source = known;
      } else {
        unknownSources += 1;
      }
    }

    passwords.push({
      domain,
      url: url.value,
      username,
      password,
      notes: notes.value,
      // Unusable entries are dropped.
      applicationIds: parseApplicationIds(applicationIds.value).value,
      categorySourceId: isPositiveInteger(categoryRaw) ? categoryRaw : null,
      createdAt: readTimestamp(record["created-at"], badTimestamps),
      updatedAt: readTimestamp(record["updated-at"], badTimestamps),
      deletedAt: isValidTimestamp(deletedRaw) ? deletedRaw : null,
      source,
    });
  });

  rawCategories.forEach((raw: unknown, index) => {
    const position = index + 1;
    const fail = (reason: FailureReason) =>
      failures.push({ table: "categories", position, reason });

    const record = asRecord(raw);

    if (!record) {
      fail("invalid-record");
      return;
    }

    const name = record["name"];

    if (typeof name !== "string" || name.trim() === "") {
      fail("invalid-field");
      return;
    }

    const id = claimId(record["_id"]);

    if (!id.ok) {
      fail(id.reason);
      return;
    }

    categories.push({
      sourceId: id.value,
      name,
      createdAt: readTimestamp(record["created-at"], badTimestamps),
      updatedAt: readTimestamp(record["updated-at"], badTimestamps),
    });
  });

  // A password that points at a category that is not in the file is still a
  // valid password: import it as uncategorized instead of losing it.
  const knownCategoryIds = new Set(categories.map((c) => c.sourceId));
  let danglingReferences = 0;

  for (const candidate of passwords) {
    if (
      candidate.categorySourceId !== null &&
      !knownCategoryIds.has(candidate.categorySourceId)
    ) {
      candidate.categorySourceId = null;
      danglingReferences += 1;
    }
  }

  if (danglingReferences > 0) {
    warnings.push(
      `${danglingReferences} password(s) referred to a category that isn't in the file and will be imported as ${UNCATEGORIZED_LABEL}.`,
    );
  }

  if (unknownSources > 0) {
    warnings.push(
      `${unknownSources} password(s) had an unknown source and were marked as imported.`,
    );
  }

  if (badTimestamps.bad > 0) {
    warnings.push(
      `${badTimestamps.bad} timestamp(s) were invalid and need a fallback during import.`,
    );
  }

  const restoredDeleted = passwords.filter((p) => p.deletedAt !== null).length;

  if (restoredDeleted > 0) {
    warnings.push(
      `${restoredDeleted} password(s) were in Recently deleted when this backup was made and will go back there.`,
    );
  }

  return {
    ok: true,
    data: {
      passwords,
      categories,
      failures,
      warnings,
      detected: rawPasswords.length,
    },
  };
}
