import LinkButton from "@/components/LinkButton";
import { LinkIconButton } from "@/components/LinkIconButton";
import Text from "@/components/Text";
import Config from "@/config";
import { isAppLockEnabled, toggleAppLock } from "@/features/biometrics";
import {
  FaviconProviderDialog,
  getFaviconProviderLabel,
  useFaviconProvider,
} from "@/features/favicons";
import {
  isScreenshotPreventionEnabled,
  toggleScreenshotPrevention,
} from "@/features/screenshot-prevention";
import { useIsEncryptionEnabled } from "@/features/settings-store";
import {
  setHomeLayout,
  useHomeLayout,
  type HomeLayout,
} from "@/libs/home_layout";
import { FontAwesome6 } from "@react-native-vector-icons/fontawesome6/static";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, ScrollView } from "react-native";
import {
  Card,
  Divider,
  List,
  SegmentedButtons,
  Switch,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import PasscodesAutofillServiceModule from "../../../../modules/passcodes-autofill-service/src/PasscodesAutofillServiceModule";

export default function SettingsScreen() {
  const [appState, setAppState] = useState(AppState.currentState);

  const [isAppLockOn, setIsAppLockOn] = useState(isAppLockEnabled());
  const toggleInAppLockSwitch = () => setIsAppLockOn(toggleAppLock());

  const [isScreenshotPreventOn, setIsScreenshotPreventOn] = useState(
    isScreenshotPreventionEnabled(),
  );
  const toggleScreenshotPreventSwitch = () =>
    setIsScreenshotPreventOn(toggleScreenshotPrevention());

  let [isAutofillEnabled, setIsAutofillEnabled] = useState(
    PasscodesAutofillServiceModule.isAutofillServiceEnabled(),
  );

  // to maintain autofill state that is correct.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      setIsAutofillEnabled(
        PasscodesAutofillServiceModule.isAutofillServiceEnabled(),
      );

      setAppState(nextAppState);
    });

    return () => {
      subscription.remove();
    };
  }, [appState]);

  const homeLayout = useHomeLayout();
  const faviconProvider = useFaviconProvider();
  const [iconDialogOpen, setIconDialogOpen] = useState(false);

  const isEncryptionOn = useIsEncryptionEnabled();

  const theme = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, paddingVertical: 12 }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingBottom: 96,
          gap: 24,
        }}
        showsVerticalScrollIndicator
      >
        <Text
          variant="headlineMedium"
          style={{
            marginTop: 8,
            marginBottom: 20,
            marginHorizontal: 4,
            textAlign: "center",
          }}
        >
          Settings
        </Text>
        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              style={{ paddingRight: 0 }}
              title="In App Lock"
              description="Require biometrics to unlock the app"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="fingerprint"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={() => (
                <Switch
                  style={{ alignSelf: "flex-end" }}
                  value={isAppLockOn}
                  onValueChange={toggleInAppLockSwitch}
                />
              )}
            />
          </List.Section>

          <Divider />

          <List.Section style={{ margin: 15 }}>
            <List.Item
              style={{ paddingRight: 0 }}
              title="Screenshot Prevention"
              description="Doesn't allow screenshot, changes require app restart.."
              left={(props) => (
                <FontAwesome6
                  {...props}
                  style={[props.style, { marginVertical: "auto" }]}
                  name="mobile-screen"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={() => (
                <Switch
                  style={{ alignSelf: "flex-end" }}
                  value={isScreenshotPreventOn}
                  onValueChange={toggleScreenshotPreventSwitch}
                />
              )}
            />
          </List.Section>

          <Divider />

          <List.Section style={{ margin: 15 }}>
            <List.Item
              style={{ paddingRight: 0 }}
              title="Website icons"
              description={`Source: ${getFaviconProviderLabel(faviconProvider)}`}
              left={(props) => (
                <FontAwesome6
                  {...props}
                  style={[props.style, { marginVertical: "auto" }]}
                  name="globe"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => setIconDialogOpen(true)}
            />
          </List.Section>
        </Card>
        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              title="Encryption"
              description={
                isEncryptionOn
                  ? "On -- usernames, passwords and notes are encrypted"
                  : "Off -- set a master password to encrypt your data"
              }
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="shield-halved"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/encryption-settings")}
            />
          </List.Section>
        </Card>

        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              style={{ paddingRight: 0 }}
              title="Password layout"
              description="How passwords are organised on the home screen"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  style={[props.style, { marginVertical: "auto" }]}
                  name="layer-group"
                  iconStyle="solid"
                  size={20}
                />
              )}
            />

            <SegmentedButtons
              style={{ marginTop: 12 }}
              value={homeLayout}
              onValueChange={(value) => setHomeLayout(value as HomeLayout)}
              buttons={[
                { value: "grouped", label: "Grouped list" },
                { value: "folders", label: "Folders" },
              ]}
            />
          </List.Section>
        </Card>
        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              title="Password generator"
              description="Create strong, random passwords"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="wand-magic-sparkles"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/password-generator")}
            />

            <Divider />

            <List.Item
              title="Recently deleted"
              description="Restore or permanently delete removed passwords"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="trash-can-arrow-up"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/recently-deleted")}
            />
          </List.Section>
        </Card>
        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              title="Import passwords"
              description="From a Google Password CSV or a Passcodes backup"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="download"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/import-passwords")}
            />

            <Divider />

            <List.Item
              title="Export passwords"
              description="As a Google Password CSV or a Passcodes backup"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="share-nodes"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/export-passwords")}
            />
          </List.Section>
        </Card>

        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              title="Encrypt text"
              description="Protect a note or secret with a password"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="lock"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/encrypt-text")}
            />
          </List.Section>
        </Card>

        {/* Cypto Test modules will stay in app, utill we offically have encryption. */}

        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              title="Native crypto test"
              description="Dev only: test the Android Keystore/biometric crypto module"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="flask"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => router.navigate("/native-crypto-test")}
            />
          </List.Section>
        </Card>
        <Card>
          <List.Section style={{ margin: 15 }}>
            <List.Item
              title="Autofill"
              description={
                isAutofillEnabled
                  ? "Passcodes is your active Autofill Service"
                  : "Passcodes Autofill is not enabled"
              }
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="key"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={() => (
                <Text
                  style={{
                    alignSelf: "center",
                    color: isAutofillEnabled
                      ? theme.colors.primary
                      : theme.colors.onSurfaceVariant,
                    fontWeight: "600",
                  }}
                >
                  {isAutofillEnabled ? "Enabled" : "Disabled"}
                </Text>
              )}
              onPress={() => {
                PasscodesAutofillServiceModule.openAutofillSettings();
              }}
            />

            <Divider />

            <List.Item
              title="Autofill Settings"
              description="Choose Passcodes as your Autofill Service"
              left={(props) => (
                <FontAwesome6
                  {...props}
                  name="gear"
                  iconStyle="solid"
                  size={20}
                />
              )}
              right={(props) => (
                <FontAwesome6
                  {...props}
                  name="chevron-right"
                  iconStyle="solid"
                  size={20}
                />
              )}
              onPress={() => {
                PasscodesAutofillServiceModule.openAutofillSettings();
              }}
            />
          </List.Section>
        </Card>
        <Card>
          <Card.Content>
            <Text
              style={{ fontSize: 28, marginBottom: 12, textAlign: "center" }}
            >
              Recovery
            </Text>

            <Card.Content
              style={{
                padding: 20,
                flexDirection: "column",
                alignItems: "stretch",
                gap: 16,
              }}
            >
              <LinkButton
                href="/get-back-passwords"
                text="GetBack Passwords From v2"
              />
              <LinkButton href="/data-recovery" text="Data Recovery" />
            </Card.Content>
          </Card.Content>
        </Card>
        <Card>
          <Card.Content style={{ gap: 12 }}>
            <Card.Title
              title={Config.APP_NAME}
              titleVariant="headlineLarge"
              titleStyle={{ textAlign: "center" }}
              subtitle={Config.VERSION}
              subtitleVariant="labelMedium"
              subtitleStyle={{ textAlign: "center" }}
              style={{ marginBlock: 24 }}
            />

            <Card.Actions style={{ justifyContent: "center", gap: 12 }}>
              <LinkIconButton
                href={Config.SOCIAL_EMAIL_US}
                icon={({ size, color }) => (
                  <FontAwesome6
                    name="envelope"
                    size={size}
                    color={color}
                    iconStyle="solid"
                  />
                )}
                darkModeColor="#2a4759"
              />
              <LinkIconButton
                href={Config.SOCIAL_GITHUB}
                icon={({ size, color }) => (
                  <FontAwesome6
                    name="github"
                    size={size}
                    color={color}
                    iconStyle="brand"
                  />
                )}
                darkModeColor="#3a424b"
              />
              <LinkIconButton
                href={Config.SOCIAL_TELEGRAM}
                icon={({ size, color }) => (
                  <FontAwesome6
                    name="telegram"
                    size={size}
                    color={color}
                    iconStyle="brand"
                  />
                )}
                darkModeColor="#0088cc"
              />
              <LinkIconButton
                href={Config.SOCIAL_DISCORD}
                icon={({ size, color }) => (
                  <FontAwesome6
                    name="discord"
                    size={size}
                    color={color}
                    iconStyle="brand"
                  />
                )}
                darkModeColor="#5865F2"
              />
            </Card.Actions>
          </Card.Content>
        </Card>
      </ScrollView>

      <LinearGradient
        pointerEvents="none"
        colors={["transparent", theme.colors.background]}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 150,
        }}
      />

      <FaviconProviderDialog
        visible={iconDialogOpen}
        onDismiss={() => setIconDialogOpen(false)}
      />
    </SafeAreaView>
  );
}
