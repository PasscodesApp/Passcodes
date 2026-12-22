package com.jeeldobariya.passcodes.crypto

/**
 * Holds the already-unwrapped, raw 32-byte vault key in process memory
 * only -- never persisted, never written to disk. This exists because
 * the Android Keystore key VaultKeyManager wraps it with requires a
 * FRESH biometric authentication for every single use (see
 * VaultKeyManager's doc comment), but Android's Autofill FillRequest is
 * answered synchronously with no Activity context -- it cannot show a
 * BiometricPrompt. So the only way Autofill can decrypt while building a
 * fill response is to consult an already-unwrapped key sitting in
 * memory, put there by an earlier authenticated moment:
 *
 *  - the RN app, whenever the JS vault session has a live key (unlock,
 *    or right after turning encryption on);
 *  - AutofillUnlockActivity, after its own biometric-gated Keystore
 *    unwrap succeeds -- so one tap-to-unlock also warms this cache for
 *    fill requests elsewhere, not just the row being unlocked.
 *
 * Both populate it through VaultKeyManager.cacheVaultKey, not this class
 * directly -- that's what makes this one real shared cache with one
 * shared TTL (VaultKeyManager.getCacheTtlMinutes/setCacheTtlMinutes, one
 * of 2/5/10/15 minutes, default 10) instead of each side picking its own
 * timeout. A fingerprint scan for either the main app or Autofill covers
 * the other for the same window, since it's the same cache entry.
 *
 * Same process as the main app (no android:process on the Autofill
 * service), so a plain singleton is visible to both sides with no IPC.
 *
 * This is a convenience cache, not a security boundary of its own: it
 * only ever holds a key that passed a real biometric/Keystore gate
 * moments earlier, for a bounded time. It is not a substitute for that
 * gate -- it exists only because the gate itself can't run mid-fill.
 */
object VaultKeyCache {
    @Volatile
    private var entry: Entry? = null

    private data class Entry(val key: ByteArray, val expiresAtMillis: Long)

    /**
     * Stores [key] for up to [ttlMillis] from now. Prefer
     * [VaultKeyManager.cacheVaultKey] over calling this directly -- it
     * applies the one shared, user-configurable TTL automatically instead
     * of each caller deciding its own.
     */
    @Synchronized
    fun set(key: ByteArray, ttlMillis: Long) {
        entry = Entry(key.copyOf(), nowMillis() + ttlMillis.coerceAtLeast(0))
    }

    /** The cached key, or null if nothing is cached or it has expired. */
    @Synchronized
    fun get(): ByteArray? {
        val current = entry ?: return null
        if (nowMillis() >= current.expiresAtMillis) {
            entry = null
            return null
        }
        return current.key.copyOf()
    }

    @Synchronized
    fun clear() {
        entry = null
    }

    private fun nowMillis(): Long = System.currentTimeMillis()
}
