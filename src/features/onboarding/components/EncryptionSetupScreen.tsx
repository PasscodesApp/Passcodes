/**
 * Mandatory onboarding step: every install (new or just-updated) must set a
 * master password and turn field-level encryption on before it can be used.
 * There's no "skip" and no toggle here -- unlike the Settings screen this
 * reuses `applyEncryptionSettings` from, this step can only ever turn
 * encryption *on*.
 *
 * Never log the master password, or anything it decrypts.
 */
import Screen from "@/components/Screen";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { usePasswordRepository } from "@/contexts/RepositoryContext";
import { CryptoError } from "@/features/crypto";
import { isEncryptionEnabled } from "@/features/settings-store";
import {
  applyEncryptionSettings,
  MIN_MASTER_PASSWORD_LENGTH,
} from "@/features/vault";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Checkbox, useTheme } from "react-native-paper";

function describeApplyError(error: unknown): string {
  if (error instanceof CryptoError && error.code === "DECRYPTION_FAILED") {
    return "Wrong master password.";
  }

  return "Something went wrong. Your data wasn't changed.";
}

export default function EncryptionSetupScreen({
  onComplete,
}: {
  onComplete: () => void;
}) {
  const theme = useTheme();
  const passwordRepository = usePasswordRepository();

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);

  const canSubmit = password.length > 0 && confirmation.length > 0 && acknowledged;

  async function handleContinue() {
    if (applying || !canSubmit) return;

    if (password.length < MIN_MASTER_PASSWORD_LENGTH) {
      setError(
        `Use at least ${MIN_MASTER_PASSWORD_LENGTH} characters -- this protects your whole password list.`,
      );
      return;
    }
    if (password !== confirmation) {
      setError("The two passwords don't match.");
      return;
    }

    setApplying(true);
    setError("");

    try {
      // isEncryptionEnabled() is re-read here rather than assumed, in case
      // something unusual already turned it on before this step ran (see
      // the onboarding plan's "detect real state" design) -- in the normal
      // case this is always false here.
      await applyEncryptionSettings(
        { enable: true, password },
        passwordRepository,
        isEncryptionEnabled(),
      );

      setPassword("");
      setConfirmation("");
      onComplete();
    } catch (e: unknown) {
      setError(describeApplyError(e));
    } finally {
      setApplying(false);
    }
  }

  return (
    <Screen headerless>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}>
        <View style={{ gap: 4 }}>
          <Text variant="headlineSmall">Protect your passwords</Text>
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            Choose a master password. It encrypts every username, password
            and note before they're stored -- domain, URL, app IDs and
            folders stay as they are, so search and Autofill keep working.
          </Text>
        </View>

        <View style={{ gap: 12 }}>
          <SecureTextField
            label="Master password"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              setError("");
            }}
            autoFocus
            screenCaptureKey="onboarding-encryption-password"
          />

          <SecureTextField
            label="Confirm master password"
            value={confirmation}
            onChangeText={(text) => {
              setConfirmation(text);
              setError("");
            }}
            error={!!error}
            {...(error ? { supportingText: error } : {})}
            onSubmitEditing={handleContinue}
            screenCaptureKey="onboarding-encryption-confirm"
          />
        </View>

        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.error,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <Checkbox.Item
            label="There's no password recovery. If I forget this password, my data can't be decrypted -- ever."
            labelStyle={{ color: theme.colors.error, fontWeight: "600" }}
            status={acknowledged ? "checked" : "unchecked"}
            onPress={() => setAcknowledged((prev) => !prev)}
            color={theme.colors.error}
            position="leading"
            multiline
          />
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <FontAwesome6
            name="triangle-exclamation"
            iconStyle="solid"
            size={16}
            color={theme.colors.onSurfaceVariant}
            style={{ marginTop: 2 }}
          />
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, flex: 1 }}
          >
            You'll need to re-enter this master password every time you open
            the app (or after it's been locked for a while).
          </Text>
        </View>

        <View style={{ flex: 1 }} />

        <Button
          mode="contained"
          onPress={handleContinue}
          loading={applying}
          disabled={applying || !canSubmit}
        >
          Continue
        </Button>
      </ScrollView>
    </Screen>
  );
}
