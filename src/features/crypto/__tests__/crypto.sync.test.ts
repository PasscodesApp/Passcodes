/**
 * The two cross-platform "sync" tests (TypeScript <-> Kotlin contract).
 * The Kotlin module must pass the same two checks with the same VECTOR.
 *
 * Needs, in Jest only:  npm i -D libsodium-wrappers-sumo
 * (the reference JS build of libsodium; the app itself uses react-native-libsodium)
 */
import { decrypt } from '../password';
import { encryptWithFixedSaltAndNonce } from '../testing';
import { hexToBytes, VECTOR } from '../vectors';

jest.mock('react-native-libsodium', () => require('libsodium-wrappers-sumo'));

describe('TypeScript <-> Kotlin sync', () => {
  it('decrypts the reference payload to the same text', async () => {
    expect(await decrypt(VECTOR.payload, VECTOR.password)).toBe(VECTOR.plaintext);
  });

  it('given the same salt and nonce, produces the identical payload', async () => {
    const payload = await encryptWithFixedSaltAndNonce(
      VECTOR.plaintext,
      VECTOR.password,
      hexToBytes(VECTOR.saltHex),
      hexToBytes(VECTOR.nonceHex),
    );
    expect(payload).toBe(VECTOR.payload);
  });
});
