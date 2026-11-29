import { Modal, Pressable } from "react-native";
import { RadioButton, Text, useTheme } from "react-native-paper";

import { FAVICON_PROVIDERS, type FaviconProvider } from "./providers";
import { setFaviconProvider, useFaviconProvider } from "./setting";

type Props = {
  visible: boolean;
  onDismiss: () => void;
};

/**
 * Pick where website icons come from (or turn the download off).
 *
 * Uses React Native's `Modal` (not Paper's `Dialog`): react-native-paper
 * 6.0.0-alpha.4 says Dialog's children (`Dialog.Title`, `Dialog.Content`,
 * etc.) are "no longer rendered" and should be replaced with `title` /
 * `content` / `actions` / `icon` / `scrollable` props, but that new API isn't
 * documented anywhere publicly yet (no docs page, no migration guide), so
 * guessing its shape risks the same kind of silent breakage the FAB
 * `size="small"` crash was. This mirrors `CategoryNameDialog`, which already
 * uses this same pattern in this codebase.
 */
export default function FaviconProviderDialog({ visible, onDismiss }: Props) {
  const theme = useTheme();
  const provider = useFaviconProvider();

  if (!visible) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: "rgba(0, 0, 0, 0.5)",
          justifyContent: "center",
          padding: 24,
        }}
        onPress={onDismiss}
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
          <Text variant="titleLarge">Website icons</Text>

          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}
          >
            Icons are downloaded once and kept on this device. The chosen
            service sees the website names of your passwords.
          </Text>

          <RadioButton.Group
            value={provider}
            onValueChange={(value) => {
              setFaviconProvider(value as FaviconProvider);
              onDismiss();
            }}
          >
            {FAVICON_PROVIDERS.map((item) => (
              <RadioButton.Item
                key={item.id}
                value={item.id}
                label={item.label}
                position="leading"
                labelVariant="titleSmall"
                style={{ paddingHorizontal: 0 }}
              />
            ))}
          </RadioButton.Group>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
