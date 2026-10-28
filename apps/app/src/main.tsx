import "@bottlemap/ui-app/styles.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { config } from "./config";

async function start() {
  // The demo API must replace fetch before the API client module captures it, so the app is
  // imported afterwards. In normal builds the demo code is never loaded (dynamic import).
  if (config.demo) (await import("./demo/server")).installDemoApi();
  const { App } = await import("./App");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
