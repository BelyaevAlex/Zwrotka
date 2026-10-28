import { Banner } from "@bottlemap/ui-app";
import { useOnline } from "../hooks/useOnline";

/** Offline: cached map and statuses stay visible; reports are disabled (spec "Offline behaviour"). */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <Banner icon="wifiOff" tone="warning">
      Jesteś offline. Statusy mogą być nieaktualne, a zgłoszenia są wyłączone.
    </Banner>
  );
}
