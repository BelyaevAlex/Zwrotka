import { Banner, Button } from "@bottlemap/ui-app";
import { useRegisterSW } from "virtual:pwa-register/react";

/**
 * `registerType: "prompt"`: a new service worker waits until the user accepts, so the app never
 * reloads in the middle of a report (spec pwa-client "Update prompt").
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Check for a new version every hour while the app stays open.
      if (registration) setInterval(() => void registration.update(), 60 * 60_000);
    },
  });

  if (!needRefresh) return null;
  return (
    <Banner
      icon="refresh"
      tone="accent"
      action={
        <div className="row">
          <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
            Później
          </Button>
          <Button size="sm" onClick={() => void updateServiceWorker(true)}>
            Odśwież
          </Button>
        </div>
      }
    >
      Nowa wersja — odśwież
    </Banner>
  );
}
