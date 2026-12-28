---
keywords: [integrations, data ingestion, visualization, business intelligence, alerting, Grafana, Superset, Metabase, DBeaver, MCP, vmalert]
description: >-
  Overview of integrating GreptimeDB with tools for data ingestion, querying,
  visualization, alerting, business intelligence, and AI.
---

# Integrations

GreptimeDB works with common tools for data ingestion, querying, visualization,
and alerting.
Most tools connect through GreptimeDB's MySQL, PostgreSQL, gRPC, Prometheus,
OpenTelemetry, or InfluxDB line protocol endpoints.

## Collect and stream data

- [Prometheus](/user-guide/ingest-data/for-observability/prometheus.md), [OpenTelemetry Collector](/user-guide/ingest-data/for-observability/otel-collector.md), and [Grafana Alloy](/user-guide/ingest-data/for-observability/alloy.md)
- [Vector](/user-guide/ingest-data/for-observability/vector.md), [Fluent Bit](/user-guide/ingest-data/for-observability/fluent-bit.md), and [Telegraf](/user-guide/ingest-data/for-iot/influxdb-line-protocol.md#telegraf)
- [EMQX](/user-guide/ingest-data/for-iot/emqx.md) for MQTT messages
- [Kafka](./kafka.md), [Apache Flink](./flink.md), and [Apache Spark](./spark.md)

## Visualize and alert

- [Grafana](./grafana.md), [Perses](./perses.md), and [Coroot](./coroot.md) for observability dashboards
- [Superset](./superset.md), [Metabase](./metabase.md), and [Streamlit](./streamlit.md) for BI and data apps
- [vmalert](./vmalert.md) for alerting and recording rules

## Use with AI and developer tools

- [MCP Server](./mcp.md) for AI assistants
- [MindsDB](./mindsdb.md) for machine learning
- [DBeaver](./dbeaver.md) for browsing data and running SQL
