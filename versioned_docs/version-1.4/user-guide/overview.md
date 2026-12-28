---
keywords: [user guide, data ingestion, querying, flow computation, deployment, migration, protocols]
description: Entry point for running GreptimeDB — ingesting data, querying it, processing it, and operating a deployment.
---

# Guides

These guides cover working with GreptimeDB: getting data in, querying it, designing tables, processing it, and connecting other tools. For the data model and architecture behind these tasks, see [Concepts](./concepts/overview.md). To install GreptimeDB and run a first query, start with the [Quick Start](/getting-started/quick-start.md).

<AnchorAlias id="user-guide" />
<AnchorAlias id="accelerating-queries-with-indexes" />
<AnchorAlias id="process-and-describe-data" />

<AnchorAlias id="ingesting-data-based-on-your-use-case" />

<AnchorAlias id="for-observability-scenarios" />
<AnchorAlias id="for-iot-and-edge-computing-scenarios" />

## Ingest Data

[Ingest Data](./ingest-data/overview.md) maps each data source to the protocol it writes with and the guide that covers it. On most paths, tables and columns are created as data arrives; [SQL, Flink, and Spark](./ingest-data/overview.md#automatic-schema-generation) write into an existing table.

Logs and traces have their own guides, covering storage and querying beyond the write protocol:

- [Logs](./logs/overview.md) — parse and transform text logs with pipelines before they are stored.
- [Traces](./traces/overview.md) — store OTLP traces and query them with SQL or the Jaeger-compatible API.

<AnchorAlias id="querying-data-for-insights" />

<AnchorAlias id="sql-support" />
<AnchorAlias id="prometheus-query-language-promql" />

## Query Data

- [SQL](./query-data/sql.md) — queries across metrics, logs, and traces, including range queries, CTEs, joins, and views.
- [PromQL](./query-data/promql.md) — metric queries through the Prometheus HTTP API, or `TQL` inside SQL.
- [Jaeger API](./query-data/jaeger.md) — trace queries from Jaeger UI or Grafana.

[Time Zone](./timezone.md) describes how the session time zone affects ingestion and query results. The [query overview](./query-data/overview.md) compares the interfaces.

## Design and Manage Tables

Most ingestion protocols create tables and columns automatically. Use these guides to create tables yourself, or to change keys, indexes, and retention for your workload.

- [Table design](./deployments-administration/performance-tuning/design-table.md) — primary keys, indexes, append-only mode, and partitioning.
- [Data Index](./manage-data/data-index.md) — inverted, skipping, and full-text indexes, and when each one pays off.
- [Update, Delete, and TTL](./manage-data/overview.md) — updating by overwrite, deleting, and expiring data.

<AnchorAlias id="flow-computation" />

## Process and Model Data

- [Flow](./flow-computation/overview.md) — continuous aggregation from incoming rows into sink tables.
- [Semantic Layer](./semantic-layer/overview.md) — metadata recording what each table holds and which entities its rows describe.

<AnchorAlias id="migrating-to-greptimedb-from-other-databases" />
<AnchorAlias id="administering-and-deploying-greptimedb" />

## Deploy and Operate

- [Deploy & Operate](./deployments-administration/overview.md) — Kubernetes and bare-metal deployment, capacity planning, WAL modes, monitoring, disaster recovery, and Region operations.
- [Migrate to GreptimeDB](./migrate-to-greptimedb/overview.md) — protocol, query, dashboard, and historical-data changes when moving from Prometheus, Loki, Elasticsearch, InfluxDB, ClickHouse, MySQL, or PostgreSQL.

## Connect Other Tools

- [Grafana](./integrations/grafana.md) and [vmalert](./integrations/vmalert.md) — dashboards and alerting.
- [AI agents](../faq-and-others/vibecoding.md) and the [MCP Server](./integrations/mcp.md) — querying GreptimeDB from AI assistants.
- [Protocols](./protocols/overview.md) — the wire protocols GreptimeDB speaks, and the boundaries of each one.
- [Integrations](./integrations/overview.md) — Grafana, vmalert, Superset,
  Metabase, Flink, Spark, the MCP Server, and other tools that connect to
  GreptimeDB.
