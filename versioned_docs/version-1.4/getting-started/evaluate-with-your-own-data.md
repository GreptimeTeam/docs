---
keywords: [evaluation, compression ratio, storage size, proof of concept, benchmark]
description: Load a sample of your own logs into GreptimeDB, measure its compressed size, and run typical queries.
---

# Evaluate with Your Own Data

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
