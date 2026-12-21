import { FAB_MARGIN } from "@/libs/fab_layout";
import type { IconName } from "@/libs/theme";
import { FAB } from "@rootnative/components/fab";
import { useTheme } from "@rootnative/core";
import { memo, useCallback, useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";

const SCRIM_OPACITY = 0.32;

export type SpeedDialAction = {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
};

type SpeedDialFabProps = {
  actions: SpeedDialAction[];
  /** Icon of the main button while the menu is closed. */
  icon: IconName;
  accessibilityLabel?: string;
};

/**
 * MD3 FAB menu: the FAB opens a column of labelled actions above it.
 *
 * Each action is an extended FAB, so the whole pill (label and icon) takes
 * the press. Plain views, not a portal, so the menu stays inside the screen
 * and below the tab bar. Memoized: as long as `actions` is stable it never
 * re-renders because of its parent.
 */
function SpeedDialFab({
  actions,
  icon,
  accessibilityLabel = "Open actions",
}: SpeedDialFabProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  // Android back button closes the menu first.
  useEffect(() => {
    if (!open) {
      return;
    }

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        setOpen(false);
        return true;
      },
    );

    return () => subscription.remove();
  }, [open]);

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  return (
    <>
      {open && (
        <Pressable
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.scrim, opacity: SCRIM_OPACITY },
          ]}
          onPress={close}
          // The FAB already closes the menu for a screen reader; a second
          // "Close actions" over the whole screen only gets in the way.
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        />
      )}

      <View pointerEvents="box-none" style={styles.container}>
        {open &&
          actions.map((action) => (
            <FAB
              key={action.key}
              variant="secondary"
              icon={action.icon}
              label={action.label}
              onPress={() => {
                close();
                action.onPress();
              }}
            />
          ))}

        <FAB
          icon={open ? "close" : icon}
          accessibilityLabel={open ? "Close actions" : accessibilityLabel}
          aria-expanded={open}
          onPress={toggle}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: FAB_MARGIN,
    right: FAB_MARGIN,
    alignItems: "flex-end",
    gap: 12,
  },
});

export default memo(SpeedDialFab);
