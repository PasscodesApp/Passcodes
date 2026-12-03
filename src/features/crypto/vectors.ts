/**
 * Known-answer test vector, generated with the reference libsodium C library
 * (crypto_pwhash ARGON2ID13 + crypto_aead_xchacha20poly1305_ietf), NOT with this
 * module. It is the contract between TypeScript and Kotlin: both platforms must
 * decrypt VECTOR.payload to VECTOR.plaintext, and, given the same salt and
 * nonce, must produce exactly VECTOR.payload. See FORMAT.md.
 */
export const VECTOR = {
  password: 'correct horse battery staple',
  plaintext: 'Passcodes: pässwörd \u{1F510} test',
  saltHex: '000102030405060708090a0b0c0d0e0f',
  nonceHex: '101112131415161718191a1b1c1d1e1f2021222324252627',
  opsLimit: 3,
  memLimitKiB: 65536,
  payload:
    'AgEAAAADAAEAAAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4fICEiIyQlJidJOKUgqCF57xjA52krpYTgxJzaTI8WtIFj+e0lrcky3s9e/EMBsjHP5flVCTCA1N4f/x1LH8jEBXw+z8+2sstZudDBZg26BlUm',
} as const;

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
