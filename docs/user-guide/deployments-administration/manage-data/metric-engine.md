---
keywords: [GreptimeDB, Metric Engine, physical table, logical table, Prometheus, Narthex]
description: Create and query metric tables in GreptimeDB, choose a storage format, and partition a shared physical table.
---

# Metric Engine

The Metric Engine lets multiple metrics share a **physical table**. Each metric has its own **logical table**. For example, you can query CPU usage and memory usage by their metric names even when both metrics share the same physical table.

[Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md#improve-efficiency-by-using-metric-engine) uses the Metric Engine by default. GreptimeDB creates the physical table `greptime_physical_table` and a logical table for each new metric as data arrives. You only need to create the physical table in advance if you want to customize options such as the storage format or partition rules.

For [OTLP metrics](/user-guide/ingest-data/for-observability/opentelemetry.md#metrics), use the `x-greptime-hints: physical_table=metrics_ns` request header to select a physical table named `metrics_ns`.

## Create and query metric tables with SQL

First, create a physical table named `metrics`. Set `ENGINE = metric` and specify the `physical_metric_table` option.

```sql
CREATE TABLE metrics (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    val DOUBLE
) ENGINE = metric
WITH (physical_metric_table = 'true');
```

Next, create a logical table for each metric. Set `on_physical_table` to `'metrics'` for both tables. A logical table can add tag columns, but its value column must match the name and data type of an existing value column in the physical table. Both `cpu_usage` and `memory_usage` use `val DOUBLE`.

```sql
CREATE TABLE cpu_usage (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    val DOUBLE
) ENGINE = metric
WITH (on_physical_table = 'metrics');

CREATE TABLE memory_usage (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    val DOUBLE
) ENGINE = metric
WITH (on_physical_table = 'metrics');
```

Write samples to both tables, then query `cpu_usage` to retrieve only CPU samples.

```sql
INSERT INTO cpu_usage (ts, host, val) VALUES (1000, 'a', 1.5), (2000, 'b', 2.5);
INSERT INTO memory_usage (ts, host, val) VALUES (1000, 'a', 4096);

SELECT host, val FROM cpu_usage ORDER BY host;
```

```text
+------+-----+
| host | val |
+------+-----+
| a    | 1.5 |
| b    | 2.5 |
+------+-----+
```

A query on the physical table includes samples from both metrics. For example, `SELECT host, val FROM metrics WHERE host = 'a' ORDER BY val;` returns both `1.5` and `4096` for host `a`.

Each logical table is bound to its physical table when you create it. Changing the `physical_table` parameter in a Remote Write URL does not move an existing metric.

## Choose a storage format

GreptimeDB uses Parquet by default. Use Parquet if you need to store both floating-point samples and native histograms in the same physical table or partition the table by a Prometheus label.

To try the experimental Narthex format, add `sst_format = 'narthex'` to the `WITH` clause when you create the physical table. A Narthex physical table must have exactly one value column, either a nullable `DOUBLE` or a nullable native histogram column. The `val` column in the example above meets this requirement.

:::warning
The Narthex format may change between releases. You may need to export and reingest data written by an earlier release.
:::

## Partition a physical table

In a cluster, partitions distribute the writes to a physical table across Datanodes. The partition rules apply to all logical tables that share the physical table.

By default, GreptimeDB creates a physical table with 16 hash partitions based on the logical table ID. All time series of a metric go to the same partition. The default also applies to physical tables that GreptimeDB creates automatically.

To use a different layout, create the physical table before writing data:

- To change the number of hash partitions, set [`metric_table_partitions`](/reference/sql/create.md#create-a-physical-table-with-metric-engine).
- To split hot Regions automatically in GreptimeDB Enterprise, set `metric_table_partitions = '1'` to create an unpartitioned table, and then configure [Auto Repartition](/enterprise/autopilot/auto-repartition.md). Auto Repartition cannot split hash partitions.
- To define your own ranges, you can [partition a Parquet physical table by label](/user-guide/ingest-data/for-observability/prometheus.md#greptimedb-cluster-with-metric-engine). For [Narthex physical tables](/user-guide/deployments-administration/manage-data/table-sharding.md#partition-a-narthex-physical-table), partition by logical table ID. GreptimeDB Enterprise also supports partitioning by logical table ID and time series ID.

If you plan to add Datanodes and use shared storage, consider starting with two to three partitions per Datanode when you partition the table manually. As the cluster grows, you can [migrate Regions](/user-guide/deployments-administration/manage-data/region-migration.md) to the new Datanodes.
