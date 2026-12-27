import Collapsible from "@/components/Collapsible";
import PasswordCardGrid from "@/components/PasswordCardGrid";
import type { CategoryRef } from "@/libs/category_actions";
import type { CategoryGroup } from "@/libs/category_groups";
import { toggleCollapsed, useIsCollapsed } from "@/libs/collapse_store";
import { Icon } from "@rootnative/components/icon";
import { IconButton } from "@rootnative/components/icon-button";
import { Typography } from "@rootnative/components/typography";
import { useTheme } from "@rootnative/core";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

type CategorySectionProps = {
  group: CategoryGroup;
  numColumns: number;
  /** While searching, matches are always shown. */
  forceExpanded: boolean;
  onOpenActions: (category: CategoryRef) => void;
};

/**
 * One collapsible category in the grouped layout: header (chevron, name,
 * count, actions) + body (not rendered while collapsed, no animation).
 *
 * Collapsed state comes from the collapse store, so toggling re-renders only
 * this section.
 */
function CategorySection({
  group,
  numColumns,
  forceExpanded,
  onOpenActions,
}: CategorySectionProps) {
  const { colors, shape } = useTheme();
  const collapsed = useIsCollapsed(group.key);
  const expanded = forceExpanded || !collapsed;

  const { categoryId, name, count, color } = group;

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Pressable
          disabled={forceExpanded}
          onPress={() => toggleCollapsed(group.key)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${name}, ${count} ${count === 1 ? "password" : "passwords"}`}
          style={({ pressed }) => [
            styles.toggle,
            {
              borderRadius: shape.cornerFull,
              backgroundColor: pressed
                ? colors.surfaceContainerHigh
                : "transparent",
            },
          ]}
        >
          <Icon
            source={expanded ? "chevron-down" : "chevron-right"}
            size={20}
            color={colors.onSurfaceVariant}
          />

          <Typography
            variant="titleSmall"
            color="primary"
            numberOfLines={1}
            style={styles.name}
          >
            {name}
          </Typography>

          <Typography variant="labelMedium" color={color}>
            {count}
          </Typography>
        </Pressable>

        {categoryId !== null && (
          <IconButton
            iconColor={color}
            variant="standard"
            icon="dots-vertical"
            accessibilityLabel={`Actions for ${name}`}
            onPress={() => onOpenActions({ id: categoryId, name, color })}
          />
        )}
      </View>

      <Collapsible expanded={expanded}>
        {group.passwords.length > 0 ? (
          <PasswordCardGrid
            passwords={group.passwords}
            numColumns={numColumns}
          />
        ) : (
          <View
            style={[
              styles.empty,
              {
                borderRadius: shape.cornerLarge,
                borderColor: colors.outlineVariant,
              },
            ]}
          >
            <Typography variant="bodyMedium" color="onSurfaceVariant">
              No passwords in this category.
            </Typography>
          </View>
        )}
      </Collapsible>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    marginBottom: 4,
  },
  toggle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingStart: 4,
    paddingEnd: 12,
  },
  name: {
    flex: 1,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 20,
    borderWidth: 1,
    borderStyle: "dashed",
  },
});

export default memo(CategorySection);
