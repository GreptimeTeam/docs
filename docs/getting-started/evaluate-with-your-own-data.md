---
keywords: [evaluation, compression ratio, storage size, proof of concept, benchmark]
description: Measure the compressed size of logs in GreptimeDB and run typical queries, first with sample data and then with your own.
---

# Evaluate with Your Own Data

Measure how much space logs take in GreptimeDB and run typical log queries. Start with the sample data to see the expected results, then repeat the steps with your own logs.

## Load the sample

Follow [Sample Data](./sample-data.md) to load the `sample` database, and connect to it with a MySQL client. The `logs` table holds 100,000 lines, which are 18,319,011 bytes of uncompressed NDJSON.

## Measure the compressed size

Write the data in memory to disk, then read the size of the table:

```sql
ADMIN flush_table('logs');
```

```sql
SELECT
  sum(r.region_rows) AS row_count,
  sum(r.sst_size) AS sst_bytes,
  sum(r.index_size) AS index_bytes
FROM information_schema.region_statistics r
JOIN information_schema.tables t ON r.table_id = t.table_id
WHERE t.table_schema = database() AND t.table_name = 'logs';
```

```text varies
+-----------+-----------+-------------+
| row_count | sst_bytes | index_bytes |
+-----------+-----------+-------------+
|    100000 |    397790 |           0 |
+-----------+-----------+-------------+
```

Divide the raw size by `sst_bytes` to get the compression ratio: 18,319,011 / 397,790 is about 46. The sample is generated and its messages are uniform, so measure your own logs for a sizing decision.

`index_bytes` is `0` because the table that GreptimeDB created has no indexes. If you add [indexes](/user-guide/manage-data/data-index.md), count both values.

## Run typical queries

Recent logs of one service:

```sql
SELECT ts, level, message
FROM logs
WHERE service = 'payment'
ORDER BY ts DESC
LIMIT 5;
```

```text
+-------------------------+-------+----------------------------------+
| ts                      | level | message                          |
+-------------------------+-------+----------------------------------+
| 2026-12-01 00:59:59.845 | INFO  | payment accepted order_id=409844 |
| 2026-12-01 00:59:59.525 | INFO  | payment accepted order_id=695639 |
| 2026-12-01 00:59:59.125 | INFO  | payment accepted order_id=300192 |
| 2026-12-01 00:59:58.805 | INFO  | payment accepted order_id=907955 |
| 2026-12-01 00:59:58.405 | INFO  | payment accepted order_id=882924 |
+-------------------------+-------+----------------------------------+
```

Keyword search:

```sql
SELECT count(*) FROM logs WHERE matches_term(message, 'timeout');
```

```text
+----------+
| count(*) |
+----------+
|      326 |
+----------+
```

Row count and p95 latency per 10 minutes. The payment timeouts are visible in the window that starts at 00:20:

```sql
SELECT
  date_bin('10 minutes'::INTERVAL, ts) AS time_window,
  count(*) AS row_count,
  round(approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)) AS p95_ms
FROM logs
WHERE service = 'payment'
GROUP BY time_window
ORDER BY time_window;
```

```text
+---------------------+-----------+--------+
| time_window         | row_count | p95_ms |
+---------------------+-----------+--------+
| 2026-12-01 00:00:00 |      1666 |    163 |
| 2026-12-01 00:10:00 |      1667 |    164 |
| 2026-12-01 00:20:00 |      1667 |   3142 |
| 2026-12-01 00:30:00 |      1666 |    162 |
| 2026-12-01 00:40:00 |      1667 |    163 |
| 2026-12-01 00:50:00 |      1667 |    162 |
+---------------------+-----------+--------+
```

Run a query several times, because later runs can be served from cache. Prefix it with `EXPLAIN ANALYZE` to see the time spent in each operator.

## Use your own logs

1. Export a representative sample to `my-logs.ndjson`, one JSON object per line, in this form:

   ```json
   {"ts":1796083200000,"service":"payment","level":"INFO","message":"payment accepted","duration_ms":87.0}
   {"ts":1796083201000,"service":"payment","level":"ERROR","message":"provider timeout","duration_ms":3000.5,"trace_id":"abc123"}
   ```

   - Every line has the timestamp field. GreptimeDB rejects a request that contains a line without it.
   - A field has the same type on every line. If a number can have a fraction, write whole values as `87.0`.
   - Other fields can differ between lines. A missing field is read back as `NULL`.

   To check the format with a few lines first, load them into a separate table, so that the row count and size in the next steps cover only your file.

   Record the number of lines and bytes:

   ```shell
   wc -l -c my-logs.ndjson
   ```

2. Load the file. Replace `ts` with the name of your timestamp field, and `ms` with its unit. For ISO 8601 and other formats, see [`custom_time_index`](/reference/pipeline/built-in-pipelines.md#specify-time-index).

   ```shell
   gzip -c my-logs.ndjson |
     curl "http://localhost:4000/v1/ingest?db=public&table=my_logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
       -H "Content-Type: application/x-ndjson" -H "Content-Encoding: gzip" --data-binary @-
   ```

   The request limit is 64 MB by default. Split a larger file and send the parts one by one.

3. Connect to the `public` database and run the queries on this page with `my_logs` and your column names. The row count should equal the number of lines from step 1.

4. To compare with your current system, use its disk usage for the same logs. Then remove the table:

   ```sql no-run
   DROP TABLE my_logs;
   ```

For Parquet, CSV, or ORC files, [query them in place](/user-guide/query-data/query-external-data.md), or create a table and import them with [`COPY FROM`](/reference/sql/copy.md#copy-from).

For metrics, add GreptimeDB as a second [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md) target and run the same PromQL queries on both systems. To size a cluster, see [Capacity Plan](/user-guide/deployments-administration/capacity-plan.md).
