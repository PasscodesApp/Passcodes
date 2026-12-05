// JNI shim exposing exactly the libsodium primitives this module needs.
//
// NEVER log any buffer passed in or out of these functions (password, salt,
// derived key, nonce, ciphertext or plaintext) -- not even on error paths.
// Only fixed, non-sensitive strings and return codes may go to __android_log.
//
// Mirrors (byte for byte, call for call) src/features/crypto/core.ts's
// `open()` / `deriveKeyBytes()` on the TypeScript side. Associated data is
// always the empty string, matching core.ts's literal "" (not raw bytes:
// at least one libsodium JS binding this app runs on only accepts a string
// there -- see core.ts's own comment -- so the header is instead bound by
// being re-encrypted as a plaintext prefix and checked back on decrypt, all
// in Kotlin in VaultCipher.kt, not here).
#include <jni.h>
#include <sodium.h>
#include <cstring>

extern "C" {

JNIEXPORT jint JNICALL
Java_com_jeeldobariya_passcodes_crypto_NativeSodium_sodiumInit(
    JNIEnv *env, jobject /* this */) {
  // sodium_init() is idempotent and thread-safe; <0 means the library
  // failed to initialise (should not happen on a supported ABI).
  return static_cast<jint>(sodium_init());
}

// Derives a KEY_BYTES (32) Argon2id key. Returns null on failure (e.g. the
// host ran out of memory for the requested memLimit). Used only by this
// module's own instrumented cross-platform vector test for now -- product
// code does not yet call this from Kotlin (see android/README.md: Argon2id
// in Kotlin is deferred).
JNIEXPORT jbyteArray JNICALL
Java_com_jeeldobariya_passcodes_crypto_NativeSodium_cryptoPwhash(
    JNIEnv *env, jobject /* this */, jbyteArray passwordBytes,
    jbyteArray saltBytes, jint opsLimit, jlong memLimitBytes) {
  jsize saltLen = env->GetArrayLength(saltBytes);
  if (saltLen != crypto_pwhash_SALTBYTES) {
    return nullptr;
  }

  jbyte *password = env->GetByteArrayElements(passwordBytes, nullptr);
  jsize passwordLen = env->GetArrayLength(passwordBytes);
  jbyte *salt = env->GetByteArrayElements(saltBytes, nullptr);

  unsigned char key[32]; // KEY_BYTES = 32, matches constants.ts
  int result = crypto_pwhash(
      key, sizeof(key), reinterpret_cast<const char *>(password),
      static_cast<unsigned long long>(passwordLen),
      reinterpret_cast<const unsigned char *>(salt),
      static_cast<unsigned long long>(opsLimit),
      static_cast<size_t>(memLimitBytes), crypto_pwhash_ALG_ARGON2ID13);

  env->ReleaseByteArrayElements(passwordBytes, password, JNI_ABORT);
  env->ReleaseByteArrayElements(saltBytes, salt, JNI_ABORT);

  if (result != 0) {
    sodium_memzero(key, sizeof(key));
    return nullptr;
  }

  jbyteArray out = env->NewByteArray(sizeof(key));
  if (out != nullptr) {
    env->SetByteArrayRegion(out, 0, sizeof(key),
                             reinterpret_cast<jbyte *>(key));
  }
  sodium_memzero(key, sizeof(key));
  return out;
}

// Decrypts one XChaCha20-Poly1305 IETF payload. `ciphertext` is the
// ciphertext with the 16-byte Poly1305 tag appended (as stored in the
// Passcodes V2 payload). Associated data is always empty. Returns null on
// any authentication failure or bad input length -- callers must treat
// null exactly like a wrong password / tampered data (see VaultCipher.kt).
JNIEXPORT jbyteArray JNICALL
Java_com_jeeldobariya_passcodes_crypto_NativeSodium_cryptoAeadXChaCha20Poly1305IetfDecrypt(
    JNIEnv *env, jobject /* this */, jbyteArray ciphertextBytes,
    jbyteArray nonceBytes, jbyteArray keyBytes) {
  jsize nonceLen = env->GetArrayLength(nonceBytes);
  jsize keyLen = env->GetArrayLength(keyBytes);
  jsize ciphertextLen = env->GetArrayLength(ciphertextBytes);

  if (nonceLen != crypto_aead_xchacha20poly1305_ietf_NPUBBYTES ||
      keyLen != crypto_aead_xchacha20poly1305_ietf_KEYBYTES ||
      ciphertextLen < static_cast<jsize>(crypto_aead_xchacha20poly1305_ietf_ABYTES)) {
    return nullptr;
  }

  jbyte *ciphertext = env->GetByteArrayElements(ciphertextBytes, nullptr);
  jbyte *nonce = env->GetByteArrayElements(nonceBytes, nullptr);
  jbyte *key = env->GetByteArrayElements(keyBytes, nullptr);

  auto plaintextLen =
      static_cast<unsigned long long>(ciphertextLen) -
      crypto_aead_xchacha20poly1305_ietf_ABYTES;
  // libsodium requires a non-null output buffer even when plaintextLen is 0.
  unsigned char *plaintext =
      static_cast<unsigned char *>(sodium_malloc(plaintextLen > 0 ? plaintextLen : 1));

  unsigned long long actualLen = 0;
  int result = -1;
  if (plaintext != nullptr) {
    result = crypto_aead_xchacha20poly1305_ietf_decrypt(
        plaintext, &actualLen, nullptr /* nsec */,
        reinterpret_cast<const unsigned char *>(ciphertext),
        static_cast<unsigned long long>(ciphertextLen),
        reinterpret_cast<const unsigned char *>(""), 0 /* empty AD */,
        reinterpret_cast<const unsigned char *>(nonce),
        reinterpret_cast<const unsigned char *>(key));
  }

  env->ReleaseByteArrayElements(ciphertextBytes, ciphertext, JNI_ABORT);
  env->ReleaseByteArrayElements(nonceBytes, nonce, JNI_ABORT);
  env->ReleaseByteArrayElements(keyBytes, key, JNI_ABORT);

  jbyteArray out = nullptr;
  if (result == 0 && plaintext != nullptr) {
    out = env->NewByteArray(static_cast<jsize>(actualLen));
    if (out != nullptr) {
      env->SetByteArrayRegion(out, 0, static_cast<jsize>(actualLen),
                               reinterpret_cast<jbyte *>(plaintext));
    }
  }

  if (plaintext != nullptr) {
    sodium_free(plaintext); // sodium_malloc'd memory is zeroed on free
  }

  return out;
}

// Encrypts one XChaCha20-Poly1305 IETF payload (ciphertext with the 16-byte
// Poly1305 tag appended). Associated data is always empty, for the same
// reason as the decrypt side above. `nonce` must be fresh and random for
// every call -- generated in Kotlin (VaultCipher.encrypt), not here.
JNIEXPORT jbyteArray JNICALL
Java_com_jeeldobariya_passcodes_crypto_NativeSodium_cryptoAeadXChaCha20Poly1305IetfEncrypt(
    JNIEnv *env, jobject /* this */, jbyteArray plaintextBytes,
    jbyteArray nonceBytes, jbyteArray keyBytes) {
  jsize nonceLen = env->GetArrayLength(nonceBytes);
  jsize keyLen = env->GetArrayLength(keyBytes);
  jsize plaintextLen = env->GetArrayLength(plaintextBytes);

  if (nonceLen != crypto_aead_xchacha20poly1305_ietf_NPUBBYTES ||
      keyLen != crypto_aead_xchacha20poly1305_ietf_KEYBYTES) {
    return nullptr;
  }

  jbyte *plaintext = env->GetByteArrayElements(plaintextBytes, nullptr);
  jbyte *nonce = env->GetByteArrayElements(nonceBytes, nullptr);
  jbyte *key = env->GetByteArrayElements(keyBytes, nullptr);

  auto ciphertextLen = static_cast<unsigned long long>(plaintextLen) +
                        crypto_aead_xchacha20poly1305_ietf_ABYTES;
  unsigned char *ciphertext =
      static_cast<unsigned char *>(sodium_malloc(ciphertextLen));

  unsigned long long actualLen = 0;
  int result = -1;
  if (ciphertext != nullptr) {
    result = crypto_aead_xchacha20poly1305_ietf_encrypt(
        ciphertext, &actualLen,
        reinterpret_cast<const unsigned char *>(plaintext),
        static_cast<unsigned long long>(plaintextLen),
        reinterpret_cast<const unsigned char *>(""), 0 /* empty AD */,
        nullptr /* nsec */, reinterpret_cast<const unsigned char *>(nonce),
        reinterpret_cast<const unsigned char *>(key));
  }

  env->ReleaseByteArrayElements(plaintextBytes, plaintext, JNI_ABORT);
  env->ReleaseByteArrayElements(nonceBytes, nonce, JNI_ABORT);
  env->ReleaseByteArrayElements(keyBytes, key, JNI_ABORT);

  jbyteArray out = nullptr;
  if (result == 0 && ciphertext != nullptr) {
    out = env->NewByteArray(static_cast<jsize>(actualLen));
    if (out != nullptr) {
      env->SetByteArrayRegion(out, 0, static_cast<jsize>(actualLen),
                               reinterpret_cast<jbyte *>(ciphertext));
    }
  }

  if (ciphertext != nullptr) {
    sodium_free(ciphertext);
  }

  return out;
}

} // extern "C"
