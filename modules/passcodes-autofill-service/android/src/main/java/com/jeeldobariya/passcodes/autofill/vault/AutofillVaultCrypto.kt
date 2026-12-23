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
 *
 * The "is encryption on" check above is a flag mirrored from JS
 * (VaultKeyManager.isEncryptionEnabled) — it's the normal source of
 * truth, but it's still just a flag, separate from the actual column
 * bytes. If it's ever wrong or stale while a row is genuinely ciphertext
 * (e.g. a SharedPreferences write raced a process death), the
 * "encryption is off" branch below would otherwise hand that ciphertext
 * straight to a website as if it were a real password. [looksLikeCiphertext]
 * is a second, independent check against the bytes themselves — a real
 * plaintext password essentially never happens to also be valid strict
 * base64 decoding to a well-formed Passcodes V2 header (right version,
 * right KDF id, in-range KDF params, right minimum length) — so this
 * catches that mismatch and drops the row instead of ever filling it.
 */
internal object AutofillVaultCrypto {
    private const val TAG = "AutofillVaultCrypto"

    fun isEncryptionEnabled(context: Context): Boolean = VaultKeyManager.isEncryptionEnabled(context)

    /**
     * True when encryption is on, nothing is cached in [VaultKeyCache]
     * right now (e.g. this is a cold start of Autofill's own process --
     * the main app isn't running to have warmed it), but the user HAS
     * opted in to biometric Autofill unlock (a wrapped key is stored via
     * [VaultKeyManager.isStored]). This is the one case a real unlock
     * prompt can actually help -- both callers that check it launch
     * [com.jeeldobariya.passcodes.autofill.unlock.AutofillUnlockActivity]
     * to do the Keystore unwrap, even if the user never turned on the
     * separate, older "lock my saved logins" preference: [PasscodesAutofillService]
     * routes a *fill* through the locked/"tap to unlock" presentation this
     * way (see its `resolveBiometricGateActive`), and a *save* the same
     * way through [com.jeeldobariya.passcodes.autofill.unlock.AutofillSaveUnlock],
     * since without this there is no way for a cold-started Autofill
     * process to ever get a key again except by the user reopening the
     * main app. One real gap remains on a device with no biometric
     * enrolled at all (nothing for either prompt to authenticate
     * against): a fill still just drops the rows rather than offering a
     * locked placeholder, since there'd be nothing to tap. False whenever
     * there's nothing to unwrap (no opt-in) -- then the existing safe
     * stopgap (drop the rows / refuse the save) is still correct, since
     * prompting would have nothing to unlock.
     */
    fun needsUnlockToDecrypt(context: Context): Boolean =
        isEncryptionEnabled(context) && VaultKeyCache.get() == null && VaultKeyManager.isStored(context)

    /** True if [value] parses as a well-formed Passcodes V2 payload — i.e. is almost certainly ciphertext, not a real typed value. */
    private fun looksLikeCiphertext(value: String?): Boolean {
        if (value.isNullOrEmpty()) return false
        return try {
            PayloadFormat.parsePayload(value)
            true
        } catch (e: CryptoError) {
            false
        }
    }

    private fun isSuspiciouslyCiphertext(entry: PasswordEntry): Boolean =
        looksLikeCiphertext(entry.username) || looksLikeCiphertext(entry.password) || looksLikeCiphertext(entry.notes)

    /**
     * Decrypts every entry's username/password/notes, dropping any entry
     * that can't be decrypted (no cached key, corrupt payload, stale
     * key) rather than ever returning it with ciphertext still in place.
     * A no-op when encryption is off -- unless a row looks like ciphertext
     * anyway (see the class doc comment), in which case it's dropped too.
     */
    fun decryptForDisplay(context: Context, entries: List<PasswordEntry>): List<PasswordEntry> {
        if (entries.isEmpty()) return entries
        if (!isEncryptionEnabled(context)) {
            return entries.filterNot { entry ->
                isSuspiciouslyCiphertext(entry).also {
                    if (it) Log.w(TAG, "Encryption reads as off but row ${entry.id} looks like ciphertext — dropping it defensively.")
                }
            }
        }
        val vaultKey = VaultKeyCache.get() ?: run {
            Log.w(TAG, "Encryption is on but no vault key is cached — dropping ${entries.size} row(s).")
            return emptyList()
        }
        return entries.mapNotNull { decryptEntry(it, vaultKey) }
    }

    /** Single-row counterpart to [decryptForDisplay], for post-unlock delivery. Null = refuse to deliver this row. */
    fun decryptOne(context: Context, entry: PasswordEntry): PasswordEntry? {
        if (!isEncryptionEnabled(context)) {
            if (isSuspiciouslyCiphertext(entry)) {
                Log.w(TAG, "Encryption reads as off but row ${entry.id} looks like ciphertext — refusing to deliver it.")
                return null
            }
            return entry
        }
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
