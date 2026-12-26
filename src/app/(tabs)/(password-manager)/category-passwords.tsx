import AddPasswordFab from "@/components/AddPasswordFab";
import EmptyState from "@/components/EmptyState";
import PasswordListAppBar, {
  listViewActions,
} from "@/components/PasswordListAppBar";
import PasswordListItem, { rowPosition } from "@/components/PasswordListItem";
import Screen from "@/components/Screen";
import {
  useCategoryRepository,
  usePasswordRepository,
} from "@/contexts/RepositoryContext";
import { decryptPasswordRow } from "@/features/vault/cipher";
import { useCategoryActions } from "@/libs/category_actions";
import { FAB_CLEARANCE } from "@/libs/fab_layout";
import {
  sortPasswords,
  toggleSortMode,
  useSortMode,
} from "@/libs/password_sort";
import { SAFE_AREA } from "@/libs/safe_area";
import {
  clearSelection,
  useSelectionBackHandler,
} from "@/libs/selection_store";
import { useScrolled } from "@/libs/use_scrolled";
import {
  UNCATEGORIZED_COLOR,
  UNCATEGORIZED_LABEL,
} from "@/repositories/CategoryRepository";
import type { AppBarAction } from "@rootnative/components/appbar";
import { useTheme } from "@rootnative/core";
import { FlashList } from "@shopify/flash-list";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";

/**
 * The passwords of ONE folder (flat, no nesting).
 * Route param `categoryId`: a category id, or "uncategorized".
 */
export default function CategoryPasswordsScreen() {
  const { categoryId: categoryIdParam } = useLocalSearchParams<{
    categoryId?: string;
  }>();

  const parsed = Number(categoryIdParam);
  const categoryId = Number.isInteger(parsed) && parsed > 0 ? parsed : null;

  const { colors } = useTheme();
  const [forceGrid, setForceGrid] = useState(false);
  const numColumns = forceGrid ? 2 : 1;
  const { scrolled, onScroll } = useScrolled();

  const passwordRepository = usePasswordRepository();
  const categoryRepository = useCategoryRepository();

  const sortMode = useSortMode();

  // `useLiveQuery` subscribes straight to the Drizzle query builder, so it
  // bypasses `PasswordRepository`'s own async methods (and the decryption
  // they do) entirely -- decrypt here instead.
  const { data: rawRows = [] } = useLiveQuery(
    passwordRepository.observeByCategory(categoryId),
    [categoryId],
  );

  const passwordList = useMemo(
    () => sortPasswords(rawRows.map(decryptPasswordRow), sortMode),
    [rawRows, sortMode],
  );

  const { data: categoryList = [] } = useLiveQuery(
    categoryRepository.observeAll(),
    [],
  );

  const { openActions, dialogElement } = useCategoryActions("folder");

  useFocusEffect(useCallback(() => clearSelection, []));
  useSelectionBackHandler();

  const title =
    categoryId === null
      ? UNCATEGORIZED_LABEL
      : (categoryList.find((category) => category.id === categoryId)?.name ??
        "Folder");

  const categoryColor =
    categoryId === null
      ? UNCATEGORIZED_COLOR
      : (categoryList.find((category) => category.id === categoryId)?.color ??
        UNCATEGORIZED_COLOR);

  const toggleGrid = useCallback(() => setForceGrid((g) => !g), []);

  const visibleIds = useMemo(
    () => passwordList.map((password) => password.id),
    [passwordList],
  );

  const actions: AppBarAction[] = [
    ...listViewActions({
      sortMode,
      onToggleSort: toggleSortMode,
      isGrid: numColumns === 2,
      onToggleGrid: toggleGrid,
    }),
    // Uncategorized has no actions: it can't be renamed or deleted.
    ...(categoryId === null
      ? []
      : [
          {
            icon: "dots-vertical",
            accessibilityLabel: "Folder actions",
            onPress: () =>
              openActions(
                { id: categoryId, name: title, color: categoryColor },
                () => router.back(),
              ),
          },
        ]),
  ];

  return (
    <Screen
      edges={SAFE_AREA.appBarEdges}
      style={{ backgroundColor: colors.surface }}
    >
      {/* The title is still set for the back button of the next screen. */}
      <Stack.Screen options={{ title }} />

      <PasswordListAppBar
        title={title}
        allIds={visibleIds}
        elevated={scrolled}
        actions={actions}
        onBack={router.back}
      />

      <FlashList
        data={passwordList}
        key={numColumns}
        numColumns={numColumns}
        keyExtractor={(item) => item.id.toString()}
        // The passwords load after mount; keep the list at its top.
        maintainVisibleContentPosition={{ disabled: true }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: numColumns === 2 ? 12 : 16,
          paddingTop: 8,
          paddingBottom: FAB_CLEARANCE,
        }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState
            icon="folder-open-outline"
            title="This folder is empty"
            message="Passwords you add to this folder will show up here."
            actionLabel="Add a password"
            onAction={() =>
              router.push({
                pathname: "/save-password",
                params:
                  categoryId === null
                    ? { lockCategory: "1" }
                    : { categoryId, lockCategory: "1" },
              })
            }
          />
        }
        renderItem={({ item, index }) =>
          numColumns === 2 ? (
            <View style={{ flex: 1, padding: 4 }}>
              <PasswordListItem item={item} compact />
            </View>
          ) : (
            <View style={{ paddingBottom: 2 }}>
              <PasswordListItem
                item={item}
                position={rowPosition(index, passwordList.length)}
              />
            </View>
          )
        }
      />

      <AddPasswordFab categoryId={categoryId} />

      {dialogElement}
    </Screen>
  );
}
