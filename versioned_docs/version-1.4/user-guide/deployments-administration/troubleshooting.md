---
keywords: [troubleshooting, error messages, Table not found, authentication failure, write stall, OffsetOutOfRange, Region errors, slow queries]
description: Troubleshoot GreptimeDB by symptom, with the exact error messages, the checks to run, and the fix for each problem.
---

# Troubleshooting

This page is organized by symptom. Search it for the error message that you see, run the checks, and apply the fix.

## Collect information

- **Error message**: HTTP clients receive a `code` and an `error` field. An `Internal error: <code>` message hides the details, which are in the Frontend log.
- **Logs**: See [Key Logs](/user-guide/deployments-administration/monitoring/key-logs.md) for the log locations and important messages.
- **Node status**:

  ```sql
  SELECT peer_id, peer_type, peer_addr, version, node_status
  FROM information_schema.cluster_info;
  ```

- **Region status**:

  ```sql
  SELECT region_id, peer_id, is_leader, status
  FROM information_schema.region_peers;
  ```

If you open an [issue](https://github.com/GreptimeTeam/greptimedb/issues), include the version, the error logs, and the result of these queries.

## Connection and authentication

### Login fails

**Symptom**: The client receives one of the following errors.

| Message | Protocol | Cause |
| --- | --- | --- |
| `User not found, username: ...` | HTTP | The user is not in the user file |
| `Username and password does not match, username: ...` | HTTP | Wrong password |
| `Not found http or grpc authorization header` | HTTP | The request has no `Authorization` header |
| `Not found influx http authorization info` | InfluxDB line protocol | The request has no credentials |
| `ERROR 1698 (28000): Authenticate failed, user: "..."` | MySQL | Unknown user or wrong password |
| `password authentication failed` | PostgreSQL | Unknown user or wrong password |
| `User is not authorized to perform this action` | All | The permission mode of the user does not allow the statement, for example a write with an `ro` user |

**Check**: Test the credentials with a direct request. The `greptime_servers_auth_failure_count` metric counts failures by the `code` label.

```bash
curl -u '<user>:<password>' 'http://<host>:4000/v1/sql' -d 'sql=SELECT 1'
```

**Fix**: Correct the credentials in the client, or the entry in the [user file](/user-guide/deployments-administration/authentication/static.md). Malformed lines in the user file are skipped with a warning in the server log. With `static_user_provider`, restart the process after you change the file.

### Connection refused

**Check**: By default, the server listens on `127.0.0.1`, so remote clients cannot connect. On Kubernetes, the Service exposes HTTP `4000`, gRPC `4001`, MySQL `4002`, and PostgreSQL `4003`.

**Fix**: Set the listen address of the protocol, for example `mysql.addr = "0.0.0.0:4002"`. Enable [authentication and restrict access](/user-guide/deployments-administration/security.md) before you listen on a public interface.

## SQL and file errors

### `Table not found`

**Symptom**: `Failed to plan SQL: Table not found: greptime.public.my_table`

**Check**: The message contains the catalog, database, and table that GreptimeDB looked up. Compare them with the existing tables:

```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_name = 'my_table';
```

**Fix**:

- If the table is in another database, select the database in the connection, set the `db` parameter of the HTTP API, or use `my_database.my_table`.
- If the table name contains uppercase letters or special characters, quote it.
- If the error started after a metadata restore, see [Table Reconciliation](/user-guide/deployments-administration/maintenance/table-reconciliation.md).

### `outside the configured copy root`

**Symptom**: A `COPY` statement or an external table fails with:

```text
Local filesystem path '/tmp/x.parquet' is outside the configured copy root or is unsafe: absolute path is outside the configured copy root; use a path relative to the copy root or use S3, OSS, GCS, or AzBlob
```

**Check**: SQL statements can access local files only under `storage.copy_root`, which defaults to `<data_home>/copy`.

**Fix**: Move the file under the copy root and use a relative path, set `storage.copy_root`, or use object storage. See [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md).

<AnchorAlias id="flow-creation-failure" />

### Creating a Flow fails

**Check**: In a cluster, a Flow runs on a Flownode. Check that at least one is registered:

```sql
SELECT * FROM information_schema.cluster_info WHERE peer_type = 'FLOWNODE';
```

**Fix**:

- If no Flownode is listed, deploy one. With Helm, set `flownode.enabled: true`.
- If the error is `SQL batching flow without a time-window expression must specify EVAL INTERVAL to run as an explicit full-query flow`, add a time window to the query or an `EVAL INTERVAL` clause. See [Manage Flows](/user-guide/flow-computation/manage-flow.md).
- For other errors, read the Metasrv and Flownode logs.

## Writes

<AnchorAlias id="low-write-throughput" />

### Writes are slow, stalled, or rejected

**Symptom**: Write latency increases, or clients receive `Engine write buffer is full, rejecting write requests of region ...`.

**Check**:

1. In the [Grafana dashboard](/user-guide/deployments-administration/monitoring/overview.md), open the `Write Rejects and Stalls` and `Write Buffer per Instance` panels. A `greptime_mito_write_stalling_count` that stays above `0` means that flush does not keep up with ingestion.
2. Look at `Flush OPS per Instance` and `Flush and Compaction Failures`. If flush fails, fix the storage error first.
3. Compare the write load of the Regions:

   ```sql
   SELECT region_id, written_bytes_since_open, memtable_size
   FROM information_schema.region_statistics
   ORDER BY written_bytes_since_open DESC
   LIMIT 10;
   ```

**Fix**:

- If one Region receives most of the writes, [partition the table](/user-guide/deployments-administration/manage-data/table-sharding.md) or change its partition rule.
- If flush is fast but frequent, increase `global_write_buffer_size`.
- If flush is slow, check object storage latency and disk throughput.
- If clients send one row per request, send batches.

For the thresholds and the settings, see [Performance Tuning Tips](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#diagnose-datanode-write-pressure).

### Requests fail with `Request memory limit exceeded`

**Check**: In-flight write requests exceed `max_in_flight_write_bytes`. The `greptime_servers_request_memory_rejected_total` metric counts the rejections.

**Fix**: Send smaller batches, reduce the write concurrency, or raise the [write memory limit](/user-guide/deployments-administration/configuration.md#write-memory-limiter-options) if the process has free memory.

## Queries

<AnchorAlias id="high-query-latency" />
<AnchorAlias id="cache-full" />

### Queries are slow

**Check**:

1. Find the statements in the [slow query log](/user-guide/deployments-administration/monitoring/slow-query.md).
2. Run the statement with `EXPLAIN ANALYZE VERBOSE`. The output shows the time and the number of rows and files for each stage.
3. In the dashboard, open `Read Stage P99 and Avg per Instance` and `Cached Bytes per Instance`.

**Fix**:

- Add a condition on the time index to every query that reads a large table.
- If filters on a column read many rows, [add an index](/user-guide/manage-data/data-index.md).
- If a table has many small files, check [compaction](/user-guide/deployments-administration/manage-data/compaction.md).
- If frequent queries read data that does not fit in the cache, [enlarge the cache](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#enlarging-cache-size).

### `Too many files to read concurrently`

**Symptom**: `Too many files to read concurrently: 512, max allowed: 384`

**Check**: The scan reads more files than `max_concurrent_scan_files` allows. This limit applies when `scan_memory_limit` is disabled (`0` or `unlimited`), and to scans that the memory limit does not cover.

```sql
SELECT region_id, sst_num
FROM information_schema.region_statistics
ORDER BY sst_num DESC
LIMIT 10;
```

**Fix**:

- Narrow the time range of the query.
- If `sst_num` is high, [compact the table](/user-guide/deployments-administration/manage-data/compaction.md).
- If you disabled `scan_memory_limit`, enable it again. The default is `30%` of the memory.

For how to diagnose and compact such tables, see the [FAQ](/faq-and-others/faq.md#queries-fail-with-too-many-files-to-read-concurrently-what-should-i-do).

### Queries exceed a memory limit

**Symptom**: The query fails with one of the following messages:

- `Exceeded memory limit: ... requested, ... used globally`: the scan exceeds `region_engine.mito.scan_memory_limit`.
- `Resources exhausted: Additional allocation failed ...`: sorting, aggregation, or a join exceeds `query.memory_pool_size`.

**Fix**: Select only the columns you need, narrow the time range, or split the query. If the node has free memory, raise the limit that the message refers to. See [Scan memory accounting](/user-guide/deployments-administration/configuration/region-engine.md#scan-memory-accounting) and [Query options](/user-guide/deployments-administration/configuration.md#query-options).

## Resource usage

<AnchorAlias id="checking-cpu-and-memory-load" />
<AnchorAlias id="high-memory-consumption-during-writes" />

### Memory usage is high or the process is OOMKilled

**Check**:

1. Compare the resident memory with the limit of the container. Act when it stays above 85%.
2. Check `Write Buffer per Instance` and `Cached Bytes per Instance` to see which part grows.
3. Find large queries at the time of the peak in the slow query log.

**Fix**:

- If the write buffer grows, check [flush](#writes-are-slow-stalled-or-rejected) first. For logs and traces, put high-cardinality identifiers such as `trace_id` in an indexed field column and keep the primary key short. See [Design Your Table Schema](/user-guide/deployments-administration/performance-tuning/design-table.md).
- If caches use too much memory, reduce `page_cache_size` and the other cache sizes.
- If queries cause the peak, set `query.memory_pool_size`.
- If the load has outgrown the node, add Datanodes or memory.

### CPU usage is at the limit

**Check**: When a container reaches its CPU limit, Kubernetes throttles it, and all requests become slower.

**Fix**: Raise the CPU limit or add replicas. To find what uses the CPU, [collect a CPU profile](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#cpu-profiling).

## Storage

<AnchorAlias id="object-storage-configuration-issues" />
<AnchorAlias id="object-storage-latency" />

### Object storage errors

**Symptom**: A Datanode or Standalone does not start, and the log contains `Failed to run object storage probe for provider 'S3' at step 'write'`. At runtime, flush fails with `Failed to upload file, region_id: ...`.

**Check**: The lines below the message contain the error of the provider, such as `InvalidBucketName`, `AccessDenied`, or `Connection refused`. For latency, open the panels in the `Object Store` area of the dashboard.

**Fix**:

- Check the bucket name, region, endpoint, and credentials.
- Grant the permissions that GreptimeDB needs. For S3:

  ```txt
  "s3:PutObject",
  "s3:ListBucket",
  "s3:GetObject",
  "s3:DeleteObject"
  ```

  The startup probe writes, reads, and deletes an object under `.greptime_probe/` in the storage root.
- For the S3-compatible API of Tencent Cloud COS, which has [disabled path-style domains](https://cloud.tencent.com/document/product/436/102489), set `enable_virtual_host_style = true`.

Data that has not been flushed stays in the WAL and in memory. Flush succeeds again after the storage error is fixed.

### Kafka `OffsetOutOfRange`

**Symptom**: A Datanode with Remote WAL does not start or cannot open a Region. The log contains:

```text
Failed to read a record from Kafka, topic: greptimedb_wal_topic_0
ServerError { protocol_error: OffsetOutOfRange, ... }
```

**Check**: Kafka deleted WAL records before GreptimeDB flushed them, usually because of the retention settings of the topic. The deleted records cannot be recovered from Kafka.

**Fix**:

1. If the records still exist in a Kafka backup or a mirror, restore the topic and restart the Datanode.
2. Otherwise, set `overwrite_entry_start_id = true` in the `[wal]` section of the Datanode, and restart it. The Datanode then replays from the earliest record that is still available. The unflushed writes in the deleted records are lost, so load them again from the source if you need them.
3. After the Regions are open, write new rows to each affected Region and flush its table with [`ADMIN flush_table`](/reference/sql/admin.md). For a partitioned table, the new rows must cover the partition of each affected Region.

   For Metric Engine, writing to an existing logical table is not enough, because each physical Region also has metadata in the WAL. Create a temporary logical table on the affected physical table, write rows to it that cover the affected partitions, and flush the physical table. If the physical table is partitioned, include its partition columns in the logical table:

   ```sql no-run
   CREATE TABLE wal_reset (
     ts TIMESTAMP TIME INDEX,
     val DOUBLE,
     host STRING PRIMARY KEY
   ) ENGINE = metric WITH ('on_physical_table' = 'greptime_physical_table');

   INSERT INTO wal_reset (ts, val, host) VALUES (now(), 0, 'host1');

   ADMIN flush_table('greptime_physical_table');

   DROP TABLE wal_reset;
   ```

4. Set `overwrite_entry_start_id` back to `false` and restart the Datanode, so that it reports any later gap in the WAL. If it still reports `OffsetOutOfRange`, a Region was missed: set the option to `true` again and repeat step 3 for that Region.
5. For Metric Engine, query the logical tables that were created or altered shortly before the failure. Their definitions may have been in the deleted records. If a query returns `RegionId ... not found` or `No field named ...`, [reconcile](/user-guide/deployments-administration/maintenance/table-reconciliation.md) the database:

   ```sql no-run
   ADMIN reconcile_database('public');
   ```

   Wait until `ADMIN procedure_state('<procedure_id>')` returns `Done`. The missing logical tables are then available again in the physical table. A column whose definition was lost is removed from the table, so add it again with `ALTER TABLE`. Then load the lost rows.
6. Correct the retention of the WAL topics as described in [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#required-settings-and-limitations).

### Kafka is unavailable

**Symptom**: Writes wait or time out, and the Datanode log contains `Failed to connect to broker` or `Failed to get the latest offset, topic: ...`. Queries continue to work.

**Fix**: Restore the Kafka brokers. Writes resume without a restart of GreptimeDB. A write that timed out on the client can still have been applied. For an append-only table, check for the rows before you send them again.

## Cluster

### Metadata storage is unreachable

**Symptom**: Requests fail with `Internal error: 1003` or `Unsupported operation: get stream from a distributed table`, and DDL statements fail. On Metasrv, the log contains one of the following messages:

- `Failed to connect to Etcd` or `Failed to execute via Etcd`
- `Failed to create mysql pool`
- `Failed to create connection pool for Postgres`
- `Metasrv has no leader at this moment`

**Check**: Without a Metasrv leader, Datanodes cannot renew the Region leases. About 10 seconds later, writes fail, and the Datanode log contains `lease is expired, convert region to follower`. Queries on recently used tables can continue until the metadata cached on the Frontend expires.

1. Check that the metadata storage is running and that Metasrv can connect to it with the configured address and credentials.
2. Check that at least one Metasrv is running, and that Datanodes and Frontends can reach its gRPC port (default `3002`).

**Fix**: Restore the metadata storage or the network. The cluster resumes without a restart, and data files and the WAL are unaffected. If the metadata is lost, follow [Recover a Cluster from a Metadata Snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md).

### `The requested meta node is not leader`

**Symptom**: A Metasrv admin request returns HTTP `503` with this message.

**Fix**: Send the request to the leader. `GET /admin/leader` on any Metasrv returns its gRPC address.

### Datanode does not start

**Check**: Read the last `ERROR` lines before the exit, and find the message in this table:

| Message | See |
| --- | --- |
| `Failed to run object storage probe` | [Object storage errors](#object-storage-errors) |
| `OffsetOutOfRange` | [Kafka `OffsetOutOfRange`](#kafka-offsetoutofrange) |
| `Empty region directory`, `is corrupted` | [Region errors](#region-errors) |
| `Ask leader timeout`, `No leader, should ask leader first` | [Metadata storage is unreachable](#metadata-storage-is-unreachable) |

### Region errors

| Message | Cause | Fix |
| --- | --- | --- |
| `Empty region directory, region_id: ..., region_dir: ...` | The metadata lists a Region whose data is missing, usually after a metadata restore | Start the Datanode in [recovery mode](/user-guide/deployments-administration/maintenance/recovery-mode.md), and then [reconcile the tables](/user-guide/deployments-administration/maintenance/table-reconciliation.md) |
| `Region ... is corrupted, reason: ...` | The files of the Region do not match the metadata. After a metadata restore, a new table can have reused an existing table ID | Stop DDL and writes, and check the [next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md) |
| `Failed to request datanode, required: 1, but only 0 available` | No live Datanode is registered on Metasrv, so tables cannot be created | Start the Datanodes and check their connection to Metasrv |

### `Manager is pasued`

**Symptom**: A DDL or `ADMIN` statement fails with this message. The spelling is that of the server.

**Fix**: The Procedure Manager is paused. [Resume it](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md#resume-procedure-manager) after the maintenance that required the pause, and wait 10 seconds before you retry.
