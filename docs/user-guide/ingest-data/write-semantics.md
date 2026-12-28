---
keywords: [write semantics, retry, idempotent writes, deduplication, append-only, partial failure, durability, WAL]
description: What a successful write means in GreptimeDB, which requests can be resent safely, how each protocol reports partial failures, and how the WAL mode affects durability.
---

# Write Semantics

When GreptimeDB acknowledges a write, the rows are in the Write-Ahead Log (WAL) and in memory, and the next query returns them.
By default, a table keeps one row for each combination of primary key and time index, so a client can resend a request after a timeout without creating duplicate rows. Tables created for logs and traces are append-only and keep every row they receive.

## Can I safely retry?

After a timeout or a lost connection, resend the same request with the same timestamps. The type of the target table determines the result:

| Write path | Table created on first write | Result of resending the same request |
| --- | --- | --- |
| Prometheus Remote Write | Deduplicating | No duplicates |
| OTLP metrics | Deduplicating | No duplicates |
| InfluxDB line protocol | Deduplicating (`merge_mode = 'last_non_null'`) | No duplicates if each line has a timestamp |
| OpenTSDB | Deduplicating | No duplicates |
| gRPC Unary and Stream | Deduplicating | No duplicates |
| gRPC Bulk | Create the table first | Depends on the table |
| SQL `INSERT` | Create the table first | Depends on the table |
| OTLP traces | Append-only | Rows are stored again |
| OTLP logs | Append-only | Rows are stored again |
| Loki push, Elasticsearch `_bulk`, Splunk HEC, `/v1/ingest` with a pipeline | Append-only | Rows are stored again |

To check an existing table, run `SHOW CREATE TABLE`. The table is append-only if the output contains `append_mode = 'true'`.

### Deduplicating tables

A resent row has the same primary key and time index as the stored row, so queries return one row.
The [merge mode](/user-guide/deployments-administration/performance-tuning/design-table.md#data-updating-and-merging) determines how the field values are combined.

Set the timestamp in the client. If a statement or line omits it, GreptimeDB fills in the arrival time, and the resent row becomes a second row.

### Append-only tables

An append-only table skips deduplication, so scans have no merge cost, and two events that share a timestamp are both kept.
Choose one of the following approaches when a resend must not leave extra rows:

- **Remove duplicates in the query.** A span is identified by `trace_id` and `span_id`:

  ```sql
  SELECT DISTINCT ON (trace_id, span_id) *
  FROM opentelemetry_traces
  WHERE trace_id = '<trace_id>';
  ```

- **Deduplicate in the table.** If each record carries a unique ID, create the table without `append_mode` before the first write, and include the ID in the primary key. Data written through a pipeline, including Elasticsearch `_bulk` with `pipeline_name`, follows the settings of the existing table. In the pipeline, keep the ID field and define it as a tag. For `_bulk`, the ID must be in the document body, because `_id` in the action metadata is not stored. See [Update documents by ID](/user-guide/migrate-to-greptimedb/migrate-from-elasticsearch.md#update-documents-by-id):

  ```sql only=http,mysql
  CREATE TABLE audit_events (
    ts TIMESTAMP(9) TIME INDEX,
    event_id STRING,
    `message` STRING,
    PRIMARY KEY (event_id)
  );
  ```

- **Import in batches.** For a backfill, import each time range into an empty staging table, check the row count, and copy the rows with `INSERT INTO <table> (<columns>) SELECT <columns> FROM <staging_table>`. List the columns, because `SELECT *` matches them by position, and the order can differ between tables whose columns are added automatically. If loading the staging table fails, run `TRUNCATE TABLE` on it and load the range again. If the final copy fails or its result is unknown, keep the staging table, confirm that the original `INSERT` has ended, and copy only the missing rows, as shown in [Migrate from Loki](/user-guide/migrate-to-greptimedb/migrate-from-loki.md#migrate-historical-logs).

### Automatic retries

Some components retry without involving the application:

- Prometheus and other Remote Write senders retry `5xx` responses. GreptimeDB returns `504` when a Remote Write request times out, so the sender resends the samples, and the table keeps one copy.
- The [Go SDK](/user-guide/ingest-data/for-iot/grpc-sdks/go.md) makes up to three attempts for a Unary write by default. Configure the attempts with `WithRetry`. Stream and Bulk writes are not retried.
- In a cluster, the Frontend retries failed writes to Datanodes. Configure the retries with [`write_retry`](/user-guide/deployments-administration/configuration.md#frontend-only-configuration).

## What a success response means

GreptimeDB responds after it appends the rows to the WAL and writes them to memory. There is no refresh interval: a query that starts after the response reads the rows.

| Write path | Success | What it covers |
| --- | --- | --- |
| SQL over HTTP, MySQL, or PostgreSQL | HTTP `200` or an affected-row count | All rows of the statement |
| gRPC Unary | Affected-row count | All tables in the request |
| gRPC Stream | Response to closing the stream | All messages sent on the stream. Close the stream to receive the acknowledgment. |
| gRPC Bulk | Affected-row count for the batch | All rows of the batch |
| Prometheus Remote Write | HTTP `204` | All samples. Remote Write 2.0 also returns the counts in the `X-Prometheus-Remote-Write-*-Written` headers. |
| OTLP metrics and traces | HTTP `200` without `partial_success` | All data points or spans |
| OTLP logs | HTTP `200` | All log records |
| InfluxDB line protocol | HTTP `204` | All lines |
| Loki push and `/v1/ingest` | HTTP `200` | The number of rows in `affectedrows` |
| Elasticsearch `_bulk` | HTTP `200` with `"errors": false` | The request was parsed and processed. Compare the stored row count with the number of documents sent. |

[Server-side write batching](/user-guide/deployments-administration/performance-tuning/write-batching.md) keeps this guarantee: GreptimeDB responds after it writes the batch. Keep `PENDING_ROWS_BATCH_SYNC` at its default. With `false`, GreptimeDB responds before the batch is written, and the client does not receive later storage errors.

## Partial failures

An error response does not always mean that nothing was stored. GreptimeDB rejects invalid data that it finds before writing starts, but a request can also fail after some of its tables or batches are stored:

| Write path | What is stored when part of the request is invalid | What to do |
| --- | --- | --- |
| SQL `INSERT ... VALUES` | The statement with the invalid row stores nothing. Earlier statements in the same request stay stored. | Fix the row and resend from the failed statement. |
| SQL `INSERT ... SELECT` | Rows are written in batches. Batches written before the error stay stored. | For append-only tables, check which rows are stored and insert only the missing ones. For deduplicating tables, fix the query and run it again. |
| gRPC Unary | The table with invalid data stores nothing. Other tables in the request can already be stored. | Send one table per request when writing to append-only tables. For deduplicating tables, fix the data and resend the request. |
| gRPC Stream | Messages before the failed one stay stored. Messages after the failed one are not stored. If the failed message contains several tables, some of them can already be stored. | Send one table per message when writing to append-only tables, and resend from the failed message. |
| gRPC Bulk | A batch with a value of the wrong type stores nothing. | Fix the data and resend the batch. |
| Prometheus Remote Write | A request with a series that has no metric name stores nothing. If the table of one metric has an incompatible schema, GreptimeDB returns `400`, and samples of other metrics can be stored. | Fix the table schema. Prometheus does not resend a request that receives `400`. |
| OTLP metrics | Valid data points are stored. The response is `200` with `partial_success.rejected_data_points`, or `400` if all points are rejected. | Alert on rejected data points in the collector or SDK. |
| OTLP traces | Valid spans are stored. The response is `200` with `partial_success.rejected_spans`, or `400` if all spans are rejected. | Alert on rejected spans in the collector or SDK. |
| InfluxDB line protocol | A request with a line that has no fields stores nothing. If a field type conflicts with an existing table, that table stores nothing, and other tables in the request can already be stored. | Fix the line and resend the request. For append-only tables, resend only the tables that were not stored. |
| Loki push | Valid entries are stored. Entries with an invalid timestamp are skipped. | Compare `affectedrows` with the number of entries sent. |
| `/v1/ingest` with a pipeline | If a record fails in the pipeline, the request stores nothing. With `skip_error=true`, valid records are stored and failed records are skipped. | Fix the record and resend the request. With `skip_error=true`, compare `affectedrows` with the number of records sent. |
| Elasticsearch `_bulk` | A request with invalid JSON, or with an action other than `create` or `index`, stores nothing. A document whose field type conflicts with the table is skipped. | Use a [pipeline](/user-guide/logs/use-custom-pipelines.md) that converts each field to a fixed type. A value that cannot be converted then rejects the request with an error. Compare the stored row count with the number of documents sent. |

In a [partitioned table](/user-guide/deployments-administration/manage-data/table-sharding.md), each Region commits its rows independently. If a write fails in one Region, resend the whole request; a deduplicating table keeps one copy of the rows that other Regions already stored.

Before you resend data to an append-only table after an error, check which rows each table already contains. For a deduplicating table, resend the rows with the same primary key and timestamp.

## Timeouts

GreptimeDB can finish a write after the client stops waiting for it. After a `408`, a `504`, or a gRPC deadline error, follow [Can I safely retry?](#can-i-safely-retry).

By default, the server does not set a time limit for HTTP requests (`http.timeout = "0s"`). To set one for a single request, send the [`X-Greptime-Timeout`](/user-guide/protocols/http.md#timeout) header.

## Durability at acknowledgment

The WAL mode determines where the rows are when the client receives the success response:

| WAL mode | State at acknowledgment | After a process crash | After a sudden node failure |
| --- | --- | --- | --- |
| [Local WAL](/user-guide/deployments-administration/wal/local-wal.md) (default) | Written to the WAL file, which is fsynced every `sync_period` (`5s`) | Kept | Kept up to the last fsync |
| Local WAL with `sync_write = true` | Fsynced to the WAL file | Kept | Kept on the volume |
| [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md) (Kafka) | Acknowledged by all in-sync replicas of the Kafka topic | Kept | Kept in Kafka |
| [Object store WAL](/user-guide/deployments-administration/wal/object-store-wal.md) with `ack_mode = "durable"` (default) | Stored in the object store | Kept | Kept |
| Object store WAL with `ack_mode = "enqueued"` | Queued for upload | Kept up to the last upload | Kept up to the last upload |
| [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md), or WAL disabled with `skip_wal` | In memory | Kept up to the last flush | Kept up to the last flush |

Data that has been flushed to SST files is kept in every mode.

Choose the mode by the failure that acknowledged writes must survive:

- **Process crashes and restarts**: use the default local WAL.
- **Sudden node failure**: use the local WAL with `sync_write = true` on a persistent volume, or use Remote WAL. For Remote WAL, set `replication_factor` to `3` on Metasrv and `min.insync.replicas` to `2` on the Kafka topics, so that each acknowledged write is on at least two brokers.
- **Data that can be ingested again from its source**: disable the WAL for a [table](/reference/sql/create.md#create-a-table-with-wal-disabled) or for a [single request](/user-guide/protocols/http.md#disable-wal-for-a-single-write-request) to remove the WAL cost.
