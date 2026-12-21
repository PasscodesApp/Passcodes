import type { FolderData } from "@/libs/category_groups";
import { Icon } from "@rootnative/components/icon";
import { IconButton } from "@rootnative/components/icon-button";
import { Typography } from "@rootnative/components/typography";
import { useTheme } from "@rootnative/core";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

type FolderCardProps = {
  folder: FolderData;
  onOpen: (categoryId: number | null) => void;
  onOpenActions: (category: { id: number; name: string }) => void;
};

/** One folder tile: tap = open; the ⋮ button or a long press = rename / delete. */
function FolderCard({ folder, onOpen, onOpenActions }: FolderCardProps) {
  const { colors, shape, stateLayer } = useTheme();
  const { categoryId, name, count } = folder;

  // Uncategorized can't be renamed or deleted.
  const openActions =
    categoryId === null
      ? undefined
      : () => onOpenActions({ id: categoryId, name });

  return (
    <Pressable
      onPress={() => onOpen(categoryId)}
      onLongPress={openActions}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${count === 1 ? "password" : "passwords"}`}
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceContainer,
          borderRadius: shape.cornerLarge,
        },
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={styles.top}>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor:
                    categoryId === null
                      ? colors.surfaceContainerHighest
                      : colors.primaryContainer,
                  borderRadius: shape.cornerMedium,
                },
              ]}
            >
              <Icon
                source={categoryId === null ? "folder-outline" : "folder"}
                size={24}
                color={
                  categoryId === null
                    ? colors.onSurfaceVariant
                    : colors.onPrimaryContainer
                }
              />
            </View>

            {openActions ? (
              <IconButton
                variant="standard"
                icon="dots-vertical"
                accessibilityLabel={`Actions for ${name}`}
                onPress={openActions}
              />
            ) : null}
          </View>

          <View style={styles.text}>
            <Typography variant="titleMedium" numberOfLines={1}>
              {name}
            </Typography>

            <Typography variant="bodyMedium" color="onSurfaceVariant">
              {count} {count === 1 ? "password" : "passwords"}
            </Typography>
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
  card: {
    flex: 1,
    margin: 4,
    minHeight: 128,
    padding: 16,
    paddingEnd: 4,
    paddingTop: 12,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
  },
  badge: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    gap: 2,
    paddingEnd: 12,
  },
});

export default memo(FolderCard);
