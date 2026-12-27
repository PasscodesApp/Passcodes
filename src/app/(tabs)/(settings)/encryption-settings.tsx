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
import Text from "@/components/Text";
import { useIsEncryptionEnabled } from "@/features/settings-store";
import {
  cleanUpBiometricUnlockIfUnavailable,
  disableBiometricAutofillUnlock,
  enableBiometricAutofillUnlock,
  isBiometricAutofillUnlockEnabled,
  isBiometricHardwareAvailable,
} from "@/features/vault";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Card, SegmentedButtons, Switch, useTheme } from "react-native-paper";

import PasscodesNativeCryptoModule from "../../../../modules/passcodes-native-crypto/src/PasscodesNativeCryptoModule";

/** Must match `VaultKeyManager.ALLOWED_CACHE_TTL_MINUTES` (Kotlin) exactly. */
const CACHE_TTL_OPTIONS = [2, 5, 10, 15] as const;

export default function EncryptionSettingsScreen() {
  const theme = useTheme();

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
