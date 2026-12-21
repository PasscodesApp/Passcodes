import type { IconName } from "@/libs/theme";
import { Button } from "@rootnative/components/button";
import { Icon } from "@rootnative/components/icon";
import { Typography } from "@rootnative/components/typography";
import { useTheme } from "@rootnative/core";
import { StyleSheet, View } from "react-native";

type EmptyStateProps = {
  icon: IconName;
  title: string;
  message: string;
  /** Optional single action, shown as a tonal button. */
  actionLabel?: string;
  onAction?: () => void;
};

/**
 * Friendly "nothing here yet" placeholder shared by every list screen:
 * a soft icon badge, a short title, one helpful sentence and, optionally,
 * the one action that fixes the emptiness.
 */
export default function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const { colors } = useTheme();

  return (
    <View accessibilityRole="summary" style={styles.container}>
      <View
        style={[styles.badge, { backgroundColor: colors.secondaryContainer }]}
      >
        <Icon source={icon} size={48} color={colors.onSecondaryContainer} />
      </View>

      <Typography variant="titleLarge" style={styles.center}>
        {title}
      </Typography>

      <Typography
        variant="bodyMedium"
        color="onSurfaceVariant"
        style={[styles.center, styles.message]}
      >
        {message}
      </Typography>

      {actionLabel && onAction ? (
        <Button variant="tonal" onPress={onAction} style={styles.action}>
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    paddingHorizontal: 32,
    paddingTop: 72,
    gap: 12,
  },
  badge: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  center: {
    textAlign: "center",
  },
  message: {
    maxWidth: 300,
  },
  action: {
    marginTop: 8,
  },
});
