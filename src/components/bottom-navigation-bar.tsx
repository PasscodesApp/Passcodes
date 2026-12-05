import { NavigationBar } from "@rootnative/components/navigation-bar";
import { ThemeProvider, type IconRenderProps } from "@rootnative/core";
import { createMaterialTheme } from "@rootnative/core/create-theme";
import { MotionConfig } from "@rootnative/inertia";
import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const { lightTheme: light, darkTheme: dark } = createMaterialTheme("#34597f");
const theme = { light, dark };
const indicatorTransitions = {
  "spring-default-effects": { type: "timing", duration: 90 },
  "spring-fast-spatial": { type: "timing", duration: 120 },
} as const;

export function BottomNavigationBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: TabBarProps) {
  const activeKey = state.routes[state.index]?.key;
  if (!activeKey) return null;

  const items = state.routes.map((route) => {
    const options = descriptors[route.key]?.options;
    const focused = route.key === activeKey;
    return {
      value: route.key,
      label: options?.title ?? route.name,
      icon: ({ color, size }: IconRenderProps) =>
        options?.tabBarIcon?.({
          color: color ?? light.colors.onSurfaceVariant,
          size,
          focused,
        }) ?? null,
    };
  });

  function selectTab(key: string) {
    const event = emitter.emit({
      type: "tabPress",
      target: key,
      canPreventDefault: true,
    });
    if (key !== activeKey && !event.defaultPrevented) {
      navigateToTab(key);
    }
  }

  return (
    <ThemeProvider theme={theme}>
      <MotionConfig transitions={indicatorTransitions} reducedMotion="user">
        <NavigationBar
          items={items}
          value={activeKey}
          onValueChange={selectTab}
          labelVisibility="always"
          insetBottom
        />
      </MotionConfig>
    </ThemeProvider>
  );
}
