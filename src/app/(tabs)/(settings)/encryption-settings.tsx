/**
 * Turns field-level encryption (username, password, notes) on or off for
 * every password in the database. Domain, URL, application IDs and
 * categories are never encrypted (search and Autofill keep matching on
 * them).
 *
 * Flipping the switch doesn't change anything by itself: it only reveals
 * the master-password form for the state being switched to. Nothing is
 * encrypted or decrypted until "Apply settings" succeeds, so leaving this
 * screen without pressing it leaves the app exactly as it was.
 *
 * Never log the master password, or anything it decrypts.
 */
import Screen from "@/components/Screen";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { usePasswordRepository } from "@/contexts/RepositoryContext";
import { CryptoError } from "@/features/crypto";
import { isEncryptionEnabled, useIsEncryptionEnabled } from "@/features/settings-store";
import { useToast } from "@/features/toast";
import { applyEncryptionSettings, MIN_MASTER_PASSWORD_LENGTH } from "@/features/vault";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Card, Switch, useTheme } from "react-native-paper";

function describeApplyError(error: unknown): string {
  if (error instanceof CryptoError && error.code === "DECRYPTION_FAILED") {
    return "Wrong master password.";
  }

  return "Something went wrong. Your data wasn't changed.";
}

export default function EncryptionSettingsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const passwordRepository = usePasswordRepository();

  // The actual, persisted state -- re-read after every successful apply.
  const enabled = useIsEncryptionEnabled();

  // What the switch is showing right now, which may differ from `enabled`
  // until "Apply settings" succeeds.
  const [desiredEnabled, setDesiredEnabled] = useState(enabled);

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);

  const pendingChange = desiredEnabled !== enabled;
  const turningOn = pendingChange && desiredEnabled;
  const turningOff = pendingChange && !desiredEnabled;

  function toggleSwitch(value: boolean) {
    setDesiredEnabled(value);
    setPassword("");
    setConfirmation("");
    setError("");
  }

  async function handleApply() {
    if (applying) return;

    if (turningOn) {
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
    } else if (turningOff) {
      if (password === "") {
        setError("Enter your master password.");
        return;
      }
    } else {
      return;
    }

    setApplying(true);
    setError("");

    try {
      // `isEncryptionEnabled()` is re-read here (not the `enabled` state
      // variable) so this always matches what's actually persisted, even if
      // something else changed it while this screen was open.
      await applyEncryptionSettings(
        { enable: desiredEnabled, password },
        passwordRepository,
        isEncryptionEnabled(),
      );

      setPassword("");
      setConfirmation("");
      showToast(
        desiredEnabled ? "Encryption turned on." : "Encryption turned off.",
        "success",
      );
    } catch (e: unknown) {
      setError(describeApplyError(e));
    } finally {
      setApplying(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text
          variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          When on, your usernames, passwords and notes are encrypted with a
          master password before they&apos;re stored. Domain, URL, application
          IDs and folders stay as they are, so search keeps working.
        </Text>

        <Card>
          <Card.Content style={{ gap: 4 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text variant="titleMedium">Encrypt my data</Text>
                <Text
                  variant="bodySmall"
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  Currently {enabled ? "on" : "off"}
                </Text>
              </View>

              <Switch value={desiredEnabled} onValueChange={toggleSwitch} />
            </View>
          </Card.Content>
        </Card>

        {turningOn ? (
          <Card>
            <Card.Content style={{ gap: 12 }}>
              <Text variant="titleMedium">Choose a master password</Text>

              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                There&apos;s no password recovery. If you forget this
                password, your usernames, passwords and notes can&apos;t be
                decrypted -- ever. You&apos;ll need to re-enter it every time
                you open the app.
              </Text>

              <SecureTextField
                label="Master password"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setError("");
                }}
                screenCaptureKey="encryption-settings-password"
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
                onSubmitEditing={handleApply}
                screenCaptureKey="encryption-settings-confirm"
              />
            </Card.Content>
          </Card>
        ) : null}

        {turningOff ? (
          <Card>
            <Card.Content style={{ gap: 12 }}>
              <Text variant="titleMedium">Enter your master password</Text>

              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                Needed to decrypt everything back to plain text.
              </Text>

              <SecureTextField
                label="Master password"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setError("");
                }}
                error={!!error}
                {...(error ? { supportingText: error } : {})}
                onSubmitEditing={handleApply}
                autoFocus
                screenCaptureKey="encryption-settings-disable-password"
              />
            </Card.Content>
          </Card>
        ) : null}

        {pendingChange ? (
          <Button
            mode="contained"
            onPress={handleApply}
            loading={applying}
            disabled={applying}
          >
            Apply settings
          </Button>
        ) : null}

        <Card>
          <Card.Content style={{ flexDirection: "row", gap: 12 }}>
            <FontAwesome6
              name="triangle-exclamation"
              iconStyle="solid"
              size={18}
              color={theme.colors.onSurfaceVariant}
            />
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, flex: 1 }}
            >
              Autofill doesn&apos;t support encryption yet. While it&apos;s on,
              any password you save or view through Android Autofill (outside
              this app) will show or store encrypted text as-is, not your
              real username, password or note. Use the app itself for those
              fields until Autofill is updated.
            </Text>
          </Card.Content>
        </Card>
      </ScrollView>
    </Screen>
  );
}
