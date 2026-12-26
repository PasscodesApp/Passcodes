package com.jeeldobariya.passcodes.autofill.information

import android.content.Context
import android.util.Log
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.jeeldobariya.passcodes.autofill.vault.AutofillVaultCrypto
import com.jeeldobariya.passcodes.crypto.CryptoError
import com.jeeldobariya.passcodes.crypto.PayloadFormat
import com.jeeldobariya.passcodes.crypto.VaultCipher
import com.jeeldobariya.passcodes.crypto.VaultKeyCache
import com.jeeldobariya.passcodes.crypto.VaultKeyManager
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject

/**
 * Where the user's Autofill personal details live: a Preferences
 * DataStore of their own, deliberately separate from the settings file
 * ("passcodes_autofill_settings") and from the Drizzle-managed
 * passwords database.
 *
 *  - Entered and edited on [com.jeeldobariya.passcodes.autofill.settings.AutofillPersonalDetailsActivity],
 *    a native screen reached from Autofill settings — not from React
 *    Native. The bridge only exposes a read-only `getAutofillInformation`
 *    (and `clearAutofillInformation`), in case the app ever wants to
 *    show a "details configured" badge.
 *  - The Autofill service and unlock screen read it directly.
 *
 * The whole record is kept as one JSON string under a single key, so an
 * update is atomic and a half-written record can't exist.
 *
 * Encrypted the same way passwords are (see [AutofillVaultCrypto], which
 * this reuses the vault-key-state checks from): when field-level
 * encryption is on, the whole JSON blob is encrypted as one payload with
 * [VaultCipher] using whatever [VaultKeyCache] holds right now. A no-op
 * (plain JSON) when encryption is off, same as before this was added.
 * This data is local to the device: it is not part of the password
 * database and is not covered by import/export.
 *
 * Privacy: nothing here ever logs the data, and exception messages
 * (which can quote the JSON) are never logged — only the exception type.
 */
private val Context.autofillInformationDataStore by preferencesDataStore(name = "passcodes_autofill_information")

object AutofillInformationStore {

    private const val TAG = "AutofillInformation"
    private val KEY_INFORMATION = stringPreferencesKey("information_v1")

    /**
     * The stored details, or an empty record if none -- or if encryption
     * is on and nothing is cached right now (see
     * [AutofillVaultCrypto.needsUnlockToDecrypt]; a caller that needs to
     * tell "really nothing saved" apart from "can't read it right now"
     * should check that first, as [AutofillPersonalDetailsActivity] and
     * [PasscodesAutofillService] both do).
     */
    suspend fun get(context: Context): AutofillInformation {
        val raw = context.autofillInformationDataStore.data.first()[KEY_INFORMATION]
            ?: return AutofillInformation()
        return decode(context, raw)
    }

    /**
     * Validates and saves [information]; returns what was actually
     * stored. Throws [VaultLockedException] if encryption is on but no
     * vault key is available right now -- never silently writes plain
     * text in that case, and never silently drops the edit either (the
     * caller should keep what the user typed and show an error).
     */
    suspend fun set(context: Context, information: AutofillInformation): AutofillInformation {
        val clean = information.sanitized()
        context.autofillInformationDataStore.edit { prefs ->
            if (clean.isEmpty) prefs.remove(KEY_INFORMATION) else prefs[KEY_INFORMATION] = encode(context, clean)
        }
        return get(context)
    }

    suspend fun clear(context: Context): AutofillInformation {
        context.autofillInformationDataStore.edit { it.remove(KEY_INFORMATION) }
        return get(context)
    }

    /** Thrown by [set] when encryption is on but there's no usable vault key to encrypt with. */
    class VaultLockedException(message: String) : Exception(message)

    // -- Serialisation ---------------------------------------------------

    private fun encode(context: Context, information: AutofillInformation): String {
        val json = JSONObject(information.toMap()).toString()
        if (!AutofillVaultCrypto.isEncryptionEnabled(context)) return json

        val vaultKey = VaultKeyCache.get()
            ?: throw VaultLockedException("Encryption is on but no vault key is cached.")
        val descriptor = VaultKeyManager.getDescriptor(context)
            ?: throw VaultLockedException("Encryption is on but no descriptor is recorded.")
        val header = try {
            PayloadFormat.decodeHeader(descriptor)
        } catch (e: CryptoError) {
            throw VaultLockedException("Stored encryption descriptor is invalid.")
        }
        return VaultCipher.encryptString(json, vaultKey, header)
    }

    /** Never throws -- an unreadable record (corrupt, or a cold cache) safely degrades to an empty one. */
    private fun decode(context: Context, raw: String): AutofillInformation = try {
        val json = if (AutofillVaultCrypto.isEncryptionEnabled(context)) {
            val vaultKey = VaultKeyCache.get() ?: return AutofillInformation()
            VaultCipher.decryptToString(raw, vaultKey)
        } else {
            raw
        }
        AutofillInformation.fromMap(toKotlin(JSONObject(json)) as? Map<*, *>)
    } catch (e: Exception) {
        Log.e(TAG, "Stored information could not be read (${e.javaClass.simpleName})")
        AutofillInformation()
    }

    private fun toKotlin(value: Any?): Any? = when (value) {
        is JSONObject -> value.keys().asSequence().associateWith { toKotlin(value.opt(it)) }
        is JSONArray -> (0 until value.length()).map { toKotlin(value.opt(it)) }
        JSONObject.NULL -> null
        else -> value
    }
}
