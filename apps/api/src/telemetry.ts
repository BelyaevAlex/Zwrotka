/**
 * OpenTelemetry and Sentry wiring (design D13). Both are no-ops unless configured through
 * OTEL_EXPORTER_OTLP_ENDPOINT / SENTRY_DSN. Call before creating the runtime.
 */
export async function initTelemetry(serviceName: string): Promise<void> {
  if (process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/node");
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV ?? "development",
      tracesSampleRate: 0.05,
      serverName: serviceName,
    });
  }
  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    const { NodeSDK } = await import("@opentelemetry/sdk-node");
    const { getNodeAutoInstrumentations } = await import("@opentelemetry/auto-instrumentations-node");
    const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-http");
    process.env.OTEL_SERVICE_NAME ??= serviceName;
    const sdk = new NodeSDK({
      traceExporter: new OTLPTraceExporter(),
      instrumentations: [
        getNodeAutoInstrumentations({ "@opentelemetry/instrumentation-fs": { enabled: false } }),
      ],
    });
    sdk.start();
    process.once("SIGTERM", () => void sdk.shutdown());
  }
}
