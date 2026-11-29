export type CryptoErrorCode =
  /** Caller passed something unusable (empty password, wrong type, lone surrogate...). */
  | 'INVALID_INPUT'
  /** Payload is not valid base64 / too short / malformed. */
  | 'INVALID_PAYLOAD'
  /** Payload was written by a newer or unknown format version / KDF. */
  | 'UNSUPPORTED_VERSION'
  /** KDF parameters in the payload are outside the accepted range. */
  | 'UNSAFE_KDF_PARAMS'
  /** Wrong password, or the data was modified. Deliberately not distinguishable. */
  | 'DECRYPTION_FAILED'
  /** Decrypted bytes are not valid UTF-8 (use decryptToBytes). */
  | 'INVALID_UTF8'
  /** The libsodium binding or JS runtime lacks something we need. */
  | 'UNSUPPORTED_ENVIRONMENT';

export class CryptoError extends Error {
  readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.name = 'CryptoError';
    this.code = code;
    // Keeps `instanceof` working when compiled to ES5.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown when authentication fails. A wrong password and tampered data look
 * identical on purpose: telling them apart would help an attacker.
 */
export class DecryptionError extends CryptoError {
  constructor() {
    super('DECRYPTION_FAILED', 'Decryption failed: wrong password or the data was modified.');
    this.name = 'DecryptionError';
  }
}
