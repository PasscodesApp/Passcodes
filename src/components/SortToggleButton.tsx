import type { PasswordSortMode } from "@/libs/password_sort";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6/static";
import type { ColorValue } from "react-native";
import { IconButton } from "react-native-paper";

/**
 * Appbar button that switches a password list between name order (domain,
 * then username) and most-recently-modified order. Shared by the home
 * screen and the folder screen.
 */
export default function SortToggleButton({
  mode,
  onPress,
  color,
}: {
  mode: PasswordSortMode;
  onPress: () => void;
  color?: ColorValue | undefined;
}) {
  const isModified = mode === "modified";

  return (
    <IconButton
      aria-label={
        isModified
          ? "Sorted by last modified. Switch to sort by name"
          : "Sorted by name. Switch to sort by last modified"
      }
      icon={() => (
        <FontAwesome6
          name={isModified ? "clock-rotate-left" : "arrow-down-a-z"}
          iconStyle="solid"
          size={20}
          color={color}
        />
      )}
      onPress={onPress}
    />
  );
}
