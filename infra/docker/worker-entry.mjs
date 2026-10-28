/* global process, URL */
// Worker container entrypoint.
// Cloud Run services must listen on $PORT, but apps/worker has no HTTP server, so this wrapper
// serves /healthz and then starts the worker (TypeScript, loaded through `node --import tsx`).
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 8080);
const startedAt = new Date().toISOString();

const server = createServer((req, res) => {
  const ok = req.url === "/healthz";
  res.writeHead(ok ? 200 : 404, { "content-type": "application/json" });
  res.end(JSON.stringify(ok ? { ok: true, role: "worker", startedAt } : { ok: false }));
});
server.listen(port, "0.0.0.0");
process.once("SIGTERM", () => server.close());

// A failure inside the worker rejects this import and exits the process, so Cloud Run restarts it.
await import(new URL("../../apps/worker/src/main.ts", import.meta.url).href);
