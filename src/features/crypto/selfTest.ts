/**
 * Quick health check you can run once on a real device (e.g. from a hidden
 * Settings button or a temporary useEffect) to answer three questions:
 *   1. Does the libsodium binding work in this build (Argon2id + XChaCha20)?
 *   2. Does it produce the SAME bytes as the reference libsodium (known answer)?
 *   3. How long does one key derivation take on this phone?
 * It never throws; read the returned object.
 */
import { decrypt, encrypt } from './password';
import { VECTOR } from './vectors';

export interface SelfTestResult {
  ok: boolean;
  /** Time for one Argon2id derivation at the default cost (ms), measured on the known-answer decrypt. */
  kdfMs?: number;
  error?: string;
}

export async function runCryptoSelfTest(): Promise<SelfTestResult> {
  try {
    const started = Date.now();
    const known = await decrypt(VECTOR.payload, VECTOR.password);
    const kdfMs = Date.now() - started;
    if (known !== VECTOR.plaintext) {
      return { ok: false, kdfMs, error: 'Known-answer vector decrypted to the wrong text.' };
    }

    const sample = 'self-test ü \u{1F510}';
    const roundTrip = await decrypt(await encrypt(sample, 'self-test-password'), 'self-test-password');
    if (roundTrip !== sample) {
      return { ok: false, kdfMs, error: 'Round trip returned different text.' };
    }
    return { ok: true, kdfMs };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
  }
}
