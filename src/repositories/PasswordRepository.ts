import type { DrizzleDatabase } from "@/db/provider";
import { passwords } from "@/db/schema";
// Imports the pure cipher submodule directly, not the `@/features/vault`
// barrel: that barrel also exports a React component (VaultUnlockScreen)
// and this repository should stay free of UI/React imports.
import {
  decryptPasswordRow,
  encryptNewPasswordFields,
  encryptPasswordFields,
  encryptPasswordFieldsPatch,
} from "@/features/vault/cipher";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { CURRENT_TIMESTAMP_SQL } from "@/libs/timestamp_unixepoch_utils";
import { pickEditablePasswordFields } from "./passwordChanges";

/** Evaluated by SQLite (`sql.raw`), not bound as a text value. */
const NOW = sql.raw(CURRENT_TIMESTAMP_SQL);

/** SQLite limits the number of bound variables, so big batches are chunked. */
const BATCH_SIZE = 500;

/** Rows per transaction when importing. */
const IMPORT_CHUNK_SIZE = 200;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }

  return chunks;
}

export interface CreatePasswordInput {
  domain: string;
  username: string;
  password: string;
  notes?: string | null;
  url?: string | null;
  /** Comma-separated application IDs (see libs/application_ids), `null` = none. */
  applicationIds?: string | null;
  /** `null` / omitted = Uncategorized. */
  categoryId?: number | null;
}

/** One password to import. Timestamps are kept as given; `null` = now. */
export interface ImportPasswordRow {
  domain: string;
  username: string;
  password: string;
  notes: string | null;
  url: string | null;
  applicationIds: string | null;
  categoryId: number | null;
  createdAt: number | null;
  updatedAt: number | null;
  /** Set = the row is imported straight into "Recently deleted". */
  deletedAt: number | null;
  /** `null` = `IMPORTED`. */
  source: "IMPORTED" | "APPLICATION" | "AUTOFILL" | null;
}

export interface ImportManyResult {
  /** Indexes (into the rows passed in) that were committed. */
  insertedIndexes: number[];
  /** Indexes that could not be written. */
  failedIndexes: number[];
}

export interface UpdatePasswordInput {
  domain?: string;
  username?: string;
  password?: string;
  notes?: string | null;
  url?: string | null;
  /** Comma-separated application IDs, `null` = none. */
  applicationIds?: string | null;
  /** `null` = move to Uncategorized. */
  categoryId?: number | null;
}

export class PasswordRepository {
  constructor(private readonly db: DrizzleDatabase) {}

  /**
   * Observes active passwords only.
   */
  observeAll() {
    return this.db.select().from(passwords).where(isNull(passwords.deletedAt));
  }

  /**
   * Observes active passwords in ONE category.
   *
   * null = Uncategorized.
   */
  observeByCategory(categoryId: number | null) {
    return this.db
      .select()
      .from(passwords)
      .where(
        and(
          isNull(passwords.deletedAt),
          categoryId === null
            ? isNull(passwords.categoryId)
            : eq(passwords.categoryId, categoryId),
        ),
      );
  }

  /**
   * Observes soft-deleted passwords ("Recently deleted"), the most recently
   * deleted first.
   */
  observeDeleted() {
    return this.db
      .select()
      .from(passwords)
      .where(isNotNull(passwords.deletedAt))
      .orderBy(desc(passwords.deletedAt), desc(passwords.id));
  }

  /** Number of soft-deleted passwords. */
  async countDeleted() {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(passwords)
      .where(isNotNull(passwords.deletedAt));

    return Number(row?.count ?? 0);
  }

  /**
   * Returns category IDs for active passwords only.
   */
  observeCategoryIds() {
    return this.db
      .select({ categoryId: passwords.categoryId })
      .from(passwords)
      .where(isNull(passwords.deletedAt));
  }

  /** Same rows as {@link observeAll}, decrypted (see the file doc comment at the top of the encryption helpers). */
  async getAll() {
    const rows = await this.observeAll();
    return rows.map(decryptPasswordRow);
  }

  /**
   * EVERY password, soft-deleted ones included, oldest id first. Used by the
   * Passcodes backup so a restore reproduces the exact state of the app.
   */
  async getAllForBackup() {
    const rows = await this.db.select().from(passwords).orderBy(passwords.id);
    return rows.map(decryptPasswordRow);
  }

  /** Total number of active passwords. */
  async count() {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(passwords)
      .where(isNull(passwords.deletedAt));

    return Number(row?.count ?? 0);
  }

  /**
   * Returns an active password, or undefined if it doesn't exist
   * or has been soft-deleted.
   */
  async getById(id: number) {
    const [password] = await this.db
      .select()
      .from(passwords)
      .where(and(eq(passwords.id, id), isNull(passwords.deletedAt)));

    return password ? decryptPasswordRow(password) : password;
  }

  async create(data: CreatePasswordInput) {
    const [createdPassword] = await this.db
      .insert(passwords)
      .values({ source: "APPLICATION", ...data, ...encryptNewPasswordFields(data) })
      .returning();

    return createdPassword ? decryptPasswordRow(createdPassword) : createdPassword;
  }

  /**
   * Imports passwords in chunks, preserving their timestamps, `deleted_at`
   * and `source` (a row without a source becomes `IMPORTED`).
   */
  async importMany(
    rows: readonly ImportPasswordRow[],
  ): Promise<ImportManyResult> {
    const insertedIndexes: number[] = [];
    const failedIndexes: number[] = [];

    const toValues = (
      row: ImportPasswordRow,
    ): typeof passwords.$inferInsert => {
      const encrypted = encryptPasswordFields(row);
      return {
        domain: row.domain,
        username: encrypted.username,
        password: encrypted.password,
        notes: encrypted.notes,
        url: row.url,
        applicationIds: row.applicationIds,
        categoryId: row.categoryId,
        createdAt: row.createdAt ?? undefined,
        updatedAt: row.updatedAt ?? undefined,
        deletedAt: row.deletedAt ?? undefined,
        source: row.source ?? "IMPORTED",
      };
    };

    for (let start = 0; start < rows.length; start += IMPORT_CHUNK_SIZE) {
      const slice = rows.slice(start, start + IMPORT_CHUNK_SIZE);

      try {
        this.db.transaction((tx) => {
          for (const row of slice) {
            tx.insert(passwords).values(toValues(row)).run();
          }
        });

        slice.forEach((_, offset) => insertedIndexes.push(start + offset));
      } catch (e: unknown) {
        console.error(e);
        slice.forEach((row, offset) => {
          try {
            this.db.insert(passwords).values(toValues(row)).run();
            insertedIndexes.push(start + offset);
          } catch (e: unknown) {
            console.error(e);
            failedIndexes.push(start + offset);
          }
        });
      }

      // The SQLite driver is synchronous: give the UI thread a turn.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    return { insertedIndexes, failedIndexes };
  }

  /**
   * Updates active passwords only.
   */
  async update(id: number, data: UpdatePasswordInput) {
    const patch = pickEditablePasswordFields(data);

    const [updatedPassword] = await this.db
      .update(passwords)
      // TODO:
      // `updated_at` is refreshed by the schema's `$onUpdateFn`. Only the
      // editable fields are passed on: callers may hand over more (e.g. the
      // form state with its formatted "Updated" text), and that must never be
      // written into a column.
      .set({ ...patch, ...encryptPasswordFieldsPatch(patch) })
      .where(and(eq(passwords.id, id), isNull(passwords.deletedAt)))
      .returning();

    return updatedPassword ? decryptPasswordRow(updatedPassword) : updatedPassword;
  }

  /**
   * Soft-deletes one password.
   *
   * Returns the updated row, or undefined if it isn't active.
   */
  async delete(id: number) {
    const [deletedPassword] = await this.db
      .update(passwords)
      .set({ deletedAt: NOW })
      .where(and(eq(passwords.id, id), isNull(passwords.deletedAt)))
      .returning();

    return deletedPassword;
  }

  /** Number of active passwords in ONE category. */
  async countByCategory(categoryId: number) {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(passwords)
      .where(
        and(eq(passwords.categoryId, categoryId), isNull(passwords.deletedAt)),
      );

    return Number(row?.count ?? 0);
  }

  /**
   * Moves active passwords to a category (null = Uncategorized).
   */
  async moveToCategory(ids: number[], categoryId: number | null) {
    if (ids.length === 0) {
      return;
    }

    this.db.transaction((tx) => {
      for (const idChunk of chunk(ids, BATCH_SIZE)) {
        tx.update(passwords)
          .set({ categoryId })
          .where(
            and(inArray(passwords.id, idChunk), isNull(passwords.deletedAt)),
          )
          .run();
      }
    });
  }

  /**
   * Soft-deletes many active passwords in one transaction.
   */
  async deleteMany(ids: number[]) {
    if (ids.length === 0) {
      return;
    }

    this.db.transaction((tx) => {
      for (const idChunk of chunk(ids, BATCH_SIZE)) {
        tx.update(passwords)
          .set({ deletedAt: NOW })
          .where(
            and(inArray(passwords.id, idChunk), isNull(passwords.deletedAt)),
          )
          .run();
      }
    });
  }

  /**
   * Restores soft-deleted passwords. A password whose category was deleted
   * in the meantime comes back as Uncategorized, never with a dangling
   * category.
   */
  async restoreMany(ids: number[]) {
    if (ids.length === 0) {
      return;
    }

    this.db.transaction((tx) => {
      for (const idChunk of chunk(ids, BATCH_SIZE)) {
        tx.update(passwords)
          .set({ deletedAt: null })
          .where(
            and(inArray(passwords.id, idChunk), isNotNull(passwords.deletedAt)),
          )
          .run();

        tx.update(passwords)
          .set({ categoryId: null })
          .where(
            and(
              inArray(passwords.id, idChunk),
              isNotNull(passwords.categoryId),
              sql`${passwords.categoryId} NOT IN (SELECT id FROM categories)`,
            ),
          )
          .run();
      }
    });
  }

  /**
   * PERMANENTLY removes passwords. Only passwords that are already in
   * "Recently deleted" can be removed this way, so an active password can
   * never be destroyed by mistake.
   */
  async permanentlyDeleteMany(ids: number[]) {
    if (ids.length === 0) {
      return;
    }

    this.db.transaction((tx) => {
      for (const idChunk of chunk(ids, BATCH_SIZE)) {
        tx.delete(passwords)
          .where(
            and(inArray(passwords.id, idChunk), isNotNull(passwords.deletedAt)),
          )
          .run();
      }
    });
  }

  /** PERMANENTLY removes everything in "Recently deleted". */
  async permanentlyDeleteAllDeleted() {
    await this.db.delete(passwords).where(isNotNull(passwords.deletedAt));
  }

  /**
   * Rewrites `username`/`password`/`notes` for EVERY row (active and
   * soft-deleted alike) using `transform`, in one atomic transaction: either
   * every row ends up in the new state or, on any error, none do. Used by
   * the vault's "Apply settings" migration to switch the whole table between
   * plaintext and encrypted at rest.
   *
   * Deliberately cipher-unaware: `transform` is handed the raw column values
   * (not run through {@link decryptPasswordRow}, to avoid double-transforming
   * them) and must return the raw values to write back.
   *
   * Returns the number of rows rewritten.
   */
  async reencryptAll(
    transform: (row: {
      id: number;
      username: string;
      password: string;
      notes: string | null;
    }) => { username: string; password: string; notes: string | null },
  ): Promise<number> {
    const rows = await this.db
      .select({
        id: passwords.id,
        username: passwords.username,
        password: passwords.password,
        notes: passwords.notes,
      })
      .from(passwords)
      .orderBy(passwords.id);

    if (rows.length === 0) {
      return 0;
    }

    this.db.transaction((tx) => {
      for (const row of rows) {
        const next = transform(row);
        tx.update(passwords)
          .set({
            username: next.username,
            password: next.password,
            notes: next.notes,
          })
          .where(eq(passwords.id, row.id))
          .run();
      }
    });

    return rows.length;
  }
}
