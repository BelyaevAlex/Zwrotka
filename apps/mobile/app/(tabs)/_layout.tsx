import { TabBar, type TabBarItem } from "@bottlemap/ui-native";
import { router, Tabs } from "expo-router";
import React, { type ComponentProps } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type TabBarRenderProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ITEMS: TabBarItem[] = [
  { key: "index", label: "Mapa", icon: "map" },
  { key: "rewards", label: "Nagrody", icon: "gift" },
  { key: "history", label: "Historia", icon: "clock" },
  { key: "account", label: "Konto", icon: "user" },
];

function FloatingTabBar({ state, navigation }: TabBarRenderProps) {
  const insets = useSafeAreaInsets();
  const active = state.routes[state.index]?.name ?? "index";
  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      <TabBar
        items={ITEMS}
        activeKey={active}
        bottomInset={insets.bottom}
        onSelect={(key) => {
          const route = state.routes.find((r) => r.name === key);
          if (!route) return;
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (active !== key && !event.defaultPrevented) navigation.navigate(key);
        }}
        onSearch={() => router.push("/search")}
      />
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: "Mapa" }} />
      <Tabs.Screen name="rewards" options={{ title: "Nagrody" }} />
      <Tabs.Screen name="history" options={{ title: "Historia" }} />
      <Tabs.Screen name="account" options={{ title: "Konto" }} />
    </Tabs>
  );
}
