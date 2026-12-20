import Screen from "@/components/Screen";
import ScreenHeading from "@/components/ScreenHeading";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "react-native-paper";

interface VaultUnlockScreenProps {
  unlocking: boolean;
  error: string | null;
  onUnlock: (password: string) => void;
  /** Whether a biometric shortcut is available right now (see `useVaultSession`). */
  biometricAvailable?: boolean;
  unlockingWithBiometrics?: boolean;
  onUnlockWithBiometrics?: () => void;
}

/**
 * Shown instead of the app while encryption is on but the master
 * password hasn't been typed yet this session (see `src/app/_layout.tsx`
 * and `useVaultSession`). Parallel to `features/biometrics`'s
 * `LockScreen`, but for the vault key rather than the device biometric
 * gate -- both can be shown, in either order, if both are on.
 *
 * The master password field is always available, even when biometrics
 * are offered too: biometrics here are a shortcut around typing the
 * password (reusing the same Keystore-wrapped key Autofill already uses),
 * never the only way in. `useVaultSession` already tries biometrics once,
 * automatically, the moment this screen is needed -- the button below is
 * only for retrying after a cancel/failure, so it doesn't pop the system
 * prompt again on every re-render.
 */
export default function VaultUnlockScreen({
  unlocking,
  error,
  onUnlock,
  biometricAvailable = false,
  unlockingWithBiometrics = false,
  onUnlockWithBiometrics,
}: VaultUnlockScreenProps) {
  const [password, setPassword] = useState("");

  return (
    <Screen
      style={{
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        paddingHorizontal: 24,
      }}
    >
      <View style={{ gap: 24 }}>
        <ScreenHeading title="Unlock your vault" style={{ marginBlock: 12 }} />

        <Text style={{ textAlign: "center" }}>
          Your passwords, usernames and notes are encrypted. Enter your master
          password to unlock them for this session.
        </Text>

        <SecureTextField
          label="Master password"
          value={password}
          onChangeText={setPassword}
          autoFocus
          error={!!error}
          {...(error ? { supportingText: error } : {})}
          onSubmitEditing={() => onUnlock(password)}
          screenCaptureKey="vault-unlock-password"
        />

        <Button
          mode="elevated"
          onPress={() => onUnlock(password)}
          loading={unlocking}
          disabled={unlocking || unlockingWithBiometrics || !password}
        >
          Unlock
        </Button>

        {biometricAvailable && (
          <Button
            mode="text"
            onPress={onUnlockWithBiometrics}
            loading={unlockingWithBiometrics}
            disabled={unlocking || unlockingWithBiometrics}
          >
            Use biometrics instead
          </Button>
        )}

        <Text variant="bodySmall" style={{ textAlign: "center" }}>
          There&apos;s no password recovery. If you forgot it, this data
          can&apos;t be decrypted.
        </Text>
      </View>
    </Screen>
  );
}
