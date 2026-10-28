import { Banner } from "@bottlemap/ui-app";
import { useStatusFeed } from "../api/statusFeed";
import { useOnline } from "../hooks/useOnline";

/** Offline: cached map and statuses stay visible, marked as possibly outdated (spec "Offline behaviour"). */
export function OfflineBanner() {
  const online = useOnline();
  const { stale } = useStatusFeed();
  if (online && !stale) return null;
  return (
    <Banner icon="wifiOff" tone="warning">
      {online
        ? "Statusy mogą być nieaktualne — ostatnia aktualizacja ponad 3 min temu."
        : "Jesteś offline. Statusy mogą być nieaktualne, a zgłoszenia są wyłączone."}
    </Banner>
  );
}
