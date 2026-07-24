import "dotenv/config";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { LangfuseSpanProcessor } from "@langfuse/otel";

const processors = [
  new BatchSpanProcessor(
    new OTLPTraceExporter({
      url:
        process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
        "http://127.0.0.1:4318/v1/traces",
    }),
  ),
];

if (process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY) {
  processors.push(
    new LangfuseSpanProcessor({
      publicKey: process.env.LANGFUSE_PUBLIC_KEY,
      secretKey: process.env.LANGFUSE_SECRET_KEY,
      baseUrl: process.env.LANGFUSE_BASE_URL || "http://127.0.0.1:3100",
      environment: process.env.LANGFUSE_TRACING_ENVIRONMENT || "lab",
    }) as unknown as BatchSpanProcessor,
  );
}

export const telemetrySdk = new NodeSDK({ spanProcessors: processors });
telemetrySdk.start();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void telemetrySdk.shutdown().finally(() => process.exit(0));
  });
}
