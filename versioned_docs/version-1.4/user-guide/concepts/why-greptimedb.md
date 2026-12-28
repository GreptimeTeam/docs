---
keywords: [open-source observability database, metrics, logs, traces, object storage, compute-storage separation]
description: Explains why teams evaluate GreptimeDB, how it handles metrics, logs, and traces, what each edition provides, and how to evaluate it with your own data.
---

# Why GreptimeDB

Teams usually evaluate a new observability backend when separate signal stores, storage expansion, or long-term analysis have become too expensive to operate. GreptimeDB stores and queries metrics, logs, and traces in one engine, on local disks or object storage.

## What GreptimeDB Is

GreptimeDB is an open-source observability database. It stores and queries metrics, logs, and traces with one engine and a shared SQL layer. It can run as a standalone process on local storage or as a distributed cluster backed by object storage.

GreptimeDB's storage, indexing, retention, and query paths are built for append-heavy, time-indexed data such as observability and IoT data. Keep records that need multi-row ACID transactions in an OLTP database, and use GreptimeDB alongside it through the MySQL or PostgreSQL protocol.

## What an Observability Database Is

An observability database stores and queries telemetry — metrics, logs, traces, and wide events — and uses the meaning of that data to decide how it is stored, indexed, queried, and scaled. In GreptimeDB:

- **One logical model and query engine.** Every signal is a table with [Tag, Timestamp, and Field](./data-model.md) columns. SQL queries any table, and PromQL runs on the same query engine.
- **Semantics kept from ingestion.** Semantics declared by the ingestion protocol, such as the metric type, unit, and temporality in OTLP, are stored as table options and exposed through the [semantic layer](./semantic-layer.md). The experimental [semantic graph](/user-guide/semantic-layer/semantic-graph.md) derives relationships, such as which services called each other and which Pod ran on which node, from the telemetry of the time window you query.
- **Physical design per signal.** Prometheus and OTLP metrics go to the Metric Engine, where logical metric tables share a physical table. OTLP traces go to an append-only table partitioned by `trace_id` with skipping indexes. Table options and ingestion hints override these defaults. The storage format does not affect the table schema: a metric has the same columns in Parquet and in the experimental [Narthex format](/user-guide/ingest-data/for-observability/prometheus.md#write-to-narthex), and the same SQL queries work on both.

For the reasoning behind the term and how it differs from observability platforms and general-purpose analytical databases, read [Observability Database: Should the Database Understand Telemetry?](https://greptime.com/blogs/2026-08-26-what-is-an-observability-database).

<AnchorAlias id="the-problem-three-systems-for-three-signals" />
<AnchorAlias id="unified-processing-for-observability-data" />

## Why One Engine for Three Signals

When metrics, logs, and traces live in separate databases, each store brings its own capacity model, lifecycle policy, query path, and failure modes. Correlation also depends on moving data between systems or coordinating several queries during an incident.

GreptimeDB uses the same engine and [Tag, Timestamp, and Field semantics](./data-model.md) across the three signal types. This gives teams:

- one storage and lifecycle-management system for metrics, logs, and traces;
- SQL across all signal tables and PromQL for metrics;
- [Flow](/user-guide/flow-computation/overview.md) for continuous aggregation and materialized derived data;
- SQL correlation through common identifiers when instrumentation records them.

Metrics, logs, and traces share the engine, storage, and query layers. Each signal keeps its own tables and schemas, and you can add the [wide-event model](./observability-2.md) where it helps.

<AnchorAlias id="one-columnar-engine-separate-tables" />

## One Engine, Separate Tables

Metric samples, log records, spans, and wide events have different access patterns and retention needs, so each workload uses tables suited to its data:

- metrics commonly use primary-key columns for labels and PromQL for queries;
- logs often use append-only tables and text or inverted indexes selected for the workload;
- traces retain trace and span identifiers and can be queried with SQL or the Jaeger-compatible API;
- wide events retain more context for retrospective analysis.

These tables can have different schemas, indexes, TTL settings, compaction options, and storage providers. See [Data Model](./data-model.md) and [Storage Location](./storage-location.md) for the underlying mechanisms.

## One System for Real-Time Monitoring and Historical Analysis

Incident response needs fast queries over recent data. Trend analysis, capacity work, and investigations may scan weeks or months. Splitting these workloads between a monitoring backend and an analytics database adds another ingestion path, another copy of the data, and another system to operate.

In distributed deployments backed by object storage, GreptimeDB handles both workloads with the same engine, storage system, and query layer. Recent data can be served from memory and local caches, while persistent data remains in object storage for longer-range queries. Historical analysis does not require a separate analytics database and data-copy pipeline.

![In a distributed deployment backed by object storage, real-time monitoring and historical analysis have different workload profiles but share GreptimeDB's engine, storage system, and query layer.](/shared-system-realtime-historical.svg)

<AnchorAlias id="cost-effective-with-object-storage" />
<AnchorAlias id="elastic-scaling-with-kubernetes" />

## Object Storage and Independent Scaling

When persistent files are tied to compute nodes, adding capacity can require moving data, rebalancing local disks, or provisioning storage and compute together. That makes a storage-heavy observability cluster harder to change as retention grows.

In distributed GreptimeDB deployments configured with shared object storage, persistent data files are kept in services such as Amazon S3, Google Cloud Storage, or Azure Blob Storage. Datanodes perform writes, compaction, and queries, while local disks can cache remote data. Compute and object-storage capacity can be adjusted separately without copying every persistent data file between Datanodes. See [Architecture](./architecture.md) and [Storage Location](./storage-location.md).

### How the storage cost adds up

GreptimeDB on object storage can cut storage cost by up to 50x, compared with keeping the raw, uncompressed data on block storage such as EBS:

| Factor | Basis | Reduction |
| --- | --- | --- |
| Object storage price | S3 Standard costs $0.023 per GB-month. EBS SSD volumes cost $0.08 (gp3) to $0.125 (io2) and are billed on provisioned capacity. | Up to 5x |
| Compression | Raw logs and metrics are stored in compressed columns, at about 1/10 of their size. | About 10x |
| Combined | 5 × 10 | Up to 50x |

Prices are the AWS list prices for US East (N. Virginia) in December 2026, for [S3](https://aws.amazon.com/s3/pricing/) and [EBS](https://aws.amazon.com/ebs/pricing/). The calculation covers data storage, not compute, cache disks, or object storage requests; for your own figure, use the price of your region and volume type and the [compression ratio of your data](#evaluate-with-your-own-data).

<AnchorAlias id="easy-to-integrate" />
<AnchorAlias id="flexible-architecture-from-edge-to-cloud" />

<AnchorAlias id="protocols-and-query-boundaries" />

## Protocols and Queries

Replacing collection agents, dashboards, and client code can cost more than deploying a new database. GreptimeDB therefore accepts data through several established protocols:

- Prometheus Remote Write for metrics;
- OpenTelemetry OTLP/HTTP for metrics, logs, and traces;
- Loki Push API for logs;
- Elasticsearch Bulk API for document ingestion;
- InfluxDB Line Protocol, MySQL, PostgreSQL, and the GreptimeDB gRPC and HTTP APIs.

Existing collectors connect by changing the write endpoint and, for some protocols, adding request headers. After ingestion, every signal can be queried with [SQL](/user-guide/query-data/sql.md). Metrics keep [PromQL](/user-guide/query-data/promql.md), and traces keep the [Jaeger-compatible query API](/user-guide/query-data/jaeger.md).

Log queries use SQL. LogQL and Elasticsearch Query DSL queries, and the dashboards and alerts built on them, must be rewritten before cutover. The [migration guides](/user-guide/migrate-to-greptimedb/overview.md) list the changes for each source system.

<AnchorAlias id="open-source-and-enterprise-scope" />

## Open-Source and Enterprise Editions

The open-source edition includes standalone and cluster deployment, object storage, SQL and PromQL, Flow, indexing, Region Failover, backup and restore, and the ingestion interfaces listed above.

GreptimeDB Enterprise adds read replicas, workload isolation through Datanode groups, automatic Region balancing and repartitioning, RBAC, LDAP and SSO, audit logging, and active-active failover. The [Enterprise overview](/enterprise/overview.md#compare-open-source-and-enterprise) compares the two editions by capability.

## Configuration Choices

You run one system and tune each workload separately:

- [Table design](/user-guide/deployments-administration/performance-tuning/design-table.md): choose schemas, primary keys, indexes, append-only behavior, and partitioning. Set retention with [TTL policies](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies) and tune [compaction](/user-guide/deployments-administration/manage-data/compaction.md) per table.
- [Capacity planning](/user-guide/deployments-administration/capacity-plan.md): size compute, memory, and local cache for the expected ingestion rate and mix of recent and historical queries. Use the [performance tuning guide](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md) to adjust cache and query behavior from runtime evidence.
- [Durability and recovery](/user-guide/deployments-administration/disaster-recovery/overview.md): select a [WAL mode](/user-guide/deployments-administration/wal/overview.md), metadata storage, object-storage policy, and backup and restore process that meet the deployment's RPO and RTO.
- [Region operations](/user-guide/deployments-administration/manage-data/overview.md): plan table sharding, manual Region migration, and failover for distributed deployments. Enterprise deployments can also use [Datanode groups](/enterprise/deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md) for workload isolation and [Region Balancer](/enterprise/autopilot/region-balancer.md) for automatic balancing.

<AnchorAlias id="high-performance" />

## What Production Users Report

- [OceanBase Cloud](https://greptime.com/blogs/2025-07-22-user-case-obcloud-log-management-greptimedb) runs 80+ GreptimeDB Enterprise clusters, the largest holding 50 TB. Together they store 300 TB of log and SQL audit data under a seven-day retention period and sustain around 1 GB/s of writes. Overall log storage cost fell by 60%+ after the move from Loki.
- [Poizon](https://greptime.com/blogs/2025-05-06-poizon-observability-greptimedb-monitoring-use-case) uses Flow to maintain 10-second, 1-minute, and 10-minute rollups from detailed events. Pre-aggregation reduced P99 query latency from seconds to milliseconds.

Benchmark results and their test conditions are listed in [Common Questions](./features-that-you-concern.md#how-is-greptimedbs-performance-compared-to-other-solutions). To size a deployment, [run your own data](#evaluate-with-your-own-data) through GreptimeDB.

## Agent-Driven Investigation

[Agent RCA Bench](https://rca-bench.greptime.com/) ran 504 end-to-end investigations — six models, 14 incidents, two repetitions — over three interfaces: the native Prometheus, Loki, and Tempo query APIs; read-only SQL and PromQL over GreptimeDB tables; and that same GreptimeDB surface plus the [semantic layer](./semantic-layer.md).

Measured against the three separate backends, the GreptimeDB interface produced:

- **40% fewer wrong diagnoses** — 38 wrong answers in 168 investigations against 63, or 130 correct root causes against 105.
- **48% fewer input tokens read** — 199.8 million against 381.8 million. All six models read fewer tokens, and five of six were more accurate.
- **About 45% lower cost to run** — USD 98–101 against USD 184–187 for the full set of investigations. Divided by the number of correct diagnoses, that is USD 0.76–0.77 against USD 1.75–1.78, about 57% lower.

The [report](https://github.com/GreptimeTeam/agent-rca-bench/blob/main/REPORT.md) publishes the protocol, the per-run artifacts, and the scope of each claim.

<AnchorAlias id="how-greptimedb-compares" />

## Compare Against Your Current Stack

The useful comparison is usually against the systems already carrying the workload: Prometheus, Mimir, or Thanos for metrics; Loki or Tempo for logs and traces; Elasticsearch; VictoriaMetrics; or ClickHouse and ClickStack.

The [GreptimeDB comparison hub](https://greptime.com/compare/) links to product-specific pages covering architecture, protocol and query differences, migration paths, and benchmark conditions. Start with the page for the system you run today.

## Evaluate with Your Own Data

Load a log sample whose raw size you know, compare that size with what GreptimeDB stores, and run the queries your team uses. The steps below work on a standalone instance started from the [Quick Start](/getting-started/quick-start.md).

1. Export a representative sample to `sample.ndjson`, one JSON object per line. The commands below expect the fields `ts` (Unix epoch in milliseconds), `service`, `level`, `message`, and `duration_ms`; change the names to match your data. Record the number of lines and bytes:

   ```shell
   wc -l -c sample.ndjson
   ```

2. Load the file. The built-in `greptime_identity` pipeline creates an append-only table from the JSON fields:

   ```shell
   curl -X POST \
     "http://localhost:4000/v1/ingest?db=public&table=eval_logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
     -H "Content-Type: application/x-ndjson" \
     --data-binary @sample.ndjson
   ```

   The default HTTP request limit is 64 MB. Split a larger sample and send the parts one by one.

3. Flush the table, then read its size in a MySQL client:

   ```sql
   ADMIN flush_table('eval_logs');

   SELECT
     sum(r.region_rows) AS row_count,
     sum(r.sst_size) AS sst_bytes,
     sum(r.index_size) AS index_bytes
   FROM information_schema.region_statistics r
   JOIN information_schema.tables t ON r.table_id = t.table_id
   WHERE t.table_schema = 'public' AND t.table_name = 'eval_logs';
   ```

   `row_count` should equal the line count from step 1. Divide the raw byte count by `sst_bytes` to get the compression ratio relative to NDJSON. To compare with your current system, use its disk usage for the same data.

   `index_bytes` is `0` here because the auto-created table has no indexes. To include them, create the table with your production [indexes](/user-guide/manage-data/data-index.md) before loading, and count `sst_bytes` and `index_bytes` together.

4. Run three typical queries: recent rows for one service, a keyword count, and an aggregation over time.

   ```sql
   SELECT ts, `level`, `message`
   FROM eval_logs
   WHERE service = 'checkout'
   ORDER BY ts DESC
   LIMIT 100;

   SELECT count(*)
   FROM eval_logs
   WHERE matches_term(`message`, 'timeout');

   SELECT
     date_bin('10 minutes'::INTERVAL, ts) AS time_window,
     service,
     count(*) AS row_count,
     approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms
   FROM eval_logs
   GROUP BY time_window, service
   ORDER BY time_window, service;
   ```

   Run each query several times, because later runs can be served from cache. Prefix a query with `EXPLAIN ANALYZE` to see the time spent in each operator.

5. Remove the sample:

   ```sql
   DROP TABLE eval_logs;
   ```

For metrics, add GreptimeDB as a second [Prometheus remote write](/user-guide/ingest-data/for-observability/prometheus.md) target and run the same PromQL queries on both systems. To size a cluster, see [Capacity Plan](/user-guide/deployments-administration/capacity-plan.md).

## Choose a Next Step

- Run the [Quick Start](/getting-started/quick-start.md) to test ingestion and queries locally.
- Review the [product comparisons](https://greptime.com/compare/) against your current stack.
- Use the [migration guides](/user-guide/migrate-to-greptimedb/overview.md) to check protocol, query, dashboard, and historical-data changes before a production cutover.
