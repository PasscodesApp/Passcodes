import { BottomNavigationBar } from "@/components/bottom-navigation-bar";
import type { IconName } from "@/libs/theme";
import { Icon } from "@rootnative/components/icon";
import { useShouldReduceMotion } from "@rootnative/inertia";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** MD3 pairs an outlined resting icon with its filled form while active. */
function tabIcon(icon: IconName, selectedIcon: IconName) {
  return function TabIcon({
    color,
    size,
    focused,
  }: {
    color: ColorValue;
    size: number;
    focused: boolean;
  }) {
    return (
      <Icon
        source={focused ? selectedIcon : icon}
        size={size}
        {...(typeof color === "string" ? { color } : {})}
      />
    );
  };
}

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  const reduceMotion = useShouldReduceMotion();

  return (
    <Tabs
      tabBar={(props) => <BottomNavigationBar {...props} />}
      screenOptions={{
        headerShown: false,
        headerTitleAlign: "center",
        animation: reduceMotion ? "none" : "shift",
        tabBarStyle: { height: 80 + bottom },
      }}
    >
      <Tabs.Screen
        name="(password-manager)"
        options={{
          title: "Passcodes",
          tabBarIcon: tabIcon("shield-key-outline", "shield-key"),
        }}
      />
      <Tabs.Screen
        name="(settings)"
        options={{
          title: "Settings",
          tabBarIcon: tabIcon("cog-outline", "cog"),
        }}
      />
    </Tabs>
  );
}
