import { Stack } from "expo-router";

export default function PasswordManagerLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      {/* These screens draw a Root Native AppBar. The titles stay for the
          back button of the next screen. */}
      <Stack.Screen
        name="index"
        options={{ title: "Password Manager", headerShown: false }}
      />

      <Stack.Screen
        name="password-details"
        options={{ title: "Details", headerShown: true }}
      />

      <Stack.Screen
        name="category-passwords"
        options={{ title: "Category", headerShown: false }}
      />

      <Stack.Screen
        name="save-password"
        options={{
          title: "New Password",
          presentation: "formSheet",
          sheetAllowedDetents: [0.7, 0.95],
          sheetGrabberVisible: true,
          headerShown: false,
          sheetCornerRadius: 20,
        }}
      />
    </Stack>
  );
}
