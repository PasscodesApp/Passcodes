import EmptyState from "@/components/EmptyState";
import FolderList from "@/components/FolderList";
import GroupedPasswordList from "@/components/GroupedPasswordList";
import HomeFab from "@/components/HomeFab";
import PasswordListAppBar, {
  listViewActions,
} from "@/components/PasswordListAppBar";
import Screen from "@/components/Screen";
import { useCategoryActions, type CategoryNoun } from "@/libs/category_actions";
import { UNCATEGORIZED_KEY, useCategoryGroups } from "@/libs/category_groups";
import { useHomeLayout } from "@/libs/home_layout";
import { toggleSortMode, useSortMode } from "@/libs/password_sort";
import { SAFE_AREA } from "@/libs/safe_area";
import {
  clearSelection,
  useSelectionBackHandler,
} from "@/libs/selection_store";
import { useScrolled } from "@/libs/use_scrolled";
import { SearchBar } from "@rootnative/components/search-bar";
import { useTheme } from "@rootnative/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet } from "react-native";

export default function LoadPasswordScreen() {
  const { colors } = useTheme();
  const layout = useHomeLayout();
  const noun: CategoryNoun = layout === "folders" ? "folder" : "category";

  const [forceGrid, setForceGrid] = useState(false);
  const numColumns = forceGrid ? 2 : 1;

  const [searchQuery, setSearchQuery] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const sortMode = useSortMode();
  const { scrolled, onScroll } = useScrolled();

  const query = searchQuery.trim().toLowerCase();
  const isSearching = query !== "";

  // Search finds passwords, so while searching always show the matches.
  const showFolders = layout === "folders" && !isSearching;

  const { groups, folders, visibleIds, hasCategories } = useCategoryGroups(
    query,
    refreshKey,
    sortMode,
  );

  const { openCreate, openActions, dialogElement } = useCategoryActions(noun);

  // Leaving the screen ends multi-select; Android back leaves it first.
  useFocusEffect(useCallback(() => clearSelection, []));
  useSelectionBackHandler();

  const toggleGrid = useCallback(() => setForceGrid((g) => !g), []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    setRefreshing(false);
  }, []);

  const onOpenFolder = useCallback((categoryId: number | null) => {
    router.push({
      pathname: "/category-passwords",
      params: {
        categoryId: categoryId === null ? UNCATEGORIZED_KEY : categoryId,
      },
    });
  }, []);

  return (
    <Screen
      edges={SAFE_AREA.appBarEdges}
      style={{ backgroundColor: colors.surface }}
    >
      <PasswordListAppBar
        title="Password Manager"
        allIds={visibleIds}
        elevated={scrolled}
        // Folders have no list/grid switch or sort order: they show folder
        // tiles, not individual passwords.
        actions={
          showFolders
            ? []
            : listViewActions({
                sortMode,
                onToggleSort: toggleSortMode,
                isGrid: numColumns === 2,
                onToggleGrid: toggleGrid,
              })
        }
      />

      <SearchBar
        placeholder="Search passwords"
        value={searchQuery}
        onChangeText={setSearchQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={styles.search}
      />

      {showFolders ? (
        <FolderList
          folders={folders}
          hasCategories={hasCategories}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onScroll={onScroll}
          onOpenFolder={onOpenFolder}
          onOpenActions={openActions}
        />
      ) : (
        <GroupedPasswordList
          groups={groups}
          numColumns={numColumns}
          forceExpanded={isSearching}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onScroll={onScroll}
          empty={
            isSearching ? (
              <EmptyState
                icon="magnify"
                title="No matches"
                message="Nothing matches your search. Try a different name, username or website."
              />
            ) : (
              <EmptyState
                icon="shield-key-outline"
                title="Your vault is empty"
                message="Save your first password and it will be kept safely on this device."
                actionLabel="Add a password"
                onAction={() => router.push("/save-password")}
              />
            )
          }
          onOpenActions={openActions}
        />
      )}

      <HomeFab layout={layout} noun={noun} onCreateCategory={openCreate} />

      {dialogElement}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
});
