---
keywords: [data ingestion, ingestion protocols, automatic schema generation, observability, IoT]
description: Maps each data source to the protocol it writes with and the guide that covers it, and explains automatic schema generation.
---

# Ingest Data

GreptimeDB accepts data through established observability and database protocols, so most sources write to it without a custom client. This page maps each source to the protocol it writes with and the guide that covers it.

<AnchorAlias id="recommended-data-ingestion-methods" />

## Choose an Ingestion Path

| Data comes from | Writes with | Guide |
| --- | --- | --- |
| OpenTelemetry SDK | OTLP/HTTP | [OpenTelemetry Protocol (OTLP)](./for-observability/opentelemetry.md) |
| OpenTelemetry Collector | OTLP/HTTP exporter | [OTel Collector](./for-observability/otel-collector.md) |
| Prometheus | Remote Write | [Prometheus](./for-observability/prometheus.md) |
| Grafana Alloy | Remote Write, OTLP, or Loki | [Grafana Alloy](./for-observability/alloy.md) |
| Loki clients | Loki Push API | [Loki](./for-observability/loki.md) |
| Elasticsearch clients | Bulk API | [Elasticsearch](./for-observability/elasticsearch.md) |
| Splunk shippers | HTTP Event Collector (HEC) | [Splunk](./for-observability/splunk.md) |
| Vector | `greptimedb_metrics` or `greptimedb_logs` sink | [Vector](./for-observability/vector.md) |
| Fluent Bit | HTTP output for logs, OpenTelemetry output for all three signals | [Fluent Bit](./for-observability/fluent-bit.md) |
| Kafka topics | GreptimeDB sink connector for Kafka Connect | [Kafka Connect](/user-guide/integrations/kafka.md) |
| Kafka topics | Vector as the transport | [Kafka](./for-observability/kafka.md) |
| Telegraf or InfluxDB clients | InfluxDB line protocol | [InfluxDB Line Protocol](./for-iot/influxdb-line-protocol.md) |
| OpenTSDB clients | `/v1/opentsdb/api/put` | [OpenTSDB](./for-iot/opentsdb.md) |
| MQTT devices | EMQX data integration | [EMQX](./for-iot/emqx.md) |
| Your own application | gRPC SDK | [gRPC SDKs](./for-iot/grpc-sdks/overview.md) |
| Existing SQL tooling | MySQL or PostgreSQL protocol | [SQL](./for-iot/sql.md) |
| Flink jobs | Flink SQL, the Table API, or the DataStream API | [Apache Flink](/user-guide/integrations/flink.md) |
| Spark jobs | Batch DataFrames or Structured Streaming micro-batches | [Apache Spark](/user-guide/integrations/spark.md) |

The same guides are also grouped by scenario, in [observability sources](./for-observability/overview.md) and [IoT sources](./for-iot/overview.md).

Text logs and traces need more than a write protocol. See [Logs](/user-guide/logs/overview.md) for parsing and transforming logs with pipelines, and [Traces](/user-guide/traces/overview.md) for storing and querying OTLP traces.

## Automatic Schema Generation

GreptimeDB creates tables and adds columns as data arrives through Remote Write, OTLP, Loki, Elasticsearch, Splunk, InfluxDB line protocol, OpenTSDB, and the regular and streaming writes of the gRPC SDKs. The target database must already exist.

Create the table first when you write with:

- [SQL](./for-iot/sql.md) `INSERT`
- [PostgreSQL `COPY FROM STDIN`](/user-guide/protocols/postgresql-copy-in.md) in the `csv`, `jsonl`, or `arrow` format
- gRPC [Bulk Write](/user-guide/protocols/grpc.md#bulk-write-schema-updates)
- [Apache Flink](/user-guide/integrations/flink.md) or [Apache Spark](/user-guide/integrations/spark.md)

## Next Steps

- [Write Semantics](./write-semantics.md) — what a successful write means, and which requests can be resent safely.
- [Query Data](/user-guide/query-data/overview.md) — SQL, PromQL, and the Jaeger-compatible API.
- [Update, Delete, and TTL](/user-guide/manage-data/overview.md) — updating by overwrite, deleting, and expiring data.
