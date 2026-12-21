import { FAB_MARGIN } from "@/libs/fab_layout";
import { useIsSelecting } from "@/libs/selection_store";
import { FAB } from "@rootnative/components/fab";
import { router } from "expo-router";
import { memo, useCallback } from "react";

/**
 * "Add password" FAB. `categoryId` (a number, or null for Uncategorized)
 * pre-selects that category and hides the Category field on the Add screen.
 * Hidden while multi-selecting.
 */
function AddPasswordFab({ categoryId }: { categoryId: number | null }) {
  const isSelectingNow = useIsSelecting();

  const handlePress = useCallback(() => {
    router.push({
      pathname: "/save-password",
      params:
        categoryId === null
          ? { lockCategory: "1" }
          : { categoryId, lockCategory: "1" },
    });
  }, [categoryId]);

  if (isSelectingNow) {
    return null;
  }

  return (
    <FAB
      style={{ position: "absolute", bottom: FAB_MARGIN, right: FAB_MARGIN }}
      icon="plus"
      accessibilityLabel="Add password"
      onPress={handlePress}
    />
  );
}

export default memo(AddPasswordFab);
