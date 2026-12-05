# Passcodes native modules

Three sibling Expo modules. Put all folders side by side wherever your
other local Expo modules live (e.g. `modules/`).

```
passcodes-native-database-service/   all SQLite access (shared core)
  database/
    PasscodesDatabase.kt             public facade — the only class other modules use
    PasscodesNativeDatabaseModule.kt JS bridge (getPasswordCount)
    model/       PasswordEntry
    schema/      PasswordsSchema     table/column names, source + note markers
    storage/     DatabaseConnection  DB file location, open read/write
    repository/  PasswordReader, PasswordWriter
    util/        DomainHelper, AppIdentifierHelper

passcodes-autofill-service/          Android Autofill; depends on the database module
  PasscodesAutofillServiceModule.kt  JS bridge (settings)
  service/       PasscodesAutofillService
  parser/        AutofillRequestParser, AutofillValues
  presentation/  AutofillPresentationFactory (dropdown + inline), AutofillSaveUiFactory ("Save password?" card)
  settings/      AutofillPreferences, FillMode, AutofillSettingsActivity
  unlock/        AutofillUnlockActivity

passcodes-native-crypto/             Kotlin/JNI twin of src/features/crypto
  android/
    src/main/cpp/                    JNI shim linked against libsodium (see its own README.md)
    src/main/java/.../crypto/        NativeSodium, PayloadFormat, VaultCipher, VaultKeyManager, CryptoError, PasscodesNativeCryptoModule (JS bridge)
  src/                               requireNativeModule() wrapper + types, used from RN
```

Autofill, importer/exporter, and (eventually) the database migration all
depend on the database module and call `PasscodesDatabase` — nothing else
needs to know about SQLite. `passcodes-native-crypto` has no dependency on
the database module (yet); it is a standalone decrypt + Keystore-wrapping
module that the Autofill unlock path will call directly from Kotlin once
that wiring happens (its current JS bridge is for RN-side setup/testing
only — see BR-ENC-05). See its own `README.md` for the libsodium-reuse
decision and what is still unverified without a real Android build/device.

## Autofill personal details

`passcodes-autofill-service` can also fill phone number(s), email(s), names, birth date and address on non-login forms. The details are kept in a native DataStore (not the Drizzle database), only filled when the device has a screen lock, and are local-only: not backed up, imported or exported. See that module's README.
