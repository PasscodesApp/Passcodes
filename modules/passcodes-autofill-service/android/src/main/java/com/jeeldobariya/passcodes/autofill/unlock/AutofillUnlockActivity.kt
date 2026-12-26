package com.jeeldobariya.passcodes.autofill.unlock

import com.jeeldobariya.passcodes.autofill.R
import com.jeeldobariya.passcodes.database.PasscodesDatabase
import com.jeeldobariya.passcodes.database.model.PasswordEntry
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.service.autofill.Dataset
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue

import androidx.annotation.RequiresApi
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.jeeldobariya.passcodes.autofill.identity.FillValue
import com.jeeldobariya.passcodes.autofill.identity.IdentityFiller
import com.jeeldobariya.passcodes.autofill.information.AutofillInformationStore
import com.jeeldobariya.passcodes.autofill.security.DeviceSecurity
import com.jeeldobariya.passcodes.autofill.vault.AutofillVaultCrypto
import com.jeeldobariya.passcodes.crypto.VaultKeyCache
import com.jeeldobariya.passcodes.crypto.VaultKeyManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Transparent, non-visible host for the Autofill "tap to unlock" step.
 *
 * Reached two different ways. Usually the system launches it (via the
 * IntentSender set with Dataset.Builder#setAuthentication) when the user
 * taps a locked credential suggestion built in PasscodesAutofillService:
 * it shows a biometric/device-credential prompt and, only on success,
 * re-reads that one credential by id and hands the real values back to
 * the Autofill framework. The other way is a save-time unlock (see
 * [AutofillSaveUnlock]): PasscodesAutofillService starts it directly
 * (onSaveRequest has no Activity of its own to show a prompt from
 * either) when the vault key cache has gone cold but a wrapped key is
 * stored, and reports the outcome back through [AutofillSaveUnlock]
 * instead of a result Intent -- nothing is filled by that path.
 *
 * Carries no secret in its own Intent either direction — only a row id
 * and the AutofillIds to fill once unlocked (or, for a save-time
 * unlock, nothing more than a destination label and a request id). The
 * real values are read fresh from the database after authentication
 * succeeds, never passed in or cached beforehand.
 */
@RequiresApi(Build.VERSION_CODES.O)
class AutofillUnlockActivity : AppCompatActivity() {

    // Set only for the save-unlock path (see EXTRA_SAVE_REQUEST_ID below).
    // onDestroy is a safety net: every explicit exit from that path already
    // calls AutofillSaveUnlock.complete itself, but if this activity is
    // torn down some other way first (process death, user swiping it away
    // mid-prompt), the waiting coroutine back in the service must still be
    // released rather than hang forever. complete() is a no-op once
    // already called, so this never double-resolves it.
    private var pendingSaveRequestId: String? = null

    override fun onDestroy() {
        super.onDestroy()
        pendingSaveRequestId?.let { AutofillSaveUnlock.complete(it, success = false) }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        dispatch(intent)
    }

    // launchMode="singleInstance" (AndroidManifest) means there is only
    // ever one instance of this activity system-wide: a second concurrent
    // request -- a save-time unlock arriving while a tap-to-unlock prompt
    // from a fill is still up, however unlikely in practice since each
    // path finishes itself immediately after one use -- would be routed
    // here, not to a fresh onCreate, and silently ignored without this
    // override.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        dispatch(intent)
    }

    private fun dispatch(intent: Intent) {
        val destination = intent.getStringExtra(EXTRA_DESTINATION).orEmpty()

        // A save-time unlock (PasscodesAutofillService.onSaveRequest, via
        // AutofillSaveUnlock) takes its own path too: unlike every other
        // branch here, nothing is filled -- the caller is a suspended
        // coroutine back in the service waiting on AutofillSaveUnlock's
        // Deferred, not the Autofill framework waiting on a result Intent.
        intent.getStringExtra(EXTRA_SAVE_REQUEST_ID)?.let { requestId ->
            pendingSaveRequestId = requestId
            startSaveUnlock(requestId, destination)
            return
        }

        // Personal details (email, phone, address…) take their own path.
        if (intent.hasExtra(EXTRA_IS_IDENTITY)) {
            startIdentityUnlock(destination)
            return
        }

        val rowId = intent.getLongExtra(EXTRA_ROW_ID, NO_ROW_ID)
        val usernameId = intent.autofillIdExtra(EXTRA_USERNAME_AUTOFILL_ID)
        val passwordId = intent.autofillIdExtra(EXTRA_PASSWORD_AUTOFILL_ID)

        if (rowId == NO_ROW_ID || (usernameId == null && passwordId == null)) {
            finishCancelled()
            return
        }

        val biometricManager = BiometricManager.from(this)

        if (biometricManager.canAuthenticate(ALLOWED_AUTHENTICATORS) != BiometricManager.BIOMETRIC_SUCCESS) {
            // Nothing enrolled to authenticate against (no biometrics,
            // no device PIN/pattern/password set up). Rather than lock
            // the user out of their own vault, proceed as if unlocked —
            // the same call made for "no security configured at all".
            // If encryption is on, this is still safe: completeWithCredential
            // decrypts via whatever's in VaultKeyCache (warmed by the RN app
            // unlocking with the master password), and refuses the row if
            // nothing usable is cached — it never falls back to plain text.
            completeWithCredential(rowId, usernameId, passwordId)
            return
        }

        // Three cases once encryption is on and the cache has gone cold:
        // a wrapped key exists (this prompt must also re-warm the cache
        // via a crypto-bound Keystore unwrap), nothing is stored anywhere
        // (nothing to decrypt with — don't bother prompting), or encryption
        // is simply off (today's plain UI gate, unchanged).
        if (AutofillVaultCrypto.isEncryptionEnabled(applicationContext) && VaultKeyCache.get() == null) {
            if (!VaultKeyManager.isStored(applicationContext)) {
                finishCancelled()
                return
            }
            showBiometricPrompt(destination, requireCryptoUnwrap = true) {
                completeWithCredential(rowId, usernameId, passwordId)
            }
            return
        }

        showBiometricPrompt(destination) { completeWithCredential(rowId, usernameId, passwordId) }
    }

    /**
     * Personal details are stricter than saved logins: with no secure
     * lock screen there is nothing to authenticate against, so nothing
     * is filled (a login would proceed; these never do).
     */
    private fun startIdentityUnlock(destination: String) {
        val payload = IdentityUnlockExtras.read(intent)
        if (payload == null ||
            !DeviceSecurity.isDeviceSecure(this) ||
            BiometricManager.from(this).canAuthenticate(ALLOWED_AUTHENTICATORS) != BiometricManager.BIOMETRIC_SUCCESS
        ) {
            finishCancelled()
            return
        }

        // Same three cases as the saved-login path above: once personal
        // details are encrypted (AutofillInformationStore) and the cache
        // has gone cold, this tap must also re-warm it via a crypto-bound
        // Keystore unwrap -- otherwise completeWithIdentity's subsequent
        // AutofillInformationStore.get() would have nothing to decrypt
        // with and would just deliver an empty record.
        if (AutofillVaultCrypto.isEncryptionEnabled(applicationContext) && VaultKeyCache.get() == null) {
            if (!VaultKeyManager.isStored(applicationContext)) {
                finishCancelled()
                return
            }
            showBiometricPrompt(destination, requireCryptoUnwrap = true) {
                completeWithIdentity(payload)
            }
            return
        }

        showBiometricPrompt(destination) { completeWithIdentity(payload) }
    }

    /**
     * Unwraps the stored vault key via a crypto-bound biometric prompt and
     * reports the outcome back through [AutofillSaveUnlock] -- called only
     * when the service already confirmed a wrapped key exists
     * ([com.jeeldobariya.passcodes.crypto.VaultKeyManager.isStored], via
     * [com.jeeldobariya.passcodes.autofill.vault.AutofillVaultCrypto.needsUnlockToDecrypt]),
     * so there's always something here for the prompt to unwrap.
     */
    private fun startSaveUnlock(requestId: String, destination: String) {
        // The crypto-bound unwrap below can only ever use BIOMETRIC_STRONG
        // (never DEVICE_CREDENTIAL, see showBiometricPrompt's doc comment),
        // so check that specific class is actually available before
        // bothering to show a prompt at all -- same reasoning as the plain
        // fill path's canAuthenticate(ALLOWED_AUTHENTICATORS) check above,
        // just against the narrower class this path actually needs.
        if (BiometricManager.from(this).canAuthenticate(BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) {
            pendingSaveRequestId = null
            AutofillSaveUnlock.complete(requestId, success = false)
            finish()
            return
        }

        showBiometricPrompt(destination, requireCryptoUnwrap = true) {
            // showBiometricPrompt's onSuccess fires even when the crypto
            // unwrap itself failed partway through (see its own doc
            // comment on cryptoObject) -- VaultKeyCache is the actual
            // source of truth for whether this attempt produced a usable
            // key, so check it rather than assuming success here.
            pendingSaveRequestId = null
            AutofillSaveUnlock.complete(requestId, success = VaultKeyCache.get() != null)
            finish()
        }
    }

    /**
     * [requireCryptoUnwrap] — only ever true for the saved-login path, and
     * only when field-level encryption is on, VaultKeyCache has gone cold,
     * and a wrapped vault key is actually stored: in that one case this
     * prompt must be bound to VaultKeyManager's Keystore cipher via a
     * CryptoObject (which, per the Keystore key's own constraints, means
     * BIOMETRIC_STRONG only — no device-credential fallback), so a
     * successful authentication also unwraps the raw vault key and warms
     * [VaultKeyCache] for this and subsequent fill requests. Every other
     * call keeps today's plain, no-CryptoObject prompt.
     */
    private fun showBiometricPrompt(
        destination: String,
        requireCryptoUnwrap: Boolean = false,
        onSuccess: () -> Unit
    ) {
        val cryptoObject = if (requireCryptoUnwrap) {
            buildUnwrapCryptoObject() ?: run {
                // The stored key was invalidated (new biometric enrolled,
                // screen lock removed) and has already been revoked —
                // nothing to warm the cache with, so there's no point
                // prompting. completeWithCredential will still try
                // VaultKeyCache (likely empty) and refuse cleanly.
                onSuccess()
                return
            }
        } else {
            null
        }

        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                val authorizedCipher = result.cryptoObject?.cipher
                if (cryptoObject != null && authorizedCipher != null) {
                    val stored = VaultKeyManager.loadKey(applicationContext)
                    if (stored != null) {
                        try {
                            val vaultKey = authorizedCipher.doFinal(stored.wrappedKey)
                            // Shared cache, shared TTL (VaultKeyManager owns
                            // the setting) -- this is the same cache the main
                            // app warms on its own unlock, so this one tap
                            // covers both concerns for the same window.
                            VaultKeyManager.cacheVaultKey(applicationContext, vaultKey)
                        } catch (e: Exception) {
                            // Wrapped bytes didn't authenticate under the
                            // Keystore key — the stored blob is unusable.
                            // completeWithCredential will find the cache
                            // still empty and refuse the row cleanly.
                            VaultKeyManager.revoke(applicationContext)
                        }
                    }
                }
                onSuccess()
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                // Covers user cancel, lockout, negative button, etc. —
                // all treated the same: no fill, no crash, just close.
                finishCancelled()
            }

            // onAuthenticationFailed (e.g. one unmatched fingerprint) is
            // intentionally not overridden — the system prompt stays
            // open on its own and lets the user retry.
        }

        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this), callback)

        // Naming the destination lets the user spot a form they didn't expect.
        val subtitle = if (destination.isNotBlank()) {
            getString(R.string.autofill_unlock_subtitle_destination, destination)
        } else {
            getString(R.string.autofill_unlock_subtitle)
        }

        val promptInfoBuilder = BiometricPrompt.PromptInfo.Builder()
            .setTitle(getString(R.string.autofill_unlock_title))
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(if (cryptoObject != null) BIOMETRIC_STRONG else ALLOWED_AUTHENTICATORS)

        // BiometricPrompt requires EITHER DEVICE_CREDENTIAL among the
        // allowed authenticators (which supplies its own built-in
        // cancel/fallback) OR an explicit negative button text -- never
        // neither. The crypto-bound unwrap path above can only ever use
        // BIOMETRIC_STRONG alone (a Keystore CryptoObject can't combine
        // with device credential), so it's the one case that needs this
        // set explicitly. Some OS versions tolerated the omission; Android
        // 15 throws IllegalArgumentException("Negative text must be set
        // and non-empty") from the framework's own Builder -- this crashed
        // the whole Autofill-hosting process on a real Android 15 device
        // the first time this path actually ran (a fully cold cache).
        if (cryptoObject != null) {
            promptInfoBuilder.setNegativeButtonText(getString(R.string.autofill_action_cancel))
        }

        val promptInfo = promptInfoBuilder.build()

        if (cryptoObject != null) {
            prompt.authenticate(promptInfo, cryptoObject)
        } else {
            prompt.authenticate(promptInfo)
        }
    }

    /** Null if there's nothing stored, or the stored key was invalidated (already revoked in that case). */
    private fun buildUnwrapCryptoObject(): BiometricPrompt.CryptoObject? {
        val stored = VaultKeyManager.loadKey(applicationContext) ?: return null
        val cipher = try {
            VaultKeyManager.createUnwrapCipher(stored.iv)
        } catch (e: VaultKeyManager.KeyInvalidatedException) {
            VaultKeyManager.revoke(applicationContext)
            return null
        }
        return BiometricPrompt.CryptoObject(cipher)
    }

    private fun completeWithIdentity(payload: IdentityUnlockExtras.Payload) {
        lifecycleScope.launch {
            val info = withContext(Dispatchers.IO) { AutofillInformationStore.get(applicationContext) }

            val datasetBuilder = Dataset.Builder()
            var filled = 0
            for (field in payload.fields) {
                val value = IdentityFiller.resolve(info, payload.selection, field.spec) ?: continue
                datasetBuilder.setValue(field.id, value.toAutofillValue())
                filled++
            }

            if (filled == 0) {
                finishCancelled()
                return@launch
            }

            val resultIntent = Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, datasetBuilder.build())
            setResult(RESULT_OK, resultIntent)
            finish()
        }
    }

    private fun FillValue.toAutofillValue(): AutofillValue = when (this) {
        is FillValue.Text -> AutofillValue.forText(value)
        is FillValue.ListIndex -> AutofillValue.forList(index)
        is FillValue.DateMillis -> AutofillValue.forDate(millis)
    }

    private fun completeWithCredential(rowId: Long, usernameId: AutofillId?, passwordId: AutofillId?) {
        lifecycleScope.launch {
            // The row lookup is file I/O: do it on the IO dispatcher, then
            // resume on the main thread (lifecycleScope's default) to
            // deliver the result. If the screen is destroyed meanwhile,
            // the coroutine is cancelled and nothing is delivered.
            val entry = withContext(Dispatchers.IO) {
                PasscodesDatabase(applicationContext).getPasswordById(rowId)
            }
            deliverCredential(entry, usernameId, passwordId)
        }
    }

    private fun deliverCredential(entry: PasswordEntry?, usernameId: AutofillId?, passwordId: AutofillId?) {
        if (entry == null) {
            finishCancelled()
            return
        }

        // A no-op when encryption is off. When it's on, decrypts using
        // whatever VaultKeyCache holds right now (just warmed above, if
        // this path needed to) — null means nothing usable was available,
        // so the row is refused rather than ever delivered as ciphertext.
        val decrypted = AutofillVaultCrypto.decryptOne(applicationContext, entry)
        if (decrypted == null) {
            finishCancelled()
            return
        }

        val datasetBuilder = Dataset.Builder()
        usernameId?.let { datasetBuilder.setValue(it, AutofillValue.forText(decrypted.username)) }
        passwordId?.let { datasetBuilder.setValue(it, AutofillValue.forText(decrypted.password)) }

        val resultIntent = Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, datasetBuilder.build())
        setResult(RESULT_OK, resultIntent)
        finish()
    }

    private fun finishCancelled() {
        setResult(RESULT_CANCELED)
        finish()
    }

    companion object {
        const val EXTRA_ROW_ID = "com.jeeldobariya.passcodes.autofill.EXTRA_ROW_ID"
        const val EXTRA_USERNAME_AUTOFILL_ID = "com.jeeldobariya.passcodes.autofill.EXTRA_USERNAME_AUTOFILL_ID"
        const val EXTRA_PASSWORD_AUTOFILL_ID = "com.jeeldobariya.passcodes.autofill.EXTRA_PASSWORD_AUTOFILL_ID"

        /** Marks a personal-details unlock (see [IdentityUnlockExtras] for the rest). */
        const val EXTRA_IS_IDENTITY = "com.jeeldobariya.passcodes.autofill.EXTRA_IS_IDENTITY"

        /** Marks a save-time unlock (see [AutofillSaveUnlock]) -- the value is the request id [AutofillSaveUnlock.complete] expects back. */
        const val EXTRA_SAVE_REQUEST_ID = "com.jeeldobariya.passcodes.autofill.EXTRA_SAVE_REQUEST_ID"

        /** Site or app name shown in the prompt. Display text only. */
        const val EXTRA_DESTINATION = "com.jeeldobariya.passcodes.autofill.EXTRA_DESTINATION"

        private const val NO_ROW_ID = -1L

        // DEVICE_CREDENTIAL lets a user with only a PIN/pattern/password
        // (no fingerprint/face enrolled) still pass the gate, rather
        // than being forced into biometrics specifically.
        val ALLOWED_AUTHENTICATORS = BIOMETRIC_STRONG or DEVICE_CREDENTIAL

        private fun Intent.autofillIdExtra(key: String): AutofillId? =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getParcelableExtra(key, AutofillId::class.java)
            } else {
                @Suppress("DEPRECATION")
                getParcelableExtra(key)
            }
    }
}
