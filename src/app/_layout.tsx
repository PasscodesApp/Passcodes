import Config from "@/config";
import { RepositoryProvider } from "@/contexts/RepositoryContext";
import { useOnboardingScreen } from "@/features/onboarding";
import { ToastProvider } from "@/features/toast";
import { useVaultSession, VaultUnlockScreen } from "@/features/vault";
import {
  appThemes,
  iconResolver,
  navigationThemes,
  paperThemes,
} from "@/libs/theme";
import { PortalHost } from "@rootnative/components/portal";
import { ThemeProvider } from "@rootnative/core";
import { NavigationBar } from "expo-navigation-bar";
import { ThemeProvider as NavigationThemeProvider, Slot } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { PaperProvider } from "react-native-paper";

import { runCryptoSelfTest } from "@/features/crypto";

export default function RootLayout() {
  let systemScheme = useColorScheme();
  let isDarkScheme = systemScheme === "dark";

  useEffect(() => {
    StatusBar.setStyle("auto");
    StatusBar.setHidden(false);

    NavigationBar.setStyle("auto");
    NavigationBar.setHidden(false);
  }, [systemScheme]);

  // Dev-only health check (see selfTest.ts): confirms the libsodium binding
  // actually works on this build/device. Runs once on mount, not on every
  // render, and never in production.
  useEffect(() => {
    if (!__DEV__) return;

    runCryptoSelfTest()
      .then((result) => console.log("Crypto self-test:", result))
      .catch((error) => console.error("Crypto self-test:", error));
  }, []);

  return (
    <ThemeProvider theme={appThemes} iconResolver={iconResolver}>
      <PortalHost>
        <NavigationThemeProvider
          value={isDarkScheme ? navigationThemes.dark : navigationThemes.light}
        >
          <PaperProvider
            theme={isDarkScheme ? paperThemes.dark : paperThemes.light}
          >
            <RepositoryProvider dbName={Config.DATABASE_NAME}>
              <AppContent />
            </RepositoryProvider>
          </PaperProvider>
        </NavigationThemeProvider>
      </PortalHost>
    </ThemeProvider>
  );
}

function AppContent() {
  // Mandatory onboarding (the encryption-setup step) takes priority over
  // everything below, including the vault unlock screen. The master
  // password -- via the vault unlock screen just below -- is the only lock
  // the app has; there's no separate app-lock screen anymore.
  const onboardingScreen = useOnboardingScreen();

  // The vault key only ever lives in memory for the current process (see
  // `src/features/vault`), so whenever encryption is on, each fresh launch
  // needs the master password again before any screen that might touch
  // password data is shown.
  const {
    needsUnlock,
    unlocking,
    error: vaultError,
    unlock: unlockVault,
    biometricAvailable,
    unlockingWithBiometrics,
    unlockWithBiometrics,
  } = useVaultSession();

  if (onboardingScreen) {
    return onboardingScreen;
  }

  if (needsUnlock) {
    return (
      <VaultUnlockScreen
        unlocking={unlocking}
        error={vaultError}
        onUnlock={unlockVault}
        biometricAvailable={biometricAvailable}
        unlockingWithBiometrics={unlockingWithBiometrics}
        onUnlockWithBiometrics={unlockWithBiometrics}
      />
    );
  }

  return (
    <ToastProvider>
      <Slot />
    </ToastProvider>
  );
}
