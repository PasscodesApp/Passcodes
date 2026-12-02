/**
 * SCAFFOLDING / DEBUG SCREEN — not a real feature, delete before merging to
 * `feat/crypto`. Exercises `features/crypto`'s `encrypt`/`decrypt` directly,
 * with nothing else involved (no import/export, no cipher.ts, no
 * DerivedKey) so a crash can be pinned on the crypto module itself.
 *
 * Every action is also `console.log`/`console.error`'d, so `npx expo start`'s
 * terminal (or `adb logcat`) shows the same thing as the on-screen log.
 * Never type a real password or real secret data in here.
 */
import FormTextField from "@/components/FormTextField";
import Text from "@/components/Text";
import { decrypt, encrypt } from "@/features/crypto";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Card, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

interface LogLine {
  id: number;
  text: string;
  isError: boolean;
}

let nextLogId = 1;

export default function EncryptionTestScreen() {
  const theme = useTheme();

  const [data, setData] = useState("");
  const [password, setPassword] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);

  function addLog(text: string, isError = false) {
    const line = { id: nextLogId++, text: `${new Date().toLocaleTimeString()}  ${text}`, isError };
    // eslint-disable-next-line no-console -- scaffolding: this is the point of the screen
    (isError ? console.error : console.log)(`[encryption-test] ${text}`);
    setLog((previous) => [line, ...previous].slice(0, 50));
  }

  function describeError(error: unknown): string {
    if (error instanceof Error) {
      // CryptoError/DecryptionError carry a `code`; include it when present.
      const code = (error as { code?: unknown }).code;
      return `${error.name}${code ? ` (${String(code)})` : ""}: ${error.message}`;
    }
    return String(error);
  }

  async function runEncrypt() {
    if (busy) return;
    setBusy(true);
    addLog(`encrypt(): data=${data.length} chars, password=${password.length} chars`);
    try {
      const started = Date.now();
      const payload = await encrypt(data, password);
      addLog(`encrypt() ok in ${Date.now() - started}ms, payload=${payload.length} chars`);
      setResult(payload);
    } catch (error) {
      addLog(`encrypt() FAILED: ${describeError(error)}`, true);
      setResult("");
    } finally {
      setBusy(false);
    }
  }

  async function runDecrypt() {
    if (busy) return;
    setBusy(true);
    addLog(`decrypt(): data=${data.length} chars, password=${password.length} chars`);
    try {
      const started = Date.now();
      const plaintext = await decrypt(data, password);
      addLog(`decrypt() ok in ${Date.now() - started}ms, plaintext=${plaintext.length} chars`);
      setResult(plaintext);
    } catch (error) {
      addLog(`decrypt() FAILED: ${describeError(error)}`, true);
      setResult("");
    } finally {
      setBusy(false);
    }
  }

  function useResultAsData() {
    setData(result);
    addLog("copied result into the data field");
  }

  return (
    <SafeAreaView style={{ flex: 1, paddingVertical: 12 }} edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          Debug screen. Encrypt reads "Data" as plaintext and writes ciphertext to
          "Result". Decrypt reads "Data" as a ciphertext payload and writes
          plaintext to "Result". Same password must be used for both.
        </Text>

        <Card>
          <Card.Content style={{ gap: 12 }}>
            <FormTextField
              label="Data (plaintext to encrypt, or ciphertext to decrypt)"
              value={data}
              onChangeText={setData}
              multiline
              numberOfLines={4}
            />

            <FormTextField
              label="Password"
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button mode="contained" onPress={runEncrypt} loading={busy} disabled={busy} style={{ flex: 1 }}>
                Encrypt
              </Button>
              <Button mode="contained-tonal" onPress={runDecrypt} loading={busy} disabled={busy} style={{ flex: 1 }}>
                Decrypt
              </Button>
            </View>
          </Card.Content>
        </Card>

        <Card>
          <Card.Content style={{ gap: 12 }}>
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              Result
            </Text>

            <FormTextField value={result} editable={false} multiline numberOfLines={4} />

            <Button mode="outlined" onPress={useResultAsData} disabled={!result}>
              Use result as Data (round-trip test)
            </Button>
          </Card.Content>
        </Card>

        <Card>
          <Card.Content style={{ gap: 6 }}>
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              Log (newest first; also printed to the Metro / adb log)
            </Text>

            {log.length === 0 ? (
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Nothing yet.
              </Text>
            ) : (
              log.map((line) => (
                <Text
                  key={line.id}
                  variant="bodySmall"
                  style={{
                    color: line.isError ? theme.colors.error : theme.colors.onSurfaceVariant,
                    fontFamily: "monospace",
                  }}
                >
                  {line.text}
                </Text>
              ))
            )}
          </Card.Content>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
