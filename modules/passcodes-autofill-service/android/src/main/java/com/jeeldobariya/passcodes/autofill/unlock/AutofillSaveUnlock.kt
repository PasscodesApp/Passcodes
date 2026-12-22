package com.jeeldobariya.passcodes.autofill.unlock

import android.content.Context
import android.content.Intent
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred

/**
 * Bridges [android.service.autofill.AutofillService.onSaveRequest] -- which
 * runs with no Activity context at all, same constraint as a fill request --
 * to a real biometric prompt, for the one case that actually needs one: the
 * vault's shared key cache has gone cold (e.g. a brand-new signup form,
 * filled without the main app ever being opened in this session) but a
 * Keystore-wrapped key *is* stored, so there's something a prompt can
 * actually unwrap.
 *
 * [PasscodesAutofillService] starts [AutofillUnlockActivity] directly (not
 * via the `setAuthentication`/IntentSender dance a Dataset tap uses -- that
 * machinery exists for the system's own "tap to unlock" chrome, which has
 * no equivalent for a save) and then suspends on the [Deferred] this
 * returns. The activity does only the biometric unlock + cache warm (the
 * exact same path [AutofillUnlockActivity] already uses for fills) and
 * reports back through [complete] -- the actual save (resolving which row
 * to update, encrypting, writing) stays in [PasscodesAutofillService],
 * never duplicated here.
 */
internal object AutofillSaveUnlock {
    private val pending = ConcurrentHashMap<String, CompletableDeferred<Boolean>>()

    /** Starts the unlock Activity and returns a [Deferred] that resolves once it finishes, one way or the other. */
    fun requestUnlock(context: Context, destination: String): Deferred<Boolean> {
        val requestId = UUID.randomUUID().toString()
        val deferred = CompletableDeferred<Boolean>()
        pending[requestId] = deferred

        val intent = Intent(context, AutofillUnlockActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            putExtra(AutofillUnlockActivity.EXTRA_SAVE_REQUEST_ID, requestId)
            putExtra(AutofillUnlockActivity.EXTRA_DESTINATION, destination)
        }
        context.startActivity(intent)

        return deferred
    }

    /**
     * Resolves the matching [requestUnlock] call, if it's still pending.
     * A no-op if [requestId] isn't pending (already completed, or unknown)
     * -- in particular this makes a defensive "finished without an explicit
     * outcome" call from the activity's `onDestroy` safe to always make.
     */
    fun complete(requestId: String, success: Boolean) {
        pending.remove(requestId)?.complete(success)
    }
}
