import "@bottlemap/ui-app/styles.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { config } from "./config";

/** Splash from index.html (change app-startup-preload): progress while preloading, then fade out. */
function splashProgress(done: number, total: number) {
  const el = document.getElementById("splash-progress");
  if (el) el.textContent = `Ładowanie… ${Math.round((done / Math.max(total, 1)) * 100)}%`;
}

/** The landing page lives at "/"; everything else is the app (change app-startup-preload). */
const isLanding = () => window.location.pathname === "/";

function hideSplash() {
  const splash = document.getElementById("splash");
  if (!splash) return;
  splash.classList.add("splash--hidden");
  setTimeout(() => splash.remove(), 400);
}

/**
 * A service worker registered by an earlier production build keeps serving its precache on the
 * same origin, where the dev server has no such files — the page then hangs on the splash. Dev
 * never installs a worker (`devOptions.enabled: false`), so any worker found here is stale.
 */
async function dropStaleServiceWorker() {
  if (!import.meta.env.DEV || !("serviceWorker" in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
  await Promise.all(registrations.map((r) => r.unregister().catch(() => false)));
}

async function start() {
  // Tells the index.html watchdog that the bundle is running.
  (window as unknown as { __bmStarted?: boolean }).__bmStarted = true;
  await dropStaleServiceWorker();
  // The demo API must replace fetch before the API client module captures it, so everything that
  // talks to the API is imported afterwards. In normal builds the demo code is never loaded.
  if (config.demo) {
    const { installDemoApi } = await import("./demo/server");
    let stores;
    if (config.demoSource === "osm") {
      // Real machines from an OpenStreetMap snapshot (© OpenStreetMap contributors, ODbL).
      const { storesFromOsm } = await import("./demo/data");
      const snapshot = (await (await fetch("/data/osm-return-machines-pl.json")).json()) as {
        elements: import("./demo/data").OsmElement[];
      };
      stores = storesFromOsm(snapshot.elements);
    }
    installDemoApi(stores);
  }
  const [{ App, createQueryClient }, { startPreload }] = await Promise.all([
    import("./App"),
    import("./startup"),
  ]);
  const client = createQueryClient();
  // Load every screen and the main tabs' data (max ~8 s). App screens wait for it behind the
  // splash; the landing page ("/") renders at once and lets it run in the background.
  const preload = startPreload(client, { onProgress: splashProgress });
  if (!isLanding()) await preload;
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App client={client} />
    </StrictMode>,
  );
  requestAnimationFrame(() => requestAnimationFrame(hideSplash));
}

void start().catch((err) => {
  console.error(err);
  hideSplash();
});
