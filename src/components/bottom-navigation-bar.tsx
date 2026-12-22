import { NavigationBar } from "@rootnative/components/navigation-bar";
import { useTheme, type IconRenderProps } from "@rootnative/core";
import { MotionConfig } from "@rootnative/inertia";
import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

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
  const { colors } = useTheme();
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
          color: color ?? colors.onSurfaceVariant,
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
    <MotionConfig transitions={indicatorTransitions} reducedMotion="user">
      <NavigationBar
        items={items}
        value={activeKey}
        onValueChange={selectTab}
        labelVisibility="always"
        insetBottom
      />
    </MotionConfig>
  );
}
