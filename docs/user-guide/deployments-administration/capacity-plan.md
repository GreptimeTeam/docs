---
keywords: [GreptimeDB capacity planning, CPU requirements, memory requirements, storage requirements, compression ratio, region_statistics, data retention policy]
description: Size CPU, memory, storage, WAL, and cache for GreptimeDB, and measure the on-disk ratio of your own data with information_schema.region_statistics.
---

# Capacity Plan

This guide describes how to size CPU, memory, storage, WAL, and cache for GreptimeDB. Collect the following numbers first:

- Data points or log lines ingested per second, and their raw size in bytes per day
- Queries per second, and the time range that they read
- Data retention period

To monitor a running deployment, see [Monitoring](/user-guide/deployments-administration/monitoring/overview.md).

## CPU

As a starting point, allocate 30% of the CPU resources to ingestion and 70% to queries and analytics.

Use a CPU to memory ratio of 1:4, for example 8 cores and 32 GB. If the workload is mostly ingestion with few queries, use 1:2, for example 8 cores and 16 GB.

Concurrent queries and large scans use more CPU. Add cores when CPU usage stays high while the latency exceeds your objective.

## Memory

Start with at least 8 GB for basic workloads and 32 GB for more advanced ones. More memory lets GreptimeDB cache more data and answer queries faster.

GreptimeDB derives its default write buffer, caches, and scan limits from the memory of the host or the container limit, so set a memory limit for each container.

## Storage

Raw logs and metrics typically take about 1/10 of their original size on disk. For a sizing decision, measure the ratio with a sample of your own data and calculate the storage from it:

```text
storage = raw bytes per day × retention days × on-disk ratio

on-disk ratio = (sst_size + index_size) / raw bytes of the sample
```

Compression reduces both the storage cost and the bytes that a query reads. Combined with object storage, it lets you keep data longer for the same budget.

### Measure the on-disk ratio

1. Create the table with the schema, primary key, indexes, and options that you plan to use in production.
2. Ingest a sample of real data that covers several hours, and record its raw size in bytes, for example the size of the log files.
3. Write the data to storage and merge the files:

   ```sql
   ADMIN flush_table('app_logs');
   ADMIN compact_table('app_logs', 'swcs', '86400');
   ```

4. Query the size of the table:

   ```sql
   SELECT
     t.table_name,
     SUM(r.region_rows) AS region_rows,
     SUM(r.memtable_size) AS memtable_size,
     SUM(r.sst_size) AS sst_size,
     SUM(r.index_size) AS index_size
   FROM information_schema.region_statistics r
   JOIN information_schema.tables t ON r.table_id = t.table_id
   WHERE t.table_name = 'app_logs'
   GROUP BY t.table_name;
   ```

   ```text
   +------------+-------------+---------------+----------+------------+
   | table_name | region_rows | memtable_size | sst_size | index_size |
   +------------+-------------+---------------+----------+------------+
   | app_logs   |     6410170 |             0 | 81007688 |    3848271 |
   +------------+-------------+---------------+----------+------------+
   ```

   `sst_size` is the size of the data files and `index_size` is the size of the index files, both in bytes. If `memtable_size` is not `0`, flush the table again.

5. Calculate the ratio. This sample is the first 6,410,170 lines of the public HDFS logs from [LogHub](https://github.com/logpai/loghub), 900,000,048 bytes of raw text. The lines are parsed into columns such as process ID, level, component, and message. The level and component columns have inverted indexes, and the message column has a full-text index.

   ```text
   (81007688 + 3848271) / 900000048 = 0.094
   ```

For tables on the Metric Engine, such as the tables created by Prometheus Remote Write, query the physical table, for example `greptime_physical_table`. The logical tables store their data in it.

For the columns of this table, see [REGION_STATISTICS](/reference/sql/information-schema/region-statistics.md).

### Calculate the storage

With the ratio of the sample, 200 GB of raw logs per day and a retention period of 30 days need:

```text
200 GB × 30 × 0.094 = 564 GB
```

Add the results of all tables and the growth that you expect. With object storage, this number is the bucket size, which you do not provision in advance. With local storage, it is the disk size. Leave free space on local disks for compaction, which writes the merged files before it deletes the old ones.

Set a [retention policy](/user-guide/concepts/features-that-you-concern.md#can-i-set-ttl-or-retention-policy-for-different-tables-or-measurements) on each table or database to keep the storage at the calculated size.

For storage options, see [storage configuration](/user-guide/deployments-administration/configuration.md#storage-options).

## WAL

The WAL holds the writes that have not been flushed to data files.

- **Local WAL**: Provision the disk for the writes of several flush intervals. By default, a Region is flushed automatically when it has not been flushed for 10 minutes (`auto_flush_interval`).
- **Remote WAL (Kafka)**: Data can be removed after it is flushed and the next pruning runs. With the default flush interval (`10m`) and pruning interval (`auto_prune_interval`, `30m`), estimate the Kafka storage as follows:

  ```text
  Kafka storage = write rate × (10 min + 30 min) × replication factor
  ```

  For example, 5 MB/s with three replicas needs 5 MB × 2400 × 3 = 36 GB. Kafka deletes whole log segments, so add one segment for each topic replica, and compare the estimate with the actual size of the WAL topics.

For the settings, see [Local WAL](/user-guide/deployments-administration/wal/local-wal.md) and [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md).

## Local disk with object storage

With object storage, the local disk of a Datanode holds the cache for data files and indexes, logs, and the local WAL if you use it. About 200 GB per node is a common size.

Size the cache from the data that frequent queries read. For example, if dashboards read the last 24 hours, use the on-disk size of one day of data, divided by the number of Datanodes. To adjust the cache, see [Enlarging cache size](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#enlarging-cache-size).

## Example

A deployment that serves about 200 simple queries per second and ingests about 300,000 data points per second, with data in object storage, can start with the following resources:

- CPU: 8 cores
- Memory: 32 GB
- Local disk: 200 GB

After you connect the production load, watch ingestion latency, query latency, and memory usage, and scale the component that reaches its limit first. For the metrics and thresholds, see [Alert Rules](/user-guide/deployments-administration/monitoring/alerts.md).
