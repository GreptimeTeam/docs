---
keywords: [features, metrics, logs, traces, updates, deletion, TTL, compression, high cardinality, Flow, object storage, disaster recovery, geospatial, JSON]
description: Answers common technical questions about GreptimeDB data semantics, storage, performance, recovery, geospatial functions, and JSON support.
---

# Common Questions

## How does GreptimeDB handle metrics, logs, and traces?

GreptimeDB uses the same engine and the same Tag, Timestamp, and Field column semantics for metrics, logs, and traces. The signals can use separate physical tables with different schemas, indexes, TTL settings, and ingestion paths.

All three signal types can be queried with SQL. Metrics also support PromQL, while traces have a separate Jaeger-compatible query API. Flow can continuously derive and materialize aggregates from source tables. See the [Data Model](./data-model.md), [Logs](/user-guide/logs/overview.md), and [Traces](/user-guide/traces/overview.md).

## Does GreptimeDB support updates?

Yes, by upsert. Writing a row with the same primary key and time index as an existing row updates its Field values. The table's `merge_mode` controls the result: `last_row`, the default for tables created with SQL, keeps the latest row, and `last_non_null` updates only the Fields that have a value in the new row. To change the primary key or the timestamp, write a new row and delete the old one.

Append-only tables keep every row, so a repeated key adds a row. See [Update Data](/user-guide/manage-data/overview.md#update-data), the [`merge_mode` reference](/reference/sql/create.md#create-a-table-with-merge-mode), and, for partitioned tables, [Table Sharding](/user-guide/deployments-administration/manage-data/table-sharding.md#partition).

## Does GreptimeDB support deletion?

Yes. You can delete matching rows with SQL, truncate a table, or expire data with TTL. Append-only tables use `TRUNCATE` and TTL instead of row deletion. See [Delete Data](/user-guide/manage-data/overview.md#delete-data).

## Can I set TTL or retention policy for different tables or measurements?

Yes. TTL can be set at database or table level, and a table-level setting takes precedence. See [Manage Data Retention with TTL Policies](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies).

## What are the compression rates of GreptimeDB?

Logs and metrics typically compress by more than 10x. The ratio depends on the data and the table schema. Published results:

- 83 GB of raw etcd logs take 3.03 GB, a ratio of 27x, against 6.59 GB in Loki ([report](https://greptime.com/blogs/2025-08-07-beyond-loki-greptimedb-log-scenario-performance-report)).
- 10 GB of nginx logs take 1.3 GB as structured columns ([report](https://greptime.com/blogs/2025-03-10-log-benchmark-greptimedb)).
- 103.6 million TSBS rows take 1.1 GB, against 20 GB in TimescaleDB ([report](https://greptime.com/blogs/2025-12-09-greptimedb-vs-timescaledb-benchmark)).

Parse log lines into columns with a [Pipeline](/user-guide/logs/use-custom-pipelines.md) for the best ratio. To measure the ratio on your data, load a sample, flush it, and divide the raw size by `sst_size`, as shown in [Evaluate with Your Own Data](/getting-started/evaluate-with-your-own-data.md).

## How does GreptimeDB address the high cardinality issue?

GreptimeDB is designed for unbounded cardinality, and Greptime has tested it at a cardinality of 1 billion. Identifiers such as `trace_id`, user IDs, and container IDs can be stored and queried as ordinary columns.

[OpenAI](https://greptime.com/blogs/2026-11-04-openai-spark-observability) records metrics for every Spark task in GreptimeDB, which adds millions to tens of millions of time series a day.

- **Storage format built for high cardinality.** New tables keep primary key columns in columnar form, which reduces the memory and storage used per series. The [Flat Format article](https://greptime.com/blogs/2025-12-22-flat-format) describes the design.
- **Index per column.** Use a skipping index for high-cardinality columns such as `trace_id`, an inverted index for low-cardinality filters, and a full-text index for text search. See [Data Indexes](/user-guide/manage-data/data-index.md).
- **Append-only tables.** Logs, traces, and other immutable records skip deduplication.
- **Partitioning.** Partition a table to distribute its Regions across the Datanodes of a cluster.

For choosing primary keys, see the [Schema Design Guide](/user-guide/deployments-administration/performance-tuning/design-table.md).

## Does GreptimeDB support continuous aggregate or downsampling?

Yes. [Flow](/user-guide/flow-computation/overview.md) continuously computes over source-table data as new rows arrive and materializes the results in a sink table. It can implement fixed-window aggregation and downsampling while retaining the source data under its own TTL.

## Can I store data in object storage in the cloud?

Yes. Persistent data files can be stored in Amazon S3, Google Cloud Storage, Azure Blob Storage, Alibaba Cloud OSS, and supported S3-compatible services. See [Storage Location](./storage-location.md) and [Storage Options](/user-guide/deployments-administration/configuration.md#storage-options).

## How is GreptimeDB's performance compared to other solutions?

Published benchmarks cover InfluxDB, TimescaleDB, Mimir, ClickHouse, Elasticsearch, Loki, and SQLite. Each report describes the hardware, versions, and configuration:

- [InfluxDB v2](https://greptime.com/blogs/2024-08-07-performance-benchmark): on TSBS with 103.68 million rows, GreptimeDB writes more than twice as fast, and queries over large data ranges run up to 11 times faster.
- [TimescaleDB](https://greptime.com/blogs/2025-12-09-greptimedb-vs-timescaledb-benchmark): on TSBS with 103.6 million rows and 8 vCPUs, GreptimeDB writes 285,301 rows/s against 131,531 and uses 1.1 GB of storage against 20 GB. It is faster in 13 of 15 query types.
- [Grafana Mimir](https://greptime.com/blogs/2024-08-02-datanode-benchmark): a cluster of 100 Datanodes on S3 sustains about 40 million points per second with 610 million active time series.
- [ClickHouse and Elasticsearch](https://greptime.com/blogs/2025-03-10-log-benchmark-greptimedb): for structured nginx logs, GreptimeDB writes 185,535 rows/s, ClickHouse 166,667, and Elasticsearch 39,401. Stored size is 13%, 26%, and 102% of the raw logs.
- [Loki](https://greptime.com/blogs/2025-08-07-beyond-loki-greptimedb-log-scenario-performance-report): GreptimeDB writes 121,000 rows/s against 78,000, stores 83 GB of raw logs in 3.03 GB against 6.59 GB, and runs keyword searches 40 to 80 times faster.
- [JSONBench](https://greptime.com/blogs/2025-03-18-jsonbench-greptimedb-performance): GreptimeDB ranked first in the cold run over 1 billion JSON documents in March 2025.
- [SQLite on Qualcomm SA8155P](https://greptime.com/blogs/2024-08-30-sqlite): 10 million TSBS rows take 87 MB in GreptimeDB Edge and 1,686 MB in SQLite.

To measure your own workload, see [Evaluate with Your Own Data](/getting-started/evaluate-with-your-own-data.md).

## Does GreptimeDB have disaster recovery solutions?

Yes. Choose by deployment mode and recovery target:

- A standalone instance recovers from Remote WAL and object storage.
- A cluster recovers failed Datanodes with [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) and can span regions.
- Any deployment can use backup and restore.
- [GreptimeDB Enterprise](/enterprise/overview.md#compare-open-source-and-enterprise) adds active-active failover: two nodes back each other up, for small and medium-sized or edge deployments that don't need a distributed cluster.

Region Failover is off by default; enable it in the Metasrv configuration. Back up metadata separately, because object storage holds only the data files. The [Disaster Recovery](/user-guide/deployments-administration/disaster-recovery/overview.md) page compares the RPO and RTO of each solution.

<AnchorAlias id="does-greptimedb-have-geospatial-index" />

## Does GreptimeDB support geospatial computation?

Yes. GreptimeDB provides SQL functions for WKT values, Geohash, H3, S2, spatial relationships, distance, and area. To filter by area, store each point's H3, Geohash, or S2 cell in an ordinary column with a [skipping or inverted index](/user-guide/manage-data/data-index.md):

```sql
CREATE TABLE trips (
  ts TIMESTAMP TIME INDEX,
  lat DOUBLE,
  lon DOUBLE,
  h3_cell STRING SKIPPING INDEX
) WITH ('append_mode' = 'true');

INSERT INTO trips VALUES
  ('2026-12-01 08:00:00', 30.25, 120.17, h3_cell_to_string(h3_latlng_to_cell(30.25, 120.17, 8)));

SELECT ts, lat, lon
FROM trips
WHERE h3_cell = h3_cell_to_string(h3_latlng_to_cell(30.25, 120.17, 8));
```

See [Geospatial Functions](/reference/sql/functions/geo.md).

## Any JSON support?

GreptimeDB provides two JSON column types:

- [`JSON2`](/user-guide/logs/json2.md), available since v1.2 (Beta), stores subpaths in a structured columnar form for logs and other semi-structured data. It supports dot-path access, `json_get`, and optional type hints.
- The experimental [`JSON`](/reference/sql/data-types.md#json-type-experimental) type stores general JSON values and works with [JSON functions](/reference/sql/functions/json.md).

For JSON2 subpaths with type hints, you can add [inverted](/user-guide/logs/json2.md#inverted-indexes-on-subpaths), [skipping](/user-guide/logs/json2.md#skipping-indexes-on-subpaths), and [full-text](/user-guide/logs/json2.md#full-text-indexes-on-subpaths) indexes. Use JSON2 or typed columns for attributes that need an index.

## More Questions?

For deployment, migration, operations, and schema questions, see the full [FAQ](/faq-and-others/faq.md).
