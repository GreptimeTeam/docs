---
keywords: [trace, distributed tracing, opentelemetry, jaeger, wide events, observability]
description: Introducing GreptimeDB's built-in support for managing tracing data at scale
---

# Traces

GreptimeDB ingests OpenTelemetry traces over OTLP/HTTP and queries them with SQL or the Jaeger query API. Traces share the engine with metrics and logs, so one SQL query can join them.

- [Ingestion and Query](./read-write.md)
- [Trace Data Modeling in GreptimeDB](./data-model.md)
- [Extending Trace Data](./extend-trace.md)

## Query Traces

- [GreptimeDB Dashboard](/getting-started/installation/greptimedb-dashboard.md#traces-query): Search traces and inspect span records in the built-in Dashboard using a builder or code editor.
- [Ingestion and Query](./read-write.md#query): Jaeger-compatible API and SQL query interfaces.

