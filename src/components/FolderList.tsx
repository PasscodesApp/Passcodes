import FolderCard from "@/components/FolderCard";
import type { CategoryRef } from "@/libs/category_actions";
import type { FolderData } from "@/libs/category_groups";
import { FAB_CLEARANCE } from "@/libs/fab_layout";
import { Typography } from "@rootnative/components/typography";
import { useTheme } from "@rootnative/core";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback } from "react";
import {
  RefreshControl,
  StyleSheet,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

const generateRandomColor = () => {
  const hexRange = "0123456789ABCDEF";
  let color = "#";
  for (let i = 0; i < 6; i++) {
    color += hexRange[Math.floor(Math.random() * 16)];
  }
  return color;
};

type FolderListProps = {
  folders: FolderData[];
  hasCategories: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onOpenFolder: (categoryId: number | null) => void;
  onOpenActions: (category: CategoryRef) => void;
};

/** Folders layout: a 2-column grid of folders. */
function FolderList({
  folders,
  hasCategories,
  refreshing,
  onRefresh,
  onScroll,
  onOpenFolder,
  onOpenActions,
}: FolderListProps) {
  const { colors } = useTheme();

  const renderItem = useCallback(
    ({ item }: { item: FolderData }) => (
      <FolderCard
        folder={item}
        folderColor={generateRandomColor()} // "#cd1fc7" // : colors.onPrimaryContainer
        onOpen={onOpenFolder}
        onOpenActions={onOpenActions}
      />
    ),
    [onOpenFolder, onOpenActions],
  );

  return (
    <FlashList
      data={folders}
      numColumns={2}
      keyExtractor={(item) => item.key}
      renderItem={renderItem}
      // On by default in FlashList 2: when the folders load after
      // Uncategorized, it scrolled them under the search bar.
      maintainVisibleContentPosition={{ disabled: true }}
      onScroll={onScroll}
      scrollEventThrottle={16}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surfaceContainerHigh}
        />
      }
      // The cards add 4dp on each side, so the edges come to 16dp.
      contentContainerStyle={{
        paddingHorizontal: 12,
        paddingTop: 4,
        paddingBottom: FAB_CLEARANCE,
      }}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        hasCategories ? null : (
          <Typography
            variant="bodyMedium"
            color="onSurfaceVariant"
            style={styles.hint}
          >
            No folders yet. Tap New folder to create your first one.
          </Typography>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  hint: {
    textAlign: "center",
    marginVertical: 16,
    marginHorizontal: 4,
  },
});

export default memo(FolderList);
