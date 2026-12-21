import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons/static";
import type { IconResolver, MaterialTheme } from "@rootnative/core";
import { createMaterialTheme } from "@rootnative/core/create-theme";
import { DarkTheme, DefaultTheme } from "expo-router";
import type { ComponentProps } from "react";

/**
 * THE one place for app colours. Root Native, the navigation container and
 * the remaining react-native-paper screens all read this palette, so the
 * whole app shows one colour set while screens move off Paper.
 */
export const SEED_COLOR = "#34597f";

const { lightTheme, darkTheme } = createMaterialTheme(SEED_COLOR);

export const appThemes = { light: lightTheme, dark: darkTheme };

export type IconName = ComponentProps<typeof MaterialDesignIcons>["name"];

/**
 * Root Native renders string icon names through this resolver.
 *
 * The static export, not `mdiResolver` from `@rootnative/components/mdi`:
 * the font is bundled by the config plugin, so icons draw on the first frame
 * of a cold start instead of after an async font load.
 */
export const iconResolver: IconResolver = (name, { size, color }) => (
  <MaterialDesignIcons name={name as IconName} size={size} color={color} />
);

function navigationTheme(base: typeof DefaultTheme, theme: MaterialTheme) {
  const { colors } = theme;

  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.onSurface,
      border: colors.outlineVariant,
      notification: colors.error,
    },
  };
}

export const navigationThemes = {
  light: navigationTheme(DefaultTheme, lightTheme),
  dark: navigationTheme(DarkTheme, darkTheme),
};

function paperTheme(theme: MaterialTheme, dark: boolean) {
  const { colors } = theme;

  return {
    dark,
    colors: {
      ...colors,
      // Paper draws its tonal elevation from these. MD3 now maps elevation
      // to the surface container roles, so take them from the same palette.
      elevation: {
        level0: "transparent",
        level1: colors.surfaceContainerLow,
        level2: colors.surfaceContainer,
        level3: colors.surfaceContainerHigh,
        level4: colors.surfaceContainerHigh,
        level5: colors.surfaceContainerHighest,
      },
    },
  };
}

/** Remove together with react-native-paper. */
export const paperThemes = {
  light: paperTheme(lightTheme, false),
  dark: paperTheme(darkTheme, true),
};
