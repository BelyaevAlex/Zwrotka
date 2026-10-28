import { TabBar, type TabItem } from "@bottlemap/ui-app";
import { Outlet, useLocation as useRouterLocation, useNavigate } from "react-router-dom";
import { AppLoading } from "./components/AppLoading";
import { OfflineBanner } from "./components/OfflineBanner";
import { OnboardingGate } from "./components/OnboardingGate";
import { navItemFor, Sidebar } from "./components/Sidebar";
import { useIsDesktop } from "./hooks/useMediaQuery";
import { UpdatePrompt } from "./pwa/UpdatePrompt";
import { usePreloadState } from "./startup";

type TabKey = "map" | "wallet" | "vouchers" | "reports" | "account";

const TABS: TabItem<TabKey>[] = [
  { key: "map", label: "Mapa", icon: "map" },
  { key: "wallet", label: "Portfel", icon: "wallet" },
  { key: "vouchers", label: "Bony", icon: "ticket" },
  { key: "reports", label: "Zgłoszenia", icon: "flag" },
  { key: "account", label: "Konto", icon: "user" },
];

const PATHS: Record<TabKey, string> = {
  map: "/mapa",
  wallet: "/portfel",
  vouchers: "/bony",
  reports: "/history",
  account: "/account",
};

export function tabForPath(pathname: string): TabKey | null {
  const entry = (Object.entries(PATHS) as [TabKey, string][]).find(([, p]) => p === pathname);
  return entry ? entry[0] : null;
}

/**
 * App frame. Phones and tablets (< 1024 px): screens full width with the tab bar on the tab
 * screens. Laptops: the Zwrotka sidebar on the left and the screen beside it.
 */
export function AppLayout() {
  const { pathname } = useRouterLocation();
  const navigate = useNavigate();
  const desktop = useIsDesktop();
  const active = tabForPath(pathname);
  // Entered from the landing page while preloading still runs: wait here, not screen by screen.
  const { ready } = usePreloadState();
  if (!ready) return <AppLoading />;
  // Keyed by section (not path), so moving between e.g. the map and a store keeps the screen
  // mounted while switching Mapa → Portfel fades the new section in.
  const section = navItemFor(pathname)?.to ?? pathname;
  const view = (
    <div key={section} className="route-view">
      <Outlet />
    </div>
  );
  const banners = (
    <div className="app-banners">
      <UpdatePrompt />
      <OfflineBanner />
    </div>
  );

  if (desktop) {
    return (
      <div className="app-shell app-shell--desktop">
        <Sidebar pathname={pathname} />
        <main className="app-main">
          {banners}
          {view}
        </main>
        <OnboardingGate />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {banners}
      {view}
      {active ? (
        <TabBar
          items={TABS}
          active={active}
          onSelect={(k) => navigate(PATHS[k])}
          onSearch={() => navigate("/search")}
        />
      ) : null}
      <OnboardingGate />
    </div>
  );
}
