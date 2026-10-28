import "@bottlemap/ui-app/styles.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { config } from "./config";

async function start() {
  // The demo API must replace fetch before the API client module captures it, so the app is
  // imported afterwards. In normal builds the demo code is never loaded (dynamic import).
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
  const { App } = await import("./App");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
