import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  View,
} from "react-native";
import { Button, useTheme } from "react-native-paper";

import { MIN_BACKUP_PASSWORD_LENGTH } from "../formats/passcodesEncrypted";

export type BackupPasswordMode =
  /** Choosing a password to lock a new backup (asked twice). */
  | { mode: "create" }
  /** Typing the password of an existing backup. */
  | { mode: "enter"; retry: boolean };

type BackupPasswordDialogProps = BackupPasswordMode & {
  onSubmit: (password: string) => void;
  onCancel: () => void;
};

/**
 * Password dialog for the encrypted backup.
 *
 * Uses React Native's `Modal` (like `CategoryDialog`). The PARENT closes
 * it after `onSubmit`. The typed value only lives in this component's state
 * and is handed to the parent once; nothing is logged or stored.
 */
export default function BackupPasswordDialog(props: BackupPasswordDialogProps) {
  const { onSubmit, onCancel } = props;
  const theme = useTheme();

  const creating = props.mode === "create";
  const retry = props.mode === "enter" && props.retry;

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");

  function handleSubmit() {
    if (password === "") {
      setError("Enter a password.");
      return;
    }

    if (creating) {
      if (password.length < MIN_BACKUP_PASSWORD_LENGTH) {
        setError(
          `Use at least ${MIN_BACKUP_PASSWORD_LENGTH} characters, the file can be attacked offline.`,
        );
        return;
      }

      if (password !== confirmation) {
        setError("The two passwords don't match.");
        return;
      }
    }

    onSubmit(password);
  }

  const message = error || (retry ? "Wrong password. Try again." : "");

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            justifyContent: "center",
            padding: 24,
          }}
          onPress={onCancel}
        >
          {/* Inner Pressable swallows touches so tapping the dialog doesn't close it. */}
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: 20,
              padding: 20,
              gap: 16,
            }}
          >
            <Text variant="titleLarge">
              {creating
                ? "Lock backup with a password"
                : "Enter backup password"}
            </Text>

            {creating ? (
              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                You need this password to open the backup. Passcodes can't
                recover it: if you forget it, the file can't be opened.
              </Text>
            ) : null}

            <SecureTextField
              label="Password"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setError("");
              }}
              autoFocus
              error={!!message}
              supportingText={creating ? undefined : message || undefined}
              onSubmitEditing={creating ? undefined : handleSubmit}
              screenCaptureKey="backup-password"
            />

            {creating ? (
              <SecureTextField
                label="Confirm password"
                value={confirmation}
                onChangeText={(text) => {
                  setConfirmation(text);
                  setError("");
                }}
                error={!!error}
                supportingText={error || undefined}
                onSubmitEditing={handleSubmit}
                screenCaptureKey="backup-password-confirm"
              />
            ) : null}

            <View style={{ flexDirection: "row-reverse", gap: 4 }}>
              <Button mode="contained" onPress={handleSubmit}>
                {creating ? "Lock backup" : "Unlock"}
              </Button>

              <Button onPress={onCancel}>Cancel</Button>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
