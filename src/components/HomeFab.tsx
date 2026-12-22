import SpeedDialFab, { type SpeedDialAction } from "@/components/SpeedDialFab";
import type { CategoryNoun } from "@/libs/category_actions";
import { FAB_MARGIN } from "@/libs/fab_layout";
import type { HomeLayout } from "@/libs/home_layout";
import { useIsSelecting } from "@/libs/selection_store";
import { FAB } from "@rootnative/components/fab";
import { router } from "expo-router";
import { memo, useMemo } from "react";

function goToAddPassword() {
  router.push("/save-password");
}

type HomeFabProps = {
  layout: HomeLayout;
  noun: CategoryNoun;
  onCreateCategory: () => void;
};

/**
 * Home screen FAB.
 *
 * - grouped layout: FAB menu (New category / Add password)
 * - folders layout: a single "New folder" button (passwords are added from
 *   inside a folder)
 *
 * Memoized with stable props, so collapsing sections, searching or
 * selecting never re-renders it. Hidden while multi-selecting.
 */
function HomeFab({ layout, noun, onCreateCategory }: HomeFabProps) {
  const isSelectingNow = useIsSelecting();

  const actions = useMemo<SpeedDialAction[]>(
    () => [
      {
        key: "category",
        label: `New ${noun}`,
        icon: "folder-plus-outline",
        onPress: onCreateCategory,
      },
      {
        key: "password",
        label: "Add password",
        icon: "key-plus",
        onPress: goToAddPassword,
      },
    ],
    [noun, onCreateCategory],
  );

  if (isSelectingNow) {
    return null;
  }

  if (layout === "folders") {
    return (
      <FAB
        style={{ position: "absolute", bottom: FAB_MARGIN, right: FAB_MARGIN }}
        icon="folder-plus-outline"
        label={`New ${noun}`}
        onPress={onCreateCategory}
      />
    );
  }

  return (
    <SpeedDialFab
      actions={actions}
      icon="plus"
      accessibilityLabel="Add a password or category"
    />
  );
}

export default memo(HomeFab);
