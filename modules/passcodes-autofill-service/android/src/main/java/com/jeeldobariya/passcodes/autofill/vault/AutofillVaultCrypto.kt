package com.jeeldobariya.passcodes.autofill.vault

import android.content.Context
import android.util.Log
import com.jeeldobariya.passcodes.crypto.CryptoError
import com.jeeldobariya.passcodes.crypto.PayloadFormat
import com.jeeldobariya.passcodes.crypto.VaultCipher
import com.jeeldobariya.passcodes.crypto.VaultKeyCache
import com.jeeldobariya.passcodes.crypto.VaultKeyManager
import com.jeeldobariya.passcodes.database.PasscodesDatabase
import com.jeeldobariya.passcodes.database.model.PasswordEntry

/**
 * The one place passcodes-autofill-service decides whether
 * username/password/notes are plain text or ciphertext, and does the
 * actual encrypt/decrypt. passcodes-native-database-service stays
 * crypto-unaware on purpose (it just reads/writes exactly what's in the
 * columns) — everything here composes VaultCipher/VaultKeyManager/
 * VaultKeyCache (passcodes-native-crypto) with PasscodesDatabase
 * (passcodes-native-database-service).
 *
 * Every function here degrades safely: if field-level encryption is off,
 * behaviour is byte-for-byte what it was before this module existed. If
 * encryption is on but no usable key is available (VaultKeyCache is
 * empty), reads drop the affected rows and writes are refused — never
 * surfacing ciphertext as if it were a real value.
 */
internal object AutofillVaultCrypto {
    private const val TAG = "AutofillVaultCrypto"

    fun isEncryptionEnabled(context: Context): Boolean = VaultKeyManager.isEncryptionEnabled(context)

    /**
     * Decrypts every entry's username/password/notes, dropping any entry
     * that can't be decrypted (no cached key, corrupt payload, stale
     * key) rather than ever returning it with ciphertext still in place.
     * A no-op when encryption is off.
     */
    fun decryptForDisplay(context: Context, entries: List<PasswordEntry>): List<PasswordEntry> {
        if (entries.isEmpty() || !isEncryptionEnabled(context)) return entries
        val vaultKey = VaultKeyCache.get() ?: run {
            Log.w(TAG, "Encryption is on but no vault key is cached — dropping ${entries.size} row(s).")
            return emptyList()
        }
        return entries.mapNotNull { decryptEntry(it, vaultKey) }
    }

    /** Single-row counterpart to [decryptForDisplay], for post-unlock delivery. Null = refuse to deliver this row. */
    fun decryptOne(context: Context, entry: PasswordEntry): PasswordEntry? {
        if (!isEncryptionEnabled(context)) return entry
        val vaultKey = VaultKeyCache.get() ?: run {
            Log.w(TAG, "Encryption is on but no vault key is cached — refusing to deliver row ${entry.id}.")
            return null
        }
        return decryptEntry(entry, vaultKey)
    }

    private fun decryptEntry(entry: PasswordEntry, vaultKey: ByteArray): PasswordEntry? = try {
        entry.copy(
            username = VaultCipher.decryptToString(entry.username, vaultKey),
            password = VaultCipher.decryptToString(entry.password, vaultKey),
            notes = entry.notes?.let { VaultCipher.decryptToString(it, vaultKey) }
        )
    } catch (e: CryptoError) {
        Log.e(TAG, "Failed to decrypt row ${entry.id}", e)
        null
    }

    /** What [PasscodesAutofillService] should store, resolved and ready for [PasscodesDatabase.saveResolvedPassword]. */
    data class ResolvedSave(
        val existingId: Long?,
        val username: String,
        val password: String,
        val notes: String
    )

    /**
     * Resolves a save when encryption is on: finds (by decrypting
     * candidates for [normalizedDomain] and comparing to [typedUsername])
     * which existing row this should update, if any, and encrypts the
     * final username/password/notes. Returns null when there's no usable
     * key — the caller should refuse the save (the "safe stopgap") rather
     * than fall back to writing plain text.
     */
    fun prepareSave(
        context: Context,
        database: PasscodesDatabase,
        normalizedDomain: String,
        typedUsername: String,
        typedPassword: String
    ): ResolvedSave? {
        val vaultKey = VaultKeyCache.get() ?: return null
        val descriptor = VaultKeyManager.getDescriptor(context) ?: return null
        val header = try {
            PayloadFormat.decodeHeader(descriptor)
        } catch (e: CryptoError) {
            Log.e(TAG, "Stored encryption descriptor is invalid", e)
            return null
        }

        val candidates = database.getPasswordsByExactDomain(normalizedDomain)
        val existing = candidates.firstNotNullOfOrNull { candidate ->
            val decryptedUsername = try {
                VaultCipher.decryptToString(candidate.username, vaultKey)
            } catch (e: CryptoError) {
                null
            }
            candidate.takeIf { decryptedUsername == typedUsername }
        }

        // Mirrors upsertFromAutofill's own behaviour exactly: a brand-new
        // row gets the bare "saved" marker; updating an existing row
        // re-marks it as "updated" without stacking the marker, and
        // preserves anything the user appended after it -- which means
        // decrypting the existing notes first, merging in plain text,
        // then encrypting the result below like everything else here.
        val notesPlain = if (existing != null) {
            val existingNotesPlain = existing.notes?.let { ciphertext ->
                try {
                    VaultCipher.decryptToString(ciphertext, vaultKey)
                } catch (e: CryptoError) {
                    null
                }
            }
            database.mergeAutofillNotes(existingNotesPlain)
        } else {
            database.autofillSavedNote()
        }

        return ResolvedSave(
            existingId = existing?.id,
            username = VaultCipher.encryptString(typedUsername, vaultKey, header),
            password = VaultCipher.encryptString(typedPassword, vaultKey, header),
            notes = VaultCipher.encryptString(notesPlain, vaultKey, header)
        )
    }
}
