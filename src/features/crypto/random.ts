/**
 * Secure random integers, for the password generator. Not used by the
 * encrypt/decrypt API: nonces and salts there come straight from
 * `randombytes_buf` in `core.ts`. This is the other, non-secret consumer of
 * randomness in the app, kept on the same libsodium binding so the app does
 * not also need `react-native-quick-crypto`.
 *
 * libsodium loads asynchronously, but `RandomSource.randomInt()` (from
 * `@passcodes/passalgo`) is a plain synchronous call. Call `randomReady()`
 * (or the `useSecureRandomReady()` hook) first and only call `randomInt()`
 * once it has resolved.
 */
import { CryptoError } from './errors';
import { getSodium, type Sodium } from './sodium';

let loaded: Sodium | null = null;
let loadError: unknown = null;

// Starts loading as soon as this module is imported, so it is usually ready
// well before the first keypress reaches the generator screen. This promise
// never rejects: a failure is recorded in `loadError` instead, so importing
// this module can never produce an unhandled rejection before anything has
// called `randomReady()`.
const warmup: Promise<void> = getSodium()
  .then((sodium) => {
    if (typeof sodium.randombytes_uniform !== 'function') {
      throw new CryptoError(
        'UNSUPPORTED_ENVIRONMENT',
        'libsodium binding is missing: randombytes_uniform',
      );
    }
    loaded = sodium;
  })
  .catch((error: unknown) => {
    loaded = null;
    loadError = error;
  });

/** Resolves once `randomInt()` can be called. Rejects if libsodium failed to load. */
export async function randomReady(): Promise<void> {
  await warmup;
  if (!loaded) {
    throw loadError instanceof Error
      ? loadError
      : new CryptoError('UNSUPPORTED_ENVIRONMENT', 'Secure randomness failed to load.');
  }
}

/**
 * Unbiased integer in `[0, max)`. Throws if `randomReady()` has not resolved
 * yet; it never falls back to a weaker source of randomness.
 */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0) {
    throw new CryptoError('INVALID_INPUT', 'max must be a positive integer.');
  }
  if (!loaded) {
    throw new CryptoError(
      'UNSUPPORTED_ENVIRONMENT',
      'Secure randomness is not ready yet; await randomReady() first.',
    );
  }
  return loaded.randombytes_uniform(max);
}
