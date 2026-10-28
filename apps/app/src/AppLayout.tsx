import { TabBar, type TabItem } from "@bottlemap/ui-app";
import { Outlet, useLocation as useRouterLocation, useNavigate } from "react-router-dom";
import { OfflineBanner } from "./components/OfflineBanner";
import { UpdatePrompt } from "./pwa/UpdatePrompt";

type TabKey = "map" | "vouchers" | "rewards" | "history" | "account";

const TABS: TabItem<TabKey>[] = [
  { key: "map", label: "Mapa", icon: "map" },
  { key: "vouchers", label: "Bony", icon: "ticket" },
  { key: "rewards", label: "Nagrody", icon: "gift" },
  { key: "history", label: "Historia", icon: "clock" },
  { key: "account", label: "Konto", icon: "user" },
];

const PATHS: Record<TabKey, string> = {
  map: "/mapa",
  vouchers: "/bony",
  rewards: "/rewards",
  history: "/history",
  account: "/account",
};

export function tabForPath(pathname: string): TabKey | null {
  const entry = (Object.entries(PATHS) as [TabKey, string][]).find(([, p]) => p === pathname);
  if (entry) return entry[0];
  // A single bon and the "new bon" form stay inside the Bony tab.
  if (pathname.startsWith("/bony/")) return "vouchers";
  return null;
}

/** App frame: banners on top, tab bar on the five tab screens. */
export function AppLayout() {
  const { pathname } = useRouterLocation();
  const navigate = useNavigate();
  const active = tabForPath(pathname);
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
