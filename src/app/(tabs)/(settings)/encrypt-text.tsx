/**
 * Lets the user encrypt or decrypt a piece of text with a password, using the
 * same Argon2id + XChaCha20-Poly1305 encryption as the app's encrypted
 * backups (`features/crypto`). Useful for protecting a note or secret the
 * user wants to store or send somewhere else, outside the password list.
 *
 * Never log the data or password fields, or anything derived from them: both
 * can hold the user's real secrets.
 */
import FormTextField from "@/components/FormTextField";
import Screen from "@/components/Screen";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { decrypt, encrypt } from "@/features/crypto";
import { CryptoError } from "@/features/crypto/errors";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Card, useTheme } from "react-native-paper";

function describeError(error: unknown): string {
  if (error instanceof CryptoError) {
    switch (error.code) {
      case "INVALID_INPUT":
        return "Enter some data and a password first.";
      case "DECRYPTION_FAILED":
        return "Wrong password, or this isn't valid encrypted text.";
      case "INVALID_PAYLOAD":
        return "That doesn't look like text encrypted here.";
      case "UNSUPPORTED_VERSION":
        return "This text was encrypted by a newer version of the app.";
      case "UNSAFE_KDF_PARAMS":
        return "This text's encryption settings aren't supported.";
      case "INVALID_UTF8":
        return "The decrypted result isn't valid text.";
      case "UNSUPPORTED_ENVIRONMENT":
        return "Encryption isn't available on this device right now.";
    }
  }

  return "Something went wrong. Please try again.";
}

export default function EncryptTextScreen() {
  const theme = useTheme();

  const [data, setData] = useState("");
  const [password, setPassword] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function runEncrypt() {
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      setResult(await encrypt(data, password));
    } catch (e: unknown) {
      setError(describeError(e));
      setResult("");
    } finally {
      setBusy(false);
    }
  }

  async function runDecrypt() {
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      setResult(await decrypt(data, password));
    } catch (e: unknown) {
      setError(describeError(e));
      setResult("");
    } finally {
      setBusy(false);
    }
  }

  async function copyResult() {
    if (!result) return;
    await Clipboard.setStringAsync(result);
  }

  function useResultAsData() {
    setData(result);
    setResult("");
    setError("");
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          Encrypt any text with a password, or decrypt text you encrypted
          here. The same password must be used for both.
        </Text>

        <Card>
          <Card.Content style={{ gap: 12 }}>
            <FormTextField
              label="Text"
              value={data}
              onChangeText={setData}
              multiline
              numberOfLines={4}
            />

            <SecureTextField
              label="Password"
              value={password}
              onChangeText={setPassword}
              screenCaptureKey="encrypt-text"
            />

            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                mode="contained"
                onPress={runEncrypt}
                loading={busy}
                disabled={busy || !data || !password}
                style={{ flex: 1 }}
              >
                Encrypt
              </Button>
              <Button
                mode="contained-tonal"
                onPress={runDecrypt}
                loading={busy}
                disabled={busy || !data || !password}
                style={{ flex: 1 }}
              >
                Decrypt
              </Button>
            </View>

            {error !== "" && (
              <Text variant="bodySmall" style={{ color: theme.colors.error }}>
                {error}
              </Text>
            )}
          </Card.Content>
        </Card>

        {result !== "" && (
          <Card>
            <Card.Content style={{ gap: 12 }}>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Result
              </Text>

              <FormTextField value={result} editable={false} multiline numberOfLines={4} />

              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  mode="outlined"
                  icon={({ size, color }) => (
                    <FontAwesome6
                      name="clone"
                      size={size}
                      color={color}
                      iconStyle="solid"
                    />
                  )}
                  onPress={copyResult}
                  style={{ flex: 1 }}
                >
                  Copy
                </Button>
                <Button mode="outlined" onPress={useResultAsData} style={{ flex: 1 }}>
                  Use as text
                </Button>
              </View>
            </Card.Content>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
