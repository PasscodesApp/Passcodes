import { BottomNavigationBar } from "@/components/bottom-navigation-bar";
import FontAwesome6 from "@react-native-vector-icons/fontawesome6/static";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();

  return (
    <Tabs
      tabBar={(props) => <BottomNavigationBar {...props} />}
      screenOptions={{
        headerShown: false,
        headerTitleAlign: "center",
        tabBarStyle: { height: 80 + bottom },
      }}
    >
      <Tabs.Screen
        name="(password-manager)"
        options={{
          title: "Passcodes",
          tabBarIcon: ({ color, size }) => (
            <FontAwesome6
              name="house-user"
              size={size}
              color={color}
              iconStyle="solid"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="(settings)"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size }) => (
            <FontAwesome6
              name="gear"
              size={size}
              color={color}
              iconStyle="solid"
            />
          ),
        }}
      />
    </Tabs>
  );
}
