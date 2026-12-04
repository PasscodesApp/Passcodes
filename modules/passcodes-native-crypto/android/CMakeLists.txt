# Builds libpasscodes_native_crypto.so: a small JNI shim exposing exactly the
# libsodium primitives this module needs (sodium_init, crypto_pwhash, and
# crypto_aead_xchacha20poly1305_ietf_decrypt), linked against the SAME
# prebuilt libsodium.org Android release binary react-native-libsodium
# bundles, instead of vendoring a second copy. See android/README.md.
cmake_minimum_required(VERSION 3.22.1)
project(passcodes_native_crypto)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Passed in from build.gradle (-DPASSCODES_LIBSODIUM_BUILD_DIR=...), pointing
# at react-native-libsodium's extracted `libsodium/build/` tree. Same
# per-ABI subdirectory names that package uses (getify/react-native-libsodium
# android/CMakeLists.txt), so this resolves correctly for every ABI we ship
# (see eas.json / app.config.ts androidAbis).
if(NOT DEFINED PASSCODES_LIBSODIUM_BUILD_DIR)
  message(FATAL_ERROR
    "PASSCODES_LIBSODIUM_BUILD_DIR not set. This should be passed by "
    "android/build.gradle; see its resolveLibsodiumPackageDir().")
endif()

if(ANDROID_ABI STREQUAL "arm64-v8a")
  set(LIBSODIUM_ABI_DIR "libsodium-android-armv8-a+crypto")
elseif(ANDROID_ABI STREQUAL "armeabi-v7a")
  set(LIBSODIUM_ABI_DIR "libsodium-android-armv7-a")
elseif(ANDROID_ABI STREQUAL "x86")
  set(LIBSODIUM_ABI_DIR "libsodium-android-i686")
else()
  # x86_64 and anything else, matching react-native-libsodium's own fallback.
  set(LIBSODIUM_ABI_DIR "libsodium-android-westmere")
endif()

set(LIBSODIUM_DIR "${PASSCODES_LIBSODIUM_BUILD_DIR}/${LIBSODIUM_ABI_DIR}")

if(NOT EXISTS "${LIBSODIUM_DIR}/lib/libsodium.so")
  message(FATAL_ERROR
    "Could not find libsodium.so at ${LIBSODIUM_DIR}/lib/libsodium.so. "
    "Run `npm install` so react-native-libsodium's postinstall step extracts "
    "its bundled libsodium/build.tgz, or pass -PpasscodesLibsodiumDir=<path> "
    "to Gradle pointing at a manually vendored copy (android/README.md).")
endif()

add_library(sodium SHARED IMPORTED)
set_target_properties(sodium PROPERTIES
  IMPORTED_LOCATION "${LIBSODIUM_DIR}/lib/libsodium.so"
)
target_include_directories(sodium INTERFACE "${LIBSODIUM_DIR}/include")

add_library(passcodes_native_crypto SHARED
  src/main/cpp/passcodes_native_crypto.cpp
)

target_include_directories(passcodes_native_crypto PRIVATE "${LIBSODIUM_DIR}/include")

target_link_libraries(passcodes_native_crypto
  sodium
  log
)
