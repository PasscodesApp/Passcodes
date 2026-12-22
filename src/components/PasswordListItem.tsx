import { Favicon, getFaviconHost } from "@/features/favicons";
import type { Password } from "@/libs/category_groups";
import {
  isSelecting,
  toggleSelected,
  useSelectionState,
} from "@/libs/selection_store";
import { Icon } from "@rootnative/components/icon";
import { Typography } from "@rootnative/components/typography";
import { useTheme } from "@rootnative/core";
import { router } from "expo-router";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

/**
 * Where a row sits in its group. The MD3 segmented list rounds the outer
 * corners of a group and keeps the corners between rows small.
 */
export type RowPosition = "single" | "first" | "middle" | "last";

export function rowPosition(index: number, count: number): RowPosition {
  if (count === 1) return "single";
  if (index === 0) return "first";
  if (index === count - 1) return "last";
  return "middle";
}

const LIST_ICON_SIZE = 40;
const GRID_ICON_SIZE = 32;

function LeadingTile({
  host,
  label,
  selected,
  size,
}: {
  host: string | null;
  label: string;
  selected: boolean;
  size: number;
}) {
  const { colors } = useTheme();
  const tile = { width: size, height: size, borderRadius: size * 0.25 };

  if (selected) {
    return (
      <View style={[styles.tile, tile, { backgroundColor: colors.primary }]}>
        <Icon source="check" size={size * 0.6} color={colors.onPrimary} />
      </View>
    );
  }

  if (host) {
    return <Favicon key={host} host={host} size={size} />;
  }

  return (
    <View
      style={[styles.tile, tile, { backgroundColor: colors.primaryContainer }]}
    >
      <Typography variant="titleMedium" color="onPrimaryContainer">
        {label.charAt(0).toUpperCase()}
      </Typography>
    </View>
  );
}

/**
 * One password: a row of a segmented list, or a grid cell (`compact`).
 *
 * - tap: open details (or toggle selection while selecting)
 * - long press: start selecting (gallery style); move and delete are in the
 *   app bar
 *
 * A plain `Pressable`, because Root Native `ListItem` and `Card` take no
 * long press. Memoized and subscribed to the selection store per id, so
 * selecting one row re-renders only that row.
 */
function PasswordListItem({
  item,
  compact = false,
  position = "single",
}: {
  item: Password;
  /** Grid cell instead of a full-width row. */
  compact?: boolean;
  position?: RowPosition;
}) {
  const { colors, shape, stateLayer } = useTheme();
  const selection = useSelectionState(item.id);
  const isSelected = selection === "selected";

  const handlePress = useCallback(() => {
    if (isSelecting()) {
      toggleSelected(item.id);
      return;
    }

    router.push({
      pathname: "/password-details",
      params: { id: item.id },
    });
  }, [item.id]);

  const handleLongPress = useCallback(() => {
    toggleSelected(item.id);
  }, [item.id]);

  const outer = shape.cornerLarge;
  const inner = shape.cornerExtraSmall;
  const top = compact || position === "single" || position === "first";
  const bottom = compact || position === "single" || position === "last";

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.domain}, ${item.username}`}
      accessibilityHint="Long press to select"
      accessibilityState={{ selected: isSelected }}
      style={[
        styles.item,
        compact ? styles.gridItem : styles.listItem,
        {
          backgroundColor: isSelected
            ? colors.secondaryContainer
            : colors.surfaceContainer,
          borderTopLeftRadius: top ? outer : inner,
          borderTopRightRadius: top ? outer : inner,
          borderBottomLeftRadius: bottom ? outer : inner,
          borderBottomRightRadius: bottom ? outer : inner,
        },
      ]}
    >
      {({ pressed }) => (
        <>
          <LeadingTile
            host={getFaviconHost(item.url)}
            label={item.domain}
            selected={isSelected}
            size={compact ? GRID_ICON_SIZE : LIST_ICON_SIZE}
          />

          <View style={styles.text}>
            <Typography
              variant={compact ? "titleSmall" : "bodyLarge"}
              color={isSelected ? "onSecondaryContainer" : "onSurface"}
              numberOfLines={1}
            >
              {item.domain}
            </Typography>

            {compact ? null : (
              <Typography
                variant="bodyMedium"
                color="onSurfaceVariant"
                numberOfLines={1}
              >
                {item.username}
              </Typography>
            )}
          </View>

          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: colors.onSurface,
                opacity: pressed ? stateLayer.pressedOpacity : 0,
              },
            ]}
          />
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  listItem: {
    minHeight: 72,
    gap: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  gridItem: {
    flex: 1,
    minHeight: 64,
    gap: 12,
    padding: 12,
  },
  tile: {
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    flex: 1,
    gap: 2,
  },
});

export default memo(PasswordListItem);
