---
keywords: [migrate from ClickHouse, ClickHouse,GreptimeDB,write data, export data, import data,migration]
description: Step-by-step guide on migrating from ClickHouse to GreptimeDB, including data model adjustments, table structure reconstruction,, exporting and importing data.
---

# Migrate from ClickHouse

This guide provides a detailed explanation on how to smoothly migrate your business from ClickHouse to GreptimeDB. It covers pre-migration preparation, data model adjustments, table structure reconstruction, dual-write assurance, and specific methods for data export and import, aiming to achieve a seamless system transition.


## Pre-Migration Notes

- **Compatibility**
  Although GreptimeDB is SQL protocol compatible, the two databases have fundamental differences in data modeling, index design, and compression mechanisms. Be sure to refer to the [SQL compatibility](/reference/sql/compatibility.md) documentation and official [modeling guidelines](/user-guide/deployments-administration/performance-tuning/design-table.md) to refactor table structures and data flows during migration.

- **Data Model Differences**
  ClickHouse is a general-purpose big data analytics engine, while GreptimeDB is optimized for time-series, metrics, and log observability scenarios. There are differences in their data models, index systems, and compression algorithms, so it’s important to take these differences and the actual business scenario into account during model design and compatibility considerations.

---

## Refactoring Data Model and Table Structure

### Time Index
- ClickHouse tables do not always have a `time index` field. During migration, you need to clearly select the primary time field for your business to serve as the time index and specify it when creating the table in GreptimeDB. For example, typical log or trace print times.
- The time precision (such as second, millisecond, microsecond, etc.) should be assessed based on real-world requirements. You can later widen it to a finer unit with [`ALTER TABLE ... MODIFY COLUMN`](/reference/sql/alter.md#modify-column-type), but not to a coarser one.

### Primary Key and Wide Table Recommendations
- Primary Key: corresponds to `ORDER BY` in ClickHouse, without the timestamp column. Store identifiers such as log IDs, user IDs, and UUIDs as fields with a skipping index, which filters on them at lower cost than the primary key.
- Wide Table vs. Multiple Tables: For multiple metrics collected at the same observation point (such as on the same host), it’s better to use a wide table, which improves batch write efficiency and compression ratio.

### Deduplication
MergeTree keeps every inserted row, including rows with the same `ORDER BY` values. By default, GreptimeDB keeps one row for each combination of primary key and time index, and a later write replaces the earlier one. Choose the behavior for each table:

- **Metrics**: Keep the default, and include every column that identifies a series in the primary key. Writing the same sample again does not add a row.
- **Logs, traces, and events**: Create an append-only table with `'append_mode' = 'true'`. Several rows can share the same primary key and timestamp, and an append-only table keeps all of them. Append-only tables do not support `DELETE`; set a TTL to expire old data.

See [Deduplication and append-only](/user-guide/deployments-administration/performance-tuning/design-table.md#deduplication-and-append-only) for details.

### Index Planning
- Inverted Index: Build indexes for low-cardinality columns to improve filter efficiency.
- Skipping Index:  Use as needed; Used when certain values are sparse or querying specific values that occur infrequently within large datasets.
- Fulltext Index: Use it for text that you search by keyword, such as log messages. For exact lookups on IDs, use a skipping index.
- Read [Data Index](/user-guide/manage-data/data-index.md) for more info.

### Partitioning Table
ClickHouse supports table partitioning via the `PARTITION BY` syntax. GreptimeDB provides a similar feature with a different syntax; see the [table sharding](/user-guide/deployments-administration/manage-data/table-sharding.md) documentation for details.

### TTL
GreptimeDB supports TTL (Time-to-live) through the table option `ttl`. For more information, please refer to [Manage data retention with TTL policies](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies). Set a TTL that covers the historical data you import; expired rows are deleted.

### Example Table

Example ClickHouse table structure:
```sql no-run
CREATE TABLE example (
 timestamp DateTime,
 host String,
 app String,
 metric String,
 value Float64
 ) ENGINE = MergeTree()
 ORDER BY (timestamp, host, app, metric);
```

Recommended table structure after migrating to GreptimeDB:
```sql only=http,mysql
CREATE TABLE example (
 `timestamp` TIMESTAMP NOT NULL,
 host STRING,
 app STRING INVERTED INDEX,
 `metric` STRING INVERTED INDEX,
 `value` DOUBLE,
 PRIMARY KEY (host, app, `metric`),
 TIME INDEX (`timestamp`)
 );
```

`timestamp`, `metric`, and `value`, as well as `service` and `status` in the tables below, are reserved keywords in GreptimeDB, so the statements quote them. Backticks work over HTTP and the MySQL protocol. Over the PostgreSQL protocol, use double quotes instead, for example `"timestamp"`.

> The choice of primary key and the granularity of the time index should be carefully planned based on your business's data volume and query scenarios. Keep `host` in the primary key of this table: rows from different hosts that share the other key columns and the timestamp would otherwise overwrite each other.

---

### Migrating Typical Log Tables

> GreptimeDB already provides built-in modeling for otel log ingestion, so please refer to the [official documentation](/user-guide/ingest-data/for-observability/opentelemetry.md#logs).

Common ClickHouse log table structure:
```sql no-run
CREATE TABLE logs
 (
 timestamp      DateTime,
 host           String,
 service        String,
 log_level      String,
 log_message    String,
 trace_id       String,
 span_id        String,
 INDEX inv_idx(log_message)  TYPE ngrambf_v1(4, 1024, 1, 0) GRANULARITY 1
 ) ENGINE = MergeTree
 ORDER BY (timestamp, host, service);
```

Recommended GreptimeDB table structure:
- Time index: `timestamp` (precision set based on logging frequency)
- Primary key: `host`, `service` (fields often used in queries/aggregations)
- Field columns: `log_message`, `trace_id`, `span_id` (high-cardinality, unique identifiers, or raw content)

```sql only=http,mysql
CREATE TABLE logs (
 `timestamp` TIMESTAMP NOT NULL,
 host STRING,
 `service` STRING,
 log_level STRING,
 log_message STRING FULLTEXT INDEX WITH (
        backend = 'bloom',
        analyzer = 'English',
        case_sensitive = 'false'
    ),
 trace_id STRING SKIPPING INDEX,
 span_id STRING SKIPPING INDEX,
 PRIMARY KEY (host, `service`),
 TIME INDEX (`timestamp`)
 ) WITH ('append_mode' = 'true');
```

**Notes:**
- `host` and `service` serve as common query filters and are included in the primary key to optimize filtering. If there are very many hosts, you might not want to include `host` in the primary key but instead create a skip index.
- `log_message` is treated as raw content with a full-text index created. If you want the full-text index to take effect during queries, you also need to adjust your SQL query syntax. Please refer to [the log query documentation](/user-guide/logs/fulltext-search.md) for details
- Since `trace_id` and `span_id` are mostly high-cardinality fields, it is not recommended to use them in the primary key, but skip indexes have been added.

---

### Migrating Typical Traces Tables

> GreptimeDB also provides built-in modeling for otel trace ingestion, please read the [official documentation](/user-guide/ingest-data/for-observability/opentelemetry.md#traces).

Common ClickHouse trace table structure design:
```sql no-run
CREATE TABLE traces (
 timestamp DateTime,
 trace_id String,
 span_id String,
 parent_span_id String,
 service String,
 operation String,
 duration UInt64,
 status String,
 tags Map(String, String)
 ) ENGINE = MergeTree()
 ORDER BY (timestamp, trace_id, span_id);
```

Recommended GreptimeDB table structure:
- Time index: `timestamp` (e.g., collection/start time)
- Primary key: `service`, `operation` (commonly filtered/aggregated properties)
- Field columns: `trace_id`, `span_id`, `parent_span_id`, `duration`, `tags` (high-cardinality or Map type)

```sql only=http,mysql
CREATE TABLE traces (
 `timestamp` TIMESTAMP NOT NULL,
 `service` STRING,
 operation STRING,
 `status` STRING,
 trace_id STRING SKIPPING INDEX,
 span_id STRING SKIPPING INDEX,
 parent_span_id STRING SKIPPING INDEX,
 duration DOUBLE,
 tags STRING,    -- If this is structured JSON, either store it as-is or use the pipeline to parse fields
 PRIMARY KEY (`service`, operation),
 TIME INDEX (`timestamp`)
 ) WITH ('append_mode' = 'true');
```

**Notes:**
- `service` and `operation` serve as primary key, which supports filtering and aggregating by service or operation.
- `trace_id`, `span_id`, and `parent_span_id` use skip indexes but are not part of the primary key.
- High-cardinality fields are set as fields for efficient writes. For complex properties like `tags`, [JSON storage](/reference/sql/data-types.md#json-type-experimental) or string is recommended, and they can be expanded using GreptimeDB’s ETL - [Pipeline](/user-guide/logs/use-custom-pipelines.md) if necessary.
- Depending on overall business volume, consider whether to partition traces into multiple tables (such as in massive multi-service environments).

---

## Dual-write Strategy for Safe Migration

During the migration, have the application write to both ClickHouse and GreptimeDB so the two systems run in parallel and you can compare them before cutting over.

Dual-write is not a transaction across the two databases. Each write can succeed on one side and fail on the other, which leaves a gap or a duplicate rather than an identical copy. Plan for that:

- Record every failed write with enough context to replay it, and retry each destination independently. Check that the row is actually missing before replaying it: an [append-only table](/user-guide/manage-data/overview.md#avoid-updating-data-by-creating-table-with-append_mode-option) keeps duplicate rows instead of merging them by primary key and time index, so retrying a write that did land leaves a second copy.
- Fix a cutoff — a timestamp or a source offset — that separates what the historical export covers from what dual-write covers, so the two do not overlap or leave a hole between them.
- Reconcile before switching over: compare row counts and aggregates per time window rather than assuming the two sides match.

---

## Exporting and Importing Historical Data

1. **Enable dual-write, then fix a cutoff**
Start writing to both ClickHouse and GreptimeDB, and note the instant dual-write became live. Use **that same instant** as the cutoff `C` for every export below, so the historical export covers `timestamp < C` and dual-write covers everything from `C` onward.

Do not pick a cutoff later than the moment dual-write started: rows written in between would be delivered by dual-write *and* matched by the export, and would arrive twice unless the destination table deduplicates on its primary key and time index. This split also assumes rows carry a timestamp at or after the moment they are written; late or backfilled data with older timestamps still lands on both sides.

2. **Data export from ClickHouse**
Use ClickHouse’s native command to export data as CSV, TSV, Parquet, or other formats. For example:
```sh
clickhouse client --date_time_output_format=iso --query="SELECT * FROM example WHERE timestamp < toDateTime('2024-04-26 00:00:00', 'UTC') INTO OUTFILE 'example.csv' FORMAT CSVWithNames"
```
The ISO format writes the times in UTC, whatever time zone the ClickHouse column or server uses. The exported CSV will look like:
```csv
"timestamp","host","app","metric","value"
"2024-04-25T10:00:00Z","host01","nginx","cpu_usage",12.7
"2024-04-25T10:00:00Z","host02","redis","cpu_usage",8.4
"2024-04-25T10:00:00Z","host03","postgres","cpu_usage",15.3
"2024-04-25T10:01:00Z","host01","nginx","cpu_usage",12.5
"2024-04-25T10:01:00Z","host01","nginx","mem_usage",1034.5
"2024-04-25T10:01:00Z","host02","redis","mem_usage",876.2
"2024-04-25T10:01:00Z","host03","postgres","mem_usage",1145.2
"2024-04-25T10:02:00Z","host01","nginx","disk_io",120.3
"2024-04-25T10:02:00Z","host02","redis","disk_io",95.1
"2024-04-25T10:02:00Z","host03","postgres","disk_io",134.7
"2024-04-25T10:03:00Z","host02","redis","mem_usage",874
"2024-04-25T10:04:00Z","host03","postgres","cpu_usage",15.1
```

3. **Data import into GreptimeDB**
> The table must be created in GreptimeDB before importing data.

GreptimeDB currently supports batch data import via SQL commands or [REST API](/user-guide/protocols/http.md#post-sql-statements). For large datasets, import in batches.
Use the [`COPY FROM` command](/reference/sql/copy.md#copy-from) to import.

On a standalone instance, place the file in the `copy` directory under the GreptimeDB data directory (`<data_home>/copy`) and reference it by relative path:
```sql no-run
COPY example FROM 'example.csv' WITH (FORMAT = 'CSV');
```

On a cluster, upload the file to object storage and import it from there:
```sql no-run
COPY example FROM 's3://<bucket>/example.csv' WITH (FORMAT = 'CSV')
CONNECTION (REGION = '<region>', ACCESS_KEY_ID = '<access-key-id>', SECRET_ACCESS_KEY = '<secret-access-key>');
```

For an append-only table, import into a staging table first, so that a failed import can be repeated:
```sql no-run
CREATE TABLE logs_import LIKE logs;
COPY logs_import FROM 'logs.csv' WITH (FORMAT = 'CSV');
SELECT count(*) FROM logs_import;
```

Compare the count with ClickHouse. If it differs, run `TRUNCATE TABLE logs_import` and import into the staging table again. When the counts match, copy the rows:
```sql no-run
INSERT INTO logs SELECT * FROM logs_import;
```

Run the `INSERT` once: a second run writes every row again. If it fails or the connection is lost, keep the staging table, confirm that the statement is no longer running, and check which rows are already in `logs`. Then copy only the missing rows.

To read local files from another directory, see [Migrate local SQL file access](/user-guide/deployments-administration/migrate-local-sql-file-access.md).

Alternatively, you can convert the CSV to standard INSERT statements for batch import.

---

## Validation and Cutover

Compare the row count per hour in both databases. In ClickHouse:

```sql no-run
SELECT toStartOfHour(timestamp, 'UTC') AS h, count(), uniqExact((timestamp, host, app, metric))
FROM example
GROUP BY h
ORDER BY h;
```

In GreptimeDB:

```sql no-run
SELECT date_trunc('hour', `timestamp`) AS h, count(*)
FROM example
GROUP BY h
ORDER BY h;
```

For an append-only table, compare `count(*)` with `count()`. For a table that deduplicates, compare it with `uniqExact` over the primary key and time index columns.

Keep dual-write on while you switch reads to GreptimeDB. After all reads use GreptimeDB, stop writing to ClickHouse.

---

## Frequently Asked Questions and Optimization Tips

### What if SQL/types are incompatible?
  Before migration, audit all query SQL and rewrite or translate as necessary, referring to the [official documentation](/user-guide/query-data/sql.md) (especially for [log query](/user-guide/logs/fulltext-search.md)) for any incompatible syntax or data types.

### How do I efficiently import very large datasets in batches?
  For large tables or full historical data, export and import by partition or shard as appropriate. Monitor write speed and import progress closely.

### How should high-cardinality fields be handled?
  Store them as fields and create a [skipping index](/user-guide/manage-data/data-index.md#skipping-index) for point lookups. Add them to the primary key when you need to order or deduplicate by them.

### How should wide tables be planned?
  For each monitoring entity or collection endpoint, consolidate all metrics into a single table. For example, use a `host_metrics` table to store all server statistics.

---

If you need a more detailed migration plan or example scripts, please provide the specific table structure and data volume. The [GreptimeDB official community](https://github.com/orgs/GreptimeTeam/discussions) will offer further support. Welcome to join the [Greptime Slack](http://greptime.com/slack).
