import CategorySection from "@/components/CategorySection";
import type { CategoryRef } from "@/libs/category_actions";
import type { CategoryGroup } from "@/libs/category_groups";
import { FAB_CLEARANCE } from "@/libs/fab_layout";
import { useTheme } from "@rootnative/core";
import type { ReactNode } from "react";
import { memo } from "react";
import {
  RefreshControl,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

type GroupedPasswordListProps = {
  groups: CategoryGroup[];
  numColumns: number;
  forceExpanded: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Shown instead of the list when there is nothing to show. */
  empty: ReactNode;
  onOpenActions: (category: CategoryRef) => void;
};

/**
 * Grouped layout: collapsible category sections.
 *
 * A plain ScrollView on purpose: sections change height when they expand /
 * collapse, which a recycling list (FlashList) handles badly. Collapsed
 * sections unmount their cards, and each card is memoized, so this stays
 * cheap for a normal password vault.
 */
function GroupedPasswordList({
  groups,
  numColumns,
  forceExpanded,
  refreshing,
  onRefresh,
  onScroll,
  empty,
  onOpenActions,
}: GroupedPasswordListProps) {
  const { colors } = useTheme();

  return (
    <ScrollView
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: FAB_CLEARANCE,
      }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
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
    >
      {groups.length === 0
        ? empty
        : groups.map((group) => (
            <CategorySection
              key={group.key}
              group={group}
              numColumns={numColumns}
              forceExpanded={forceExpanded}
              onOpenActions={onOpenActions}
            />
          ))}
    </ScrollView>
  );
}

export default memo(GroupedPasswordList);
