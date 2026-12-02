import Config from "@/config";
import { RepositoryProvider } from "@/contexts/RepositoryContext";
import { LockScreen, useAppLock } from "@/features/biometrics";
import { ToastProvider } from "@/features/toast";
import { NavigationBar } from "expo-navigation-bar";
import { DarkTheme, DefaultTheme, Slot, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { PaperProvider } from "react-native-paper";

import { runCryptoSelfTest } from "@/features/crypto";

export default function RootLayout() {
  runCryptoSelfTest()
    .then((result) => console.log("Crypto self-test:", result))
    .catch((error) => console.error("Crypto self-test:", error));

  let systemScheme = useColorScheme();
  let isDarkScheme = systemScheme === "dark";

  useEffect(() => {
    StatusBar.setStyle("auto");
    StatusBar.setHidden(false);

    NavigationBar.setStyle("auto");
    NavigationBar.setHidden(false);
  }, [systemScheme]);

  return (
    <ThemeProvider value={isDarkScheme ? DarkTheme : DefaultTheme}>
      <PaperProvider>
        <RepositoryProvider dbName={Config.DATABASE_NAME}>
          <AppContent />
        </RepositoryProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

function AppContent() {
  // All App Lock behaviour (when to lock, re-locking after the app was in
  // the background, the unlock prompt) lives in the biometrics feature.
  const { locked, authenticating, message, unlock } = useAppLock();

  if (locked) {
    return (
      <LockScreen onUnlock={unlock} busy={authenticating} message={message} />
    );
  }

  return (
    <ToastProvider>
      <Slot />
    </ToastProvider>
  );
}
