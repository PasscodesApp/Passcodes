/**
 * Encryption status + the settings that remain adjustable once it's on.
 *
 * Field-level encryption (username, password, notes) is turned on once,
 * during onboarding, and can never be turned off again from within the
 * app -- there is no toggle here. Domain, URL, application IDs and
 * categories are never encrypted (search and Autofill keep matching on
 * them).
 *
 * Never log the master password, or anything it decrypts.
 */
import Screen from "@/components/Screen";
import SecureTextField from "@/components/SecureTextField";
import Text from "@/components/Text";
import { usePasswordRepository } from "@/contexts/RepositoryContext";
import { DecryptionError } from "@/features/crypto";
import { useIsEncryptionEnabled } from "@/features/settings-store";
import { useToast } from "@/features/toast";
import {
  changeMasterPassword,
  cleanUpBiometricUnlockIfUnavailable,
  disableBiometricAutofillUnlock,
  enableBiometricAutofillUnlock,
  isBiometricAutofillUnlockEnabled,
  isBiometricHardwareAvailable,
  MIN_MASTER_PASSWORD_LENGTH,
} from "@/features/vault";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Button, Card, SegmentedButtons, Switch, useTheme } from "react-native-paper";

import PasscodesNativeCryptoModule from "../../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";

/** Must match `VaultKeyManager.ALLOWED_CACHE_TTL_MINUTES` (Kotlin) exactly. */
const CACHE_TTL_OPTIONS = [2, 5, 10, 15] as const;

function describeChangeError(error: unknown): string {
  if (error instanceof DecryptionError) {
    return "That's not your current master password.";
  }
  return "Something went wrong. Your data wasn't changed.";
}

export default function EncryptionSettingsScreen() {
  const theme = useTheme();
  const passwordRepository = usePasswordRepository();
  const { showToast } = useToast();

  // Always true in practice once onboarding has run (see
  // features/onboarding/registry.ts) -- read reactively anyway, since this
  // screen has nothing meaningful to show if it's somehow still false.
  const enabled = useIsEncryptionEnabled();

  // Android-only: lets Autofill decrypt/encrypt saved logins on its own,
  // without the main app running, by wrapping the vault key with the
  // device's Keystore (biometric-gated). Computed during render (not via
  // an effect) from the native, synchronous isVaultKeyStored() check;
  // `biometricAutofillRefreshKey` is bumped after a successful toggle so
  // this recomputes even though `enabled` itself didn't change.
  const [biometricAutofillRefreshKey, setBiometricAutofillRefreshKey] = useState(0);
  const [biometricAutofillBusy, setBiometricAutofillBusy] = useState(false);
  const [biometricAutofillError, setBiometricAutofillError] = useState("");

  const biometricAutofillEnabled = useMemo(
    () => enabled && Platform.OS === "android" && isBiometricAutofillUnlockEnabled(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- biometricAutofillRefreshKey is a deliberate manual recompute trigger, not a real dependency
    [enabled, biometricAutofillRefreshKey],
  );

  async function toggleBiometricAutofillUnlock(value: boolean) {
    if (biometricAutofillBusy) return;
    setBiometricAutofillBusy(true);
    setBiometricAutofillError("");
    try {
      if (value) {
        await enableBiometricAutofillUnlock();
      } else {
        disableBiometricAutofillUnlock();
      }
      setBiometricAutofillRefreshKey((key) => key + 1);
    } catch {
      setBiometricAutofillError(
        "Couldn't set this up. Make sure a fingerprint or face is enrolled on this device, then try again.",
      );
    } finally {
      setBiometricAutofillBusy(false);
    }
  }

  // Whether this device could show a biometric prompt at all right now
  // (hardware present AND something enrolled) -- checked up front so the
  // switch above is disabled instead of being offered only to fail.
  // Recomputed on mount and whenever this screen regains focus, since
  // enrollment is changed in system settings, outside this app.
  const [biometricHardwareRefreshKey, setBiometricHardwareRefreshKey] = useState(0);
  const biometricHardwareAvailable = useMemo(
    () => Platform.OS === "android" && isBiometricHardwareAvailable(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- biometricHardwareRefreshKey is a deliberate manual recompute trigger, not a real dependency
    [biometricHardwareRefreshKey],
  );

  // Re-check on focus, and if the opt-in was left on but all enrollment
  // has since been removed outright (not just replaced -- that case
  // already self-heals, see useVaultSession.ts), clean it up here rather
  // than leaving a toggle that reads "on" but silently fails every time.
  useFocusEffect(
    useCallback(() => {
      setBiometricHardwareRefreshKey((key) => key + 1);
      if (Platform.OS === "android" && cleanUpBiometricUnlockIfUnavailable()) {
        setBiometricAutofillRefreshKey((key) => key + 1);
        setBiometricAutofillError(
          "Turned off: no fingerprint or face is set up on this device anymore. Your master password still works as always.",
        );
      }
    }, []),
  );

  // How long the shared native vault-key cache (modules/passcodes-native-crypto)
  // stays warm before the main app or Autofill need a fresh unlock --
  // whichever unlocks it first (biometrics or master password) covers both
  // for this same window. Read directly from native (synchronous), same
  // pattern as biometricAutofillEnabled above.
  const [cacheTtlRefreshKey, setCacheTtlRefreshKey] = useState(0);
  const cacheTtlMinutes = useMemo(
    () => (Platform.OS === "android" ? PasscodesNativeCryptoModule.getVaultKeyCacheTtlMinutes() : 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cacheTtlRefreshKey is a deliberate manual recompute trigger, not a real dependency
    [cacheTtlRefreshKey],
  );

  function setCacheTtlMinutes(minutes: number) {
    PasscodesNativeCryptoModule.setVaultKeyCacheTtlMinutes(minutes);
    setCacheTtlRefreshKey((key) => key + 1);
  }

  // Change-master-password form. Kept collapsed until opened so the screen
  // doesn't default to three password fields front and center.
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState("");
  const [changeError, setChangeError] = useState("");
  const [changeBusy, setChangeBusy] = useState(false);

  const canSubmitChange =
    currentPassword.length > 0 &&
    newPassword.length > 0 &&
    newPasswordConfirmation.length > 0;

  function resetChangePasswordForm() {
    setChangingPassword(false);
    setCurrentPassword("");
    setNewPassword("");
    setNewPasswordConfirmation("");
    setChangeError("");
  }

  async function handleChangePassword() {
    if (changeBusy || !canSubmitChange) return;

    if (newPassword.length < MIN_MASTER_PASSWORD_LENGTH) {
      setChangeError(
        `Use at least ${MIN_MASTER_PASSWORD_LENGTH} characters for the new password.`,
      );
      return;
    }
    if (newPassword !== newPasswordConfirmation) {
      setChangeError("The two new passwords don't match.");
      return;
    }
    if (newPassword === currentPassword) {
      setChangeError("That's already your current master password.");
      return;
    }

    setChangeBusy(true);
    setChangeError("");

    try {
      const { biometricRewrapFailed } = await changeMasterPassword(
        currentPassword,
        newPassword,
        passwordRepository,
      );
      resetChangePasswordForm();
      setBiometricAutofillRefreshKey((key) => key + 1);
      if (biometricRewrapFailed) {
        showToast(
          "Master password changed. \u201cUnlock with biometrics\u201d was turned off -- turn it back on below.",
          "error",
          { duration: 5000 },
        );
      } else {
        showToast("Master password changed.");
      }
    } catch (e: unknown) {
      setChangeError(describeChangeError(e));
    } finally {
      setChangeBusy(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text
          variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          Your usernames, passwords and notes are encrypted with your master
          password before they&apos;re stored. Domain, URL, application IDs
          and folders stay as they are, so search keeps working.
        </Text>

        <Card>
          <Card.Content style={{ gap: 4 }}>
            <Text variant="titleMedium">Encryption</Text>
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {enabled
                ? "On. This can't be turned off."
                : "Not set up yet."}
            </Text>
          </Card.Content>
        </Card>

        {enabled ? (
          <Card>
            <Card.Content style={{ gap: 12 }}>
              <View style={{ gap: 4 }}>
                <Text variant="titleMedium">Master password</Text>
                <Text
                  variant="bodySmall"
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  Changing it re-encrypts every password with the new one --
                  there&apos;s no recovery if you forget it.
                </Text>
              </View>

              {changingPassword ? (
                <View style={{ gap: 12 }}>
                  <SecureTextField
                    label="Current master password"
                    value={currentPassword}
                    onChangeText={(text) => {
                      setCurrentPassword(text);
                      setChangeError("");
                    }}
                    autoFocus
                    screenCaptureKey="encryption-settings-current-password"
                  />
                  <SecureTextField
                    label="New master password"
                    value={newPassword}
                    onChangeText={(text) => {
                      setNewPassword(text);
                      setChangeError("");
                    }}
                    screenCaptureKey="encryption-settings-new-password"
                  />
                  <SecureTextField
                    label="Confirm new master password"
                    value={newPasswordConfirmation}
                    onChangeText={(text) => {
                      setNewPasswordConfirmation(text);
                      setChangeError("");
                    }}
                    error={!!changeError}
                    {...(changeError ? { supportingText: changeError } : {})}
                    onSubmitEditing={handleChangePassword}
                    screenCaptureKey="encryption-settings-new-password-confirm"
                  />

                  <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
                    <Button onPress={resetChangePasswordForm} disabled={changeBusy}>
                      Cancel
                    </Button>
                    <Button
                      mode="contained"
                      onPress={handleChangePassword}
                      loading={changeBusy}
                      disabled={changeBusy || !canSubmitChange}
                    >
                      Change password
                    </Button>
                  </View>
                </View>
              ) : (
                <Button mode="outlined" onPress={() => setChangingPassword(true)}>
                  Change master password
                </Button>
              )}
            </Card.Content>
          </Card>
        ) : null}

        {enabled && Platform.OS === "android" ? (
          <Card>
            <Card.Content style={{ gap: 12 }}>
              <View>
                <Text variant="titleMedium">Stay unlocked for</Text>
                <Text
                  variant="bodySmall"
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  How long the app -- and Autofill -- can use your vault key
                  after it's last unlocked (by biometrics or your master
                  password) before asking again.
                </Text>
              </View>

              <SegmentedButtons
                value={String(cacheTtlMinutes)}
                onValueChange={(value) => setCacheTtlMinutes(Number(value))}
                buttons={CACHE_TTL_OPTIONS.map((minutes) => ({
                  value: String(minutes),
                  label: `${minutes} min`,
                }))}
              />
            </Card.Content>
          </Card>
        ) : null}

        {enabled && Platform.OS === "android" ? (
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
                  <Text variant="titleMedium">
                    Unlock with biometrics
                  </Text>
                  <Text
                    variant="bodySmall"
                    style={{ color: theme.colors.onSurfaceVariant }}
                  >
                    Lets this app -- and Android Autofill outside it -- decrypt
                    and save your real usernames, passwords and notes, gated by
                    your fingerprint or face instead of your master password.
                    Off by default: without it, you&apos;ll always need the
                    master password here, and Autofill won&apos;t offer or save
                    encrypted logins at all.
                  </Text>
                </View>

                <Switch
                  value={biometricAutofillEnabled}
                  onValueChange={toggleBiometricAutofillUnlock}
                  disabled={
                    biometricAutofillBusy ||
                    (!biometricAutofillEnabled && !biometricHardwareAvailable)
                  }
                />
              </View>
              {!biometricAutofillEnabled && !biometricHardwareAvailable ? (
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  No fingerprint or face is set up on this device. Set one up
                  in your device&apos;s settings to use this.
                </Text>
              ) : null}
              {biometricAutofillError ? (
                <Text variant="bodySmall" style={{ color: theme.colors.error }}>
                  {biometricAutofillError}
                </Text>
              ) : null}
            </Card.Content>
          </Card>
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
              {Platform.OS === "android"
                ? "Android Autofill only decrypts/saves real values while “Unlock with biometrics” above is on. Otherwise, while encryption is on, Autofill won’t offer or save logins outside this app at all -- it never shows or stores encrypted text as a real value."
                : "Autofill encryption support is Android only. While encryption is on, use the app itself for your usernames, passwords and notes."}
            </Text>
          </Card.Content>
        </Card>
      </ScrollView>
    </Screen>
  );
}
