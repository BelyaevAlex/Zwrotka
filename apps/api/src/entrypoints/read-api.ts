import { buildApp } from "../app";
import { createRuntime } from "../runtime";
import { initTelemetry } from "../telemetry";

await initTelemetry("bottlemap-read-api");
const runtime = await createRuntime();
const app = await buildApp(runtime, "read");
app.addHook("onClose", () => runtime.close());
await app.listen({ host: "0.0.0.0", port: runtime.ctx.config.PORT });
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => void app.close());
