/**
 * Developer-only diagnostic screen for modules/passcodes-native-crypto
 * (Android's Kotlin/JNI twin of features/crypto). Not a user-facing
 * feature — only reachable from Settings when __DEV__ is true (see
 * settings.tsx). Three independent checks:
 *
 *  1. Cross-platform known-answer vector: re-derives features/crypto's own
 *     fixed test vector's key (features/crypto/vectors.ts's VECTOR) with
 *     the PUBLIC deriveKey()/readDescriptor() API, exports the raw key
 *     bytes, and asks the native module to decrypt the vector's payload
 *     with them — proving Kotlin decrypts exactly what the TypeScript
 *     reference (and the vector's original libsodium C reference) does.
 *  2. End to end: encrypts a note with a password here (TypeScript side),
 *     stores the derived key + descriptor via the native module's
 *     Android-Keystore + biometric wrapping (storeVaultKey), then unwraps
 *     it and decrypts the note again through the SAME native path
 *     Autofill will use (decryptWithStoredKey) — without the raw key ever
 *     being read back into JS in that second step.
 *  3. Autosave round trip: encrypts a NEW note entirely natively
 *     (encryptWithStoredKey — biometric unwrap of the same stored key +
 *     descriptor from check 2), then decrypts that output the same way,
 *     proving the native encrypt path Autosave will use is self-
 *     consistent end to end.
 *
 * Never logs the password, note text, or any key bytes.
 */
import FormTextField from "@/components/FormTextField";
import Screen from "@/components/Screen";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { deriveKey, readDescriptor } from "@/features/crypto";
import { VECTOR } from "@/features/crypto/vectors";
import { useEffect, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Button, Card, useTheme } from "react-native-paper";

import PasscodesNativeCryptoModule from "../../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";

type CheckStatus = "idle" | "running" | "pass" | "fail";

function describeNativeError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case "ERR_INVALID_INPUT":
    case "ERR_INVALID_PAYLOAD":
    case "ERR_UNSUPPORTED_VERSION":
    case "ERR_UNSAFE_KDF_PARAMS":
      return "Malformed input or payload.";
    case "ERR_DECRYPTION_FAILED":
      return "Decryption failed: wrong key, or the data was modified.";
    case "ERR_NO_ACTIVITY":
      return "No foreground screen to show the biometric prompt from.";
    case "ERR_BIOMETRIC_UNAVAILABLE":
      return "No biometric is enrolled on this device.";
    case "ERR_BIOMETRIC_FAILED":
      return "Biometric authentication was cancelled or failed.";
    case "ERR_KEY_INVALIDATED":
      return "The stored key was invalidated (new biometric enrolled, or screen lock removed) and has been cleared. Store it again.";
    case "ERR_NO_VAULT_KEY_STORED":
      return 'No key is stored yet — use "Encrypt & store key" first.';
    default:
      return error instanceof Error ? error.message : "Something went wrong.";
  }
}

function StatusLine({ status, label }: { status: CheckStatus; label: string }) {
  const theme = useTheme();
  const color =
    status === "pass"
      ? theme.colors.primary
      : status === "fail"
        ? theme.colors.error
        : theme.colors.onSurfaceVariant;
  const prefix =
    status === "idle"
      ? "—"
      : status === "running"
        ? "…"
        : status === "pass"
          ? "✓"
          : "✗";
  return (
    <Text variant="bodySmall" style={{ color }}>
      {prefix} {label}
    </Text>
  );
}

export default function NativeCryptoTestScreen() {
  const theme = useTheme();

  const [available, setAvailable] = useState<boolean | null>(null);
  const [keyStored, setKeyStored] = useState<boolean | null>(null);

  const [vectorStatus, setVectorStatus] = useState<CheckStatus>("idle");
  const [vectorMessage, setVectorMessage] = useState("");

  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [storedCiphertext, setStoredCiphertext] = useState("");
  const [storeStatus, setStoreStatus] = useState<CheckStatus>("idle");
  const [storeMessage, setStoreMessage] = useState("");
  const [unlockStatus, setUnlockStatus] = useState<CheckStatus>("idle");
  const [unlockMessage, setUnlockMessage] = useState("");
  const [decryptedNote, setDecryptedNote] = useState("");
  const [busy, setBusy] = useState(false);

  const [autosaveNote, setAutosaveNote] = useState("");
  const [autosaveStatus, setAutosaveStatus] = useState<CheckStatus>("idle");
  const [autosaveMessage, setAutosaveMessage] = useState("");
  const [autosaveRoundTrippedNote, setAutosaveRoundTrippedNote] = useState("");

  function refreshStatus() {
    setAvailable(PasscodesNativeCryptoModule.isAvailable());
    setKeyStored(PasscodesNativeCryptoModule.isVaultKeyStored());
  }

  async function runVectorTest() {
    setVectorStatus("running");
    setVectorMessage("");
    try {
      const descriptor = readDescriptor(VECTOR.payload);
      const derived = await deriveKey(VECTOR.password, { descriptor });
      try {
        const keyBase64 = derived.exportKeyBase64();
        const plaintext = await PasscodesNativeCryptoModule.decrypt(
          VECTOR.payload,
          keyBase64,
        );
        if (plaintext === VECTOR.plaintext) {
          setVectorStatus("pass");
          setVectorMessage(
            "Kotlin decrypted the known-answer vector correctly.",
          );
        } else {
          setVectorStatus("fail");
          setVectorMessage("Decrypted, but the text didn't match the vector.");
        }
      } finally {
        derived.destroy();
      }
    } catch (e: unknown) {
      setVectorStatus("fail");
      setVectorMessage(describeNativeError(e));
    }
  }

  async function runStoreKey() {
    if (busy || !password || !note) return;
    setBusy(true);
    setStoreStatus("running");
    setStoreMessage("");
    setUnlockStatus("idle");
    setDecryptedNote("");

    const derived = await deriveKey(password);
    try {
      const ciphertext = derived.encrypt(note);
      const keyBase64 = derived.exportKeyBase64();
      await PasscodesNativeCryptoModule.storeVaultKey(keyBase64, derived.descriptor);
      setStoredCiphertext(ciphertext);
      setStoreStatus("pass");
      setStoreMessage("Key + descriptor wrapped and stored via Android Keystore.");
      refreshStatus();
    } catch (e: unknown) {
      setStoreStatus("fail");
      setStoreMessage(describeNativeError(e));
    } finally {
      derived.destroy();
      setBusy(false);
    }
  }

  async function runUnlockAndDecrypt() {
    if (busy || !storedCiphertext) return;
    setBusy(true);
    setUnlockStatus("running");
    setUnlockMessage("");
    setDecryptedNote("");

    try {
      const plaintext =
        await PasscodesNativeCryptoModule.decryptWithStoredKey(
          storedCiphertext,
        );
      setUnlockStatus("pass");
      setUnlockMessage("Biometric unwrap + native decrypt succeeded.");
      setDecryptedNote(plaintext);
    } catch (e: unknown) {
      setUnlockStatus("fail");
      setUnlockMessage(describeNativeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function runAutosaveRoundTrip() {
    if (busy || !autosaveNote) return;
    setBusy(true);
    setAutosaveStatus("running");
    setAutosaveMessage("");
    setAutosaveRoundTrippedNote("");

    try {
      const payload = await PasscodesNativeCryptoModule.encryptWithStoredKey(autosaveNote);
      const plaintext = await PasscodesNativeCryptoModule.decryptWithStoredKey(payload);
      if (plaintext === autosaveNote) {
        setAutosaveStatus("pass");
        setAutosaveMessage("Native encrypt + native decrypt round-tripped correctly.");
        setAutosaveRoundTrippedNote(plaintext);
      } else {
        setAutosaveStatus("fail");
        setAutosaveMessage("Round-tripped, but the text didn't match.");
      }
    } catch (e: unknown) {
      setAutosaveStatus("fail");
      setAutosaveMessage(describeNativeError(e));
    } finally {
      setBusy(false);
    }
  }

  function runRevoke() {
    PasscodesNativeCryptoModule.revokeVaultKey();
    setStoredCiphertext("");
    setStoreStatus("idle");
    setStoreMessage("");
    setUnlockStatus("idle");
    setUnlockMessage("");
    setDecryptedNote("");
    setAutosaveStatus("idle");
    setAutosaveMessage("");
    setAutosaveRoundTrippedNote("");
    refreshStatus();
  }

  useEffect(() => {
    refreshStatus();
  }, []);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        {Platform.OS !== "android" ? (
          <Text variant="bodyMedium" style={{ color: theme.colors.error }}>
            passcodes-native-crypto is Android only — nothing here will work on
            this platform.
          </Text>
        ) : null}

        <Card>
          <Card.Content style={{ gap: 8 }}>
            <Text variant="titleMedium">Status</Text>
            <StatusLine
              status={available ? "pass" : "fail"}
              label={`Native library available: ${available ? "yes" : "no"}`}
            />
            <StatusLine
              status={keyStored ? "pass" : "idle"}
              label={`Vault key stored: ${keyStored ? "yes" : "no"}`}
            />
            <Button onPress={refreshStatus}>Refresh</Button>
          </Card.Content>
        </Card>

        <Card>
          <Card.Content style={{ gap: 8 }}>
            <Text variant="titleMedium">1. Cross-platform vector test</Text>
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              Re-derives features/crypto/vectors.ts's fixed key and asks the
              native module to decrypt its payload. No biometrics involved.
            </Text>
            <Button
              mode="outlined"
              onPress={runVectorTest}
              loading={vectorStatus === "running"}
            >
              Run vector test
            </Button>
            {vectorMessage !== "" && (
              <StatusLine status={vectorStatus} label={vectorMessage} />
            )}
          </Card.Content>
        </Card>

        <Card>
          <Card.Content style={{ gap: 12 }}>
            <Text variant="titleMedium">
              2. Keystore + biometric round trip
            </Text>
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              Encrypts the note below with the password (TypeScript side),
              stores the derived key with storeVaultKey() (shows a biometric
              prompt), then unwraps it and decrypts the note again through the
              native module (another biometric prompt).
            </Text>

            <FormTextField
              label="Note to encrypt"
              value={note}
              onChangeText={setNote}
            />
            <SecureTextField
              label="Password"
              value={password}
              onChangeText={setPassword}
              screenCaptureKey="native-crypto-test"
            />

            <Button
              mode="outlined"
              onPress={runStoreKey}
              loading={busy && storeStatus === "running"}
              disabled={busy || !password || !note}
            >
              Encrypt &amp; store key
            </Button>
            {storeMessage !== "" && (
              <StatusLine status={storeStatus} label={storeMessage} />
            )}

            <Button
              mode="tonal"
              onPress={runUnlockAndDecrypt}
              loading={busy && unlockStatus === "running"}
              disabled={busy || !storedCiphertext}
            >
              Unlock &amp; decrypt (biometric)
            </Button>
            {unlockMessage !== "" && (
              <StatusLine status={unlockStatus} label={unlockMessage} />
            )}
            {decryptedNote !== "" && (
              <Text variant="bodyMedium">Decrypted: {decryptedNote}</Text>
            )}

            <Button mode="outlined" onPress={runRevoke}>
              Revoke stored key
            </Button>
          </Card.Content>
        </Card>

        <Card>
          <Card.Content style={{ gap: 12 }}>
            <Text variant="titleMedium">3. Autosave round trip (native encrypt)</Text>
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              Uses the key stored in check 2 above: encrypts a new note
              entirely natively (encryptWithStoredKey), then decrypts that
              output the same way — two biometric prompts, no raw key ever
              reaching JS.
            </Text>

            <FormTextField
              label="Note to encrypt natively"
              value={autosaveNote}
              onChangeText={setAutosaveNote}
            />

            <Button
              mode="contained"
              onPress={runAutosaveRoundTrip}
              loading={busy && autosaveStatus === "running"}
              disabled={busy || !autosaveNote || !keyStored}
            >
              Encrypt &amp; decrypt (biometric x2)
            </Button>
            {autosaveMessage !== "" && (
              <StatusLine status={autosaveStatus} label={autosaveMessage} />
            )}
            {autosaveRoundTrippedNote !== "" && (
              <Text variant="bodyMedium">Round-tripped: {autosaveRoundTrippedNote}</Text>
            )}
          </Card.Content>
        </Card>

        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}
