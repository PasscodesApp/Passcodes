import CategoryPickerSheet from "@/components/CategoryPickerSheet";
import { usePasswordRepository } from "@/contexts/RepositoryContext";
import { undoPlaceholder, useToast } from "@/features/toast";
import type { PasswordSortMode } from "@/libs/password_sort";
import {
  clearSelection,
  getSelectedIds,
  selectMany,
  useSelectionCount,
} from "@/libs/selection_store";
import { AppBar, type AppBarAction } from "@rootnative/components/appbar";
import { IconButton } from "@rootnative/components/icon-button";
import { memo, useState } from "react";
import { Alert } from "react-native";

function passwordsLabel(count: number) {
  return `${count} ${count === 1 ? "password" : "passwords"}`;
}

/** The sort and list/grid buttons shared by the home and folder screens. */
export function listViewActions({
  sortMode,
  onToggleSort,
  isGrid,
  onToggleGrid,
}: {
  sortMode: PasswordSortMode;
  onToggleSort: () => void;
  isGrid: boolean;
  onToggleGrid: () => void;
}): AppBarAction[] {
  const isModified = sortMode === "modified";

  return [
    {
      icon: isModified
        ? "sort-clock-descending-outline"
        : "sort-alphabetical-ascending",
      accessibilityLabel: isModified
        ? "Sorted by last modified. Switch to sort by name"
        : "Sorted by name. Switch to sort by last modified",
      tooltip: isModified ? "Sort by name" : "Sort by last modified",
      onPress: onToggleSort,
    },
    {
      icon: isGrid ? "view-agenda-outline" : "view-grid-outline",
      accessibilityLabel: isGrid ? "Show as list" : "Show as grid",
      onPress: onToggleGrid,
    },
  ];
}

type PasswordListAppBarProps = {
  title: string;
  /** The passwords on screen now: what "Select all" selects. */
  allIds: number[];
  actions?: AppBarAction[];
  /** Shows a back button. */
  onBack?: () => void;
  /** Content is scrolled under the bar. */
  elevated: boolean;
};

/**
 * Top app bar of a password list. While passwords are selected it turns into
 * the MD3 contextual bar: close, count, select all, move and delete.
 *
 * It subscribes to the selection store itself, so the screen does not
 * re-render when the selection changes.
 */
function PasswordListAppBar({
  title,
  allIds,
  actions = [],
  onBack,
  elevated,
}: PasswordListAppBarProps) {
  const passwordRepository = usePasswordRepository();
  const { showToast } = useToast();

  const count = useSelectionCount();
  const [isMoving, setIsMoving] = useState(false);

  async function handleMove(categoryId: number | null, name: string) {
    setIsMoving(false);

    const ids = getSelectedIds();

    try {
      await passwordRepository.moveToCategory(ids, categoryId);
      clearSelection();
      showToast(`Moved ${passwordsLabel(ids.length)} to ${name}`, "success", {
        onUndo: undoPlaceholder,
      });
    } catch (err) {
      console.error("Failed to move passwords:", err);
      showToast("Failed to move; please try again", "error");
    }
  }

  function handleDelete() {
    const ids = getSelectedIds();

    Alert.alert(
      `Delete ${passwordsLabel(ids.length)}?`,
      "They move to Recently Deleted (Settings), where you can restore or permanently delete them.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await passwordRepository.deleteMany(ids);
              clearSelection();
              showToast(
                `Moved ${passwordsLabel(ids.length)} to Recently Deleted`,
                "success",
                { onUndo: undoPlaceholder },
              );
            } catch (err) {
              console.error("Failed to delete passwords:", err);
              showToast("Failed to delete; please try again", "error");
            }
          },
        },
      ],
    );
  }

  if (count === 0) {
    return (
      <AppBar
        title={title}
        insetTop
        insetSides={false}
        elevated={elevated}
        actions={actions}
        {...(onBack ? { canGoBack: true, onBackPress: onBack } : {})}
      />
    );
  }

  return (
    <>
      <AppBar
        title={`${count} selected`}
        insetTop
        insetSides={false}
        elevated
        leading={
          <IconButton
            variant="standard"
            icon="close"
            accessibilityLabel="Cancel selection"
            onPress={clearSelection}
          />
        }
        actions={[
          {
            icon: "select-all",
            accessibilityLabel: "Select all",
            onPress: () => selectMany(allIds),
          },
          {
            icon: "folder-move-outline",
            accessibilityLabel: "Move selected",
            onPress: () => setIsMoving(true),
          },
          {
            icon: "delete-outline",
            accessibilityLabel: "Delete selected",
            onPress: handleDelete,
          },
        ]}
      />

      {isMoving && (
        <CategoryPickerSheet
          title="Move to"
          onSelect={handleMove}
          onClose={() => setIsMoving(false)}
        />
      )}
    </>
  );
}

export default memo(PasswordListAppBar);
