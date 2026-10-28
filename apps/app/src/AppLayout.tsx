import { TabBar, type TabItem } from "@bottlemap/ui-app";
import { Outlet, useLocation as useRouterLocation, useNavigate } from "react-router-dom";
import { AppLoading } from "./components/AppLoading";
import { OfflineBanner } from "./components/OfflineBanner";
import { UpdatePrompt } from "./pwa/UpdatePrompt";
import { usePreloadState } from "./startup";

type TabKey = "map" | "rewards" | "history" | "account";

const TABS: TabItem<TabKey>[] = [
  { key: "map", label: "Mapa", icon: "map" },
  { key: "rewards", label: "Nagrody", icon: "gift" },
  { key: "history", label: "Historia", icon: "clock" },
  { key: "account", label: "Konto", icon: "user" },
];

const PATHS: Record<TabKey, string> = {
  map: "/mapa",
  rewards: "/rewards",
  history: "/history",
  account: "/account",
};

export function tabForPath(pathname: string): TabKey | null {
  const entry = (Object.entries(PATHS) as [TabKey, string][]).find(([, p]) => p === pathname);
  return entry ? entry[0] : null;
}

/** App frame: banners on top, tab bar on the four tab screens. */
export function AppLayout() {
  const { pathname } = useRouterLocation();
  const navigate = useNavigate();
  const active = tabForPath(pathname);
  // Entered from the landing page while preloading still runs: wait here, not screen by screen.
  const { ready } = usePreloadState();
  if (!ready) return <AppLoading />;
  return (
    <div className="app-shell">
      <div className="app-banners">
        <UpdatePrompt />
        <OfflineBanner />
      </div>
      <Outlet />
      {active ? (
        <TabBar
          items={TABS}
          active={active}
          onSelect={(k) => navigate(PATHS[k])}
          onSearch={() => navigate("/search")}
        />
      ) : null}
    </div>
  );
}
