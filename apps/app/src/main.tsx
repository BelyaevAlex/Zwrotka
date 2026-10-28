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

function hideSplash() {
  const splash = document.getElementById("splash");
  if (!splash) return;
  splash.classList.add("splash--hidden");
  setTimeout(() => splash.remove(), 400);
}

async function start() {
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
  const [{ App, createQueryClient }, { preloadApp }] = await Promise.all([
    import("./App"),
    import("./startup"),
  ]);
  const client = createQueryClient();
  // Load every screen and the main tabs' data before the first render (max ~8 s).
  await preloadApp(client, { onProgress: splashProgress });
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
