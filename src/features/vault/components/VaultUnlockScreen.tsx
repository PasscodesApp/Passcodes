import Screen from "@/components/Screen";
import ScreenHeading from "@/components/ScreenHeading";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { useState } from "react";
import { Button } from "react-native-paper";

interface VaultUnlockScreenProps {
  unlocking: boolean;
  error: string | null;
  onUnlock: (password: string) => void;
}

/**
 * Shown instead of the app while encryption is on but the master
 * password hasn't been typed yet this session (see `src/app/_layout.tsx`
 * and `useVaultSession`). Parallel to `features/biometrics`'s
 * `LockScreen`, but for the vault key rather than the device biometric
 * gate -- both can be shown, in either order, if both are on.
 */
export default function VaultUnlockScreen({
  unlocking,
  error,
  onUnlock,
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
        supportingText={error ?? undefined}
        onSubmitEditing={() => onUnlock(password)}
        screenCaptureKey="vault-unlock-password"
      />

      <Button
        mode="contained"
        onPress={() => onUnlock(password)}
        loading={unlocking}
        disabled={unlocking || !password}
      >
        Unlock
      </Button>

      <Text
        variant="bodySmall"
        style={{ textAlign: "center" }}
      >
        There's no password recovery. If you forgot it, this data can't be
        decrypted.
      </Text>
    </Screen>
  );
}
