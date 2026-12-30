---
title: "GreptimeDB FAQ"
keywords: [FAQ, frequently asked questions, troubleshooting, deployment, migration, data model, integration]
description: Frequently Asked Questions about GreptimeDB — covering data model, integration, deployment, operations, and versioning.
---

# Frequently Asked Questions

:::tip Looking for introductory information?
- What is GreptimeDB / Use cases → [Why GreptimeDB](/user-guide/concepts/why-greptimedb.md)
- Performance benchmarks → [Common Questions](/user-guide/concepts/features-that-you-concern.md#how-is-greptimedbs-performance-compared-to-other-solutions)
- Metrics, logs, and traces → [Common Questions](/user-guide/concepts/features-that-you-concern.md#how-does-greptimedb-handle-metrics-logs-and-traces)
- High cardinality → [Common Questions](/user-guide/concepts/features-that-you-concern.md#how-does-greptimedb-address-the-high-cardinality-issue)
- Data model → [Data Model](/user-guide/concepts/data-model.md)
:::

## General

<AnchorAlias id="what-are-greptimedbs-design-trade-offs" />

### What workloads is GreptimeDB designed for?

GreptimeDB is designed for time-indexed data that is written continuously and queried by time:

- metrics, logs, traces, and wide events, in place of separate stores for each signal;
- IoT and edge telemetry;
- long-term retention on object storage, with real-time monitoring and historical analysis in one system.

Two operations work differently from an OLTP database:

- Updates are writes: insert a row with the same primary key and timestamp. See [Update Data](/user-guide/manage-data/overview.md#update-data).
- Data expires through [TTL](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies). `DELETE` handles occasional corrections.

Keep business records that need multi-row transactions in your OLTP database, and use GreptimeDB alongside it.

### Where can I find ready-to-run demos?

To try GreptimeDB in the browser, open the [live demo](https://live.greptime.cloud/). It receives metrics, logs, and traces continuously, and you can query them from the built-in dashboard without installation or sign-up.

To run a demo locally, use the [demo-scene](https://github.com/GreptimeTeam/demo-scene) repository. It has end-to-end examples for metrics, logs, IoT, and other use cases that run with Docker Compose.

### How is GreptimeDB's performance compared to other solutions?

In production, [OceanBase Cloud](https://greptime.com/blogs/2025-07-22-user-case-obcloud-log-management-greptimedb) sustains about 1 GB/s of writes, keeps 300 TB of logs and audit data, and cut log storage cost by 60%+ after moving from Loki. [Poizon](https://greptime.com/blogs/2025-05-06-poizon-observability-greptimedb-monitoring-use-case) reduced P99 query latency from seconds to milliseconds with Flow pre-aggregation.

In published benchmarks, GreptimeDB writes 2.2 times as fast as [TimescaleDB](https://greptime.com/blogs/2025-12-09-greptimedb-vs-timescaledb-benchmark) and uses 1.1 GB of storage against 20 GB. It stores 83 GB of raw logs in 3.03 GB, against 6.59 GB in [Loki](https://greptime.com/blogs/2025-08-07-beyond-loki-greptimedb-log-scenario-performance-report). Results against InfluxDB, Mimir, ClickHouse, Elasticsearch, and SQLite are in [Common Questions](/user-guide/concepts/features-that-you-concern.md#how-is-greptimedbs-performance-compared-to-other-solutions).

<AnchorAlias id="whats-the-difference-between-greptimedb-and-influxdb" />

### How does GreptimeDB compare with other products?

GreptimeDB stores metrics, logs, and traces in one engine, queries them with SQL and PromQL, and separates compute from object storage. Its distributed cluster is open source.

The comparison pages cover architecture, features, and migration for the system you run today:

- Metrics: [Prometheus](https://greptime.com/compare/prometheus), [VictoriaMetrics](https://greptime.com/compare/victoria-stack), [InfluxDB](https://greptime.com/compare/influxdb)
- Logs: [Loki](https://greptime.com/compare/loki), [Elasticsearch](https://greptime.com/compare/elasticsearch)
- Traces: [Grafana Tempo](https://greptime.com/compare/grafana-tempo)
- Analytical databases: [ClickHouse](https://greptime.com/compare/clickhouse)

For other products, see [all comparisons](https://greptime.com/compare/). To switch from one of them, see [How can I migrate from other databases?](#how-can-i-migrate-from-other-databases)

## Data Model & Schema

### What's the difference between Tag and Field columns?

- **Tag** columns identify a time series, or group related records such as the logs of one service. They form the `PRIMARY KEY` and set the sort order of the data, so filters on leading primary key columns read less data.
- **Field** columns hold the measured values or attributes.

In a `system_metrics` table, `host` and `idc` are Tags, `cpu_util` and `memory_util` are Fields, and `ts` is the time index that every table has. You can add an [index](/user-guide/manage-data/data-index.md) to both kinds of columns. See [Data Model](/user-guide/concepts/data-model.md) and the [Schema Design Guide](/user-guide/deployments-administration/performance-tuning/design-table.md).

### Does GreptimeDB support schemaless data ingestion?

Yes. With gRPC Unary and Stream writes, InfluxDB Line Protocol, OpenTSDB, Prometheus Remote Write, OpenTelemetry, Loki, Splunk HEC, and the Elasticsearch Bulk API, GreptimeDB creates tables and columns on first write. gRPC Bulk writes need an existing table. See [Automatic Schema Generation](/user-guide/ingest-data/overview.md#automatic-schema-generation).

### How do I set default table options (TTL, append mode, etc.) for auto-created tables?

Set them at one of three levels:

- **Per request**: send the `x-greptime-hints` header, for example `x-greptime-hints: ttl=7d, append_mode=true`. The options apply when the write creates the table. See [HTTP Hints](/user-guide/protocols/http.md#hints).
- **Per database**: tables in the database use its `ttl` and `compaction.*` settings unless they have their own.

  ```sql
  CREATE DATABASE my_db WITH (ttl = '7d');
  ```

  Changes to these settings also apply to existing tables. See [CREATE DATABASE](/reference/sql/create.md#create-database).
- **Per table**: change `ttl`, `append_mode`, `compaction.*`, or `sst_format` later.

  ```sql
  ALTER TABLE my_table SET 'ttl' = '7d';
  ```

Set `merge_mode` when the table is created; it cannot be changed later. A table created with `skip_wal='true'` cannot enable WAL later. See [ALTER TABLE](/reference/sql/alter.md#alter-table-options).

### How do I customize the default column names for InfluxDB / Prometheus protocols?

When writing via certain protocols, GreptimeDB generates default column names with a `greptime_` prefix. The timestamp column is named `greptime_timestamp`, except for OpenTelemetry logs and traces, which use `timestamp`, and gRPC writes, which use the name set by the client. The value column `greptime_value` is used by single-value protocols such as Prometheus Remote Write and OpenTelemetry Metrics, where each time series carries only one numeric value. Multi-field protocols like InfluxDB Line Protocol use the field names from the input data directly — only the timestamp column gets the default prefix.

To change the prefix, set the `default_column_prefix` option in your `standalone.toml` or `frontend.toml`:

```toml
# Remove the "greptime_" prefix — columns become "value" and "timestamp"
default_column_prefix = ""

# Or use a custom prefix — columns become "my_value" and "my_timestamp"
# default_column_prefix = "my"
```

`default_column_prefix` is a top-level option. Restart the process to apply the change.

### Can I change a column's type after table creation?

Yes. Use `ALTER TABLE ... MODIFY COLUMN` to change a field column's data type:

```sql
ALTER TABLE monitor MODIFY COLUMN load_15 STRING;
```

The column must be a field (not a tag) and must be nullable, so that values that cannot be cast return `NULL` instead of failing.

The time index column is the exception: its timestamp unit can be widened to a finer one (for example, from milliseconds to microseconds) on tables that are not using the metric engine:

```sql
ALTER TABLE monitor MODIFY COLUMN ts TIMESTAMP_US;
```

For the full `ALTER TABLE` syntax, see the [SQL reference](/reference/sql/alter.md).

### How does GreptimeDB handle late-arriving or out-of-order data?

GreptimeDB accepts writes with any timestamp — there is no ingestion-time window or ordering requirement. Late-arriving and out-of-order data is written normally and becomes queryable immediately. The storage engine's [compaction](/user-guide/deployments-administration/manage-data/compaction.md) process merges and sorts data in the background.

For append-only tables (commonly used for logs), rows are never deduplicated, so late-arriving data simply adds new rows. For tables with a primary key, rows with the same tag + timestamp combination follow the [update semantics](/user-guide/manage-data/overview.md#update-data).

## Integration & Migration

### What protocols, tools, and SDKs does GreptimeDB support?

- **Write**: OpenTelemetry (OTLP), Prometheus Remote Write, InfluxDB Line Protocol, Loki, Elasticsearch Bulk API, OpenTSDB, Splunk HEC, MySQL, PostgreSQL, and gRPC. See [Protocols](/user-guide/protocols/overview.md).
- **Query**: [SQL](/user-guide/query-data/sql.md), [PromQL](/user-guide/query-data/promql.md), and the [Jaeger query API](/user-guide/query-data/jaeger.md) for traces.
- **Tools**: Grafana, Vector, Fluent Bit, Telegraf, Kafka, Metabase, Superset, and more. See [Integrations](/user-guide/integrations/overview.md).
- **Ingester SDKs**: [Go](https://github.com/GreptimeTeam/greptimedb-ingester-go), [Java](https://github.com/GreptimeTeam/greptimedb-ingester-java), [Rust](https://github.com/GreptimeTeam/greptimedb-ingester-rust), [Erlang](https://github.com/GreptimeTeam/greptimedb-ingester-erl), [.NET](https://github.com/GreptimeTeam/greptimedb-ingester-dotnet), and [TypeScript](https://github.com/GreptimeTeam/greptimedb-ingester-ts). In other languages, use an OpenTelemetry SDK, an InfluxDB client library, or a MySQL or PostgreSQL driver.

### How do I choose the right ingestion protocol?

Choose by the tools you already use and the throughput you need. The table shows relative throughput in a local benchmark with 1 million time series and a batch size of 1,000:

| Protocol | Relative throughput |
| --- | --- |
| gRPC Bulk (Arrow Flight) | Highest (~37x SQL) |
| gRPC Stream | ~21x SQL |
| gRPC SDK (Unary) | ~16x SQL |
| InfluxDB Line Protocol | ~12x SQL |
| OTLP Logs | ~8.5x SQL |
| MySQL / PostgreSQL INSERT | Baseline |

**How to choose:**

- **Application code**: gRPC SDK, with automatic table creation.
- **Migrations and backfills**: gRPC Bulk, the highest throughput. Create the tables first.
- **Continuous streams** from IoT gateways and collectors: gRPC Stream, over persistent connections.
- **Existing agents**: InfluxDB Line Protocol for Telegraf, OTLP for OpenTelemetry.
- **Development and debugging**: `INSERT` over MySQL or PostgreSQL.

See the [Ingestion Protocol Benchmark](https://greptime.com/blogs/2026-03-24-ingestion-protocol-benchmark) for the hardware and method.

### How do I connect Grafana to GreptimeDB?

Choose a data source by what you want to view. You can add several to the same Grafana:

- [GreptimeDB plugin](/user-guide/integrations/grafana.md#greptimedb-data-source-plugin): metrics, logs, and traces with SQL.
- [Prometheus data source](/user-guide/integrations/grafana.md#prometheus-data-source): metrics with PromQL, including existing dashboards.
- [Jaeger data source](/user-guide/query-data/jaeger.md#configure-the-grafana-jaeger-plugin): trace search and the trace view.
- [MySQL data source](/user-guide/integrations/grafana.md#mysql-data-source): SQL with a data source that is built into Grafana.

### How can I migrate from other databases?

Follow the guide for your source system: [Prometheus](/user-guide/migrate-to-greptimedb/migrate-from-prometheus.md), [VictoriaMetrics](/user-guide/migrate-to-greptimedb/migrate-from-victoriametrics.md), [Loki](/user-guide/migrate-to-greptimedb/migrate-from-loki.md), [InfluxDB](/user-guide/migrate-to-greptimedb/migrate-from-influxdb.md), [ClickHouse](/user-guide/migrate-to-greptimedb/migrate-from-clickhouse.md), [MySQL](/user-guide/migrate-to-greptimedb/migrate-from-mysql.md), or [PostgreSQL](/user-guide/migrate-to-greptimedb/migrate-from-postgresql.md).

Prometheus queries keep working as PromQL. Rewrite LogQL and Elasticsearch Query DSL queries in SQL before cutover.

## Deployment & Operations

<AnchorAlias id="how-does-data-distribution-work" />

### What are GreptimeDB's scalability characteristics?

A cluster scales out by adding Datanodes. A table has one or more Regions, and partitioning a table spreads its Regions across Datanodes. [Object Storage and Independent Scaling](/user-guide/concepts/why-greptimedb.md#object-storage-and-independent-scaling) has a diagram.

- **Partitioning**: define ranges or [hash partitions](/user-guide/deployments-administration/manage-data/table-sharding.md#hash-partitioning) (v1.4 and later) with the `PARTITION` clause, and change the rules later with [Repartition](/user-guide/deployments-administration/manage-data/repartition.md). Within a Region, data is organized by time.
- **Rebalancing**: move Regions between Datanodes with [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md). Enterprise clusters can balance and split Regions [automatically](/enterprise/autopilot/overview.md).
- **Storage**: with S3, GCS, or Azure Blob Storage, capacity grows independently of the Datanodes, and write and read caches keep recent data local.
- **Queries**: a query runs on the Datanodes that hold its Regions in parallel, and the Frontend merges the results.

### What are the deployment options?

- **Standalone**: one process that contains all components. It runs on Linux, macOS, Windows, Android ARM64, and Raspberry Pi. See [Installation](/getting-started/installation/overview.md).
- **Cluster**: Metasrv, Frontend, and Datanode run as separate processes and scale independently, usually on Kubernetes with object storage. Use at least three nodes for high availability. See [Deployments & Administration](/user-guide/deployments-administration/overview.md) and [Capacity Plan](/user-guide/deployments-administration/capacity-plan.md).

### Which metadata storage backend should I use for metasrv?

Use PostgreSQL or MySQL, including managed services such as RDS, so that metadata follows the backup, monitoring, and recovery processes you already have. etcd is also supported and suits teams that already operate it. See [Metadata Storage Configuration](/user-guide/deployments-administration/manage-metadata/configuration.md).

### What should I do if etcd reports `NOSPACE`?

`NOSPACE` means that etcd has reached its backend storage quota, usually because it retains too many old revisions. To recover:

1. Compact the old revisions.
2. [Defragment the database](https://etcd.io/docs/v3.6/op-guide/maintenance/#defragmentation) to reclaim disk space.
3. Disarm the alarm after usage falls below the quota.

To prevent it, enable [revision-based auto compaction](/user-guide/deployments-administration/manage-metadata/manage-etcd.md#install); GreptimeDB does not need old revisions. If the current data is close to the quota, raise the quota or move metadata to [MySQL or PostgreSQL](/user-guide/deployments-administration/manage-metadata/configuration.md).

### How do I manage GreptimeDB?

Use SQL to [manage tables](/user-guide/deployments-administration/manage-data/basic-table-operations.md), [change schemas](/reference/sql/alter.md), set [TTL](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies), and add [indexes](/user-guide/manage-data/data-index.md). Node-level settings are in the [configuration](/user-guide/deployments-administration/configuration.md) files.

### How do I upgrade GreptimeDB?

Follow the [Upgrade Guide](/user-guide/deployments-administration/upgrade.md). It lists the steps and the breaking changes for each version.

### How do I back up and restore data?

Use [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) to create a snapshot of schemas and data on local disk or object storage and restore it to another instance. Interrupted jobs can resume. For a cluster, also [back up the metadata](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md).

### Can I migrate data between standalone and cluster mode?

Yes. Export the tables to object storage such as S3 with [`COPY TO`](/reference/sql/copy.md), then import them with [`COPY FROM`](/reference/sql/copy.md) on the other side. Clusters read and write only object storage; [local file paths](/user-guide/deployments-administration/migrate-local-sql-file-access.md) work in standalone mode. To move a whole database, use [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md).

### My WAL directory is growing large. Is this normal?

Yes. WAL files hold data that has not been flushed, and GreptimeDB reuses the space after a flush. For local WAL, purging starts when the directory exceeds `purge_threshold` (`1GB` by default). Lower the value to keep the directory smaller; see [Local WAL](/user-guide/deployments-administration/wal/local-wal.md). To measure stored data, use the `data` directory.

### Queries fail with `Too many files to read concurrently`. What should I do?

A single query tries to scan more SST files than the per-query limit:

```
Too many files to read concurrently: 1528, max allowed: 384
```

Common causes are a large number of small SST files, often after a backfill that spans a long time range and before compaction has merged them, or a limit that is low for the machine's CPU and memory.

**Diagnose**: use the [SSTS_MANIFEST](/reference/sql/information-schema/ssts-manifest.md) view to inspect file counts per table per day. Filter by `min_ts` to keep the result set manageable:

```sql
SELECT table_id, date_trunc('day', min_ts), COUNT(*) AS files, SUM(num_rows) AS rows
FROM information_schema.ssts_manifest
WHERE min_ts > '2026-05-01 00:00:00'
GROUP BY table_id, date_trunc('day', min_ts)
ORDER BY files DESC;
```

**Mitigate**:

1. Raise the per-query file limit on the Datanode or standalone instance under `[region_engine.mito]`:

   ```toml
   [region_engine.mito]
   max_concurrent_scan_files = 1024
   ```

   The default is `384`. Restart the affected Datanodes after editing.

2. Trigger manual compaction using the Strict Window Compaction Strategy. If a single day holds many small files, use a window smaller than the default 1 day — see [Compaction](/user-guide/deployments-administration/manage-data/compaction.md):

   ```sql
   -- 1-hour window, parallelism=2
   ADMIN COMPACT_TABLE('<table_name>', 'swcs', 'window=3600,parallelism=2');
   ```

### How do I implement multi-tenancy?

Give each tenant its own [database](/reference/sql/create.md#create-database). Each database has its own tables, schemas, TTL, and default table options. When tenants share the same settings, a table per tenant within one database also works. The cluster scales with the number of tenants by [adding Datanodes](#what-are-greptimedbs-scalability-characteristics).

Control access in one of three ways:

- **Application layer**: route each tenant's requests to its database in your service. Open-source [user permissions](/user-guide/deployments-administration/authentication/static.md#permission-modes) are read-only, write-only, or read-write across all databases, so keep the database credentials in your service.
- **Separate deployments**: run one GreptimeDB instance per tenant.
- **GreptimeDB Enterprise**: grant each user access to specific databases and tables with [RBAC and ACLs](/enterprise/user.md).

### What disaster recovery options are available?

GreptimeDB supports standalone recovery with Remote WAL and object storage, Region Failover in a cluster, a single cluster that spans regions, and backup and restore. GreptimeDB Enterprise adds active-active failover: two nodes back each other up, for small and medium-sized or edge deployments that don't need a distributed cluster. Compare their RPO and RTO in the [Disaster Recovery Overview](/user-guide/deployments-administration/disaster-recovery/overview.md).

Region Failover is off by default; see [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) to enable it.

### What should I do if ingestion fails with `Procedure poison key already exists`?

This error blocks ingestion when a schema-on-write `ALTER TABLE` (typically adding a new column for an incoming attribute) fails after exhausting its retries (by default 12 on Metasrv and 3 in standalone mode), leaving a stale poison key in the metadata store. Subsequent writes that try to evolve the same table are then rejected.

A typical error looks like:

```
Procedure poison key already exists with a different value
Key: /__procedure_poison/table/<table_id>
```

**Recovery steps**:

1. Delete the poison key from the metadata store. Replace `--backend` and `--store-addrs` with your own — see [Metadata Interaction](/reference/command-lines/utilities/metadata-interaction.md#delete-key-value-pair):

   ```bash
   greptime cli meta del key \
       --store-addrs=$ENDPOINT \
       --backend=postgres-store \
       /__procedure_poison/table/<table_id>
   ```

2. Run table reconciliation so that Metasrv and Datanode metadata converge. Use the schema and table that were affected — see [Table Reconciliation](/user-guide/deployments-administration/maintenance/table-reconciliation.md):

   ```sql
   USE <schema>;
   ADMIN reconcile_table('<table_name>');
   ```

3. If ingestion still fails with `Column ... not found in logical region`, the logical table's column metadata is out of sync with its physical table. Repair it via the CLI — see [Repair logical tables](/reference/command-lines/utilities/repair-logical-tables.md):

   ```bash
   greptime cli meta repair logical-tables \
       --store-addrs=$ENDPOINT \
       --backend=postgres-store \
       --table-names=<table_name> \
       --schema-name=<schema> \
       --catalog-name=greptime
   ```

**Troubleshooting tip**: If `ADMIN reconcile_*` returns `Done` immediately but Metasrv logs show no `Reconciling table:` entries, the request probably reached another Metasrv, for example one in a different namespace. Check the topology with `kubectl get pods -A | grep meta` before retrying.

### How do I monitor and troubleshoot GreptimeDB?

Each component exposes Prometheus-compatible metrics and a health check endpoint. See [Monitoring](/user-guide/deployments-administration/monitoring/overview.md) for dashboards and [Troubleshooting](/user-guide/deployments-administration/troubleshooting.md) for common problems.

<AnchorAlias id="open-source-vs-enterprise" />

## Open Source and Enterprise

<AnchorAlias id="open-source-vs-enterprise-vs-cloud" />
<AnchorAlias id="what-security-features-are-available" />

### What are the differences between GreptimeDB versions?

The open-source edition is a complete distributed database with all ingestion protocols, SQL and PromQL, Flow, object storage, and Region Failover. For security, it provides username and password authentication, read and write permissions per user, and TLS.

GreptimeDB Enterprise adds RBAC with database- and table-level ACLs, LDAP and SSO, audit logging, read replicas, automatic Region balancing and splitting, active-active failover for small and medium-sized or edge deployments, and a management console with Greptime Onset (preview), an agent for operations and root cause analysis. See [Compare Open Source and Enterprise](/enterprise/overview.md#compare-open-source-and-enterprise).

### Does the GreptimeDB Dashboard have authentication?

With [authentication](/user-guide/deployments-administration/authentication/overview.md) enabled, the database checks credentials on every query that the open-source [Dashboard](/getting-started/installation/greptimedb-dashboard.md) sends. To restrict access to the Dashboard page itself, put a reverse proxy such as Nginx or Caddy in front of it, with HTTP Basic Auth or your organization's single sign-on.

The [Management Console](/enterprise/console-ui.md) of GreptimeDB Enterprise has built-in login, SSO, and access control.
