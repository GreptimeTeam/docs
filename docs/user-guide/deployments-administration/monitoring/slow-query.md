---
keywords: [GreptimeDB slow query, slow query log, slow query monitoring, slow query configuration]
description: Guide on configuring and using slow query logging in GreptimeDB for monitoring. 
---

# Slow Query (Experimental)

GreptimeDB provides a slow query log to help you find and fix slow queries. By default, the slow queries are output to the system table `greptime_private.slow_queries` with `30s` threshold and `1.0` sample ratio with `90d` TTL.

The table is created when the first slow query is recorded. For its columns, see [slow_queries](/reference/sql/greptime-private/slow_queries.md).

The following query lists the slowest queries of the last hour. `cost` is in milliseconds:

```sql
SELECT timestamp, cost, query
FROM greptime_private.slow_queries
WHERE timestamp > now() - '1 hour'::INTERVAL
ORDER BY cost DESC
LIMIT 10;
```

In cluster mode, you can configure the slow query in frontend configs (same as in standalone mode), for example:

```toml
[slow_query]
## Whether to enable slow query log.
enable = true

## The record type of slow queries. It can be `system_table` or `log`.
## If `system_table` is selected, the slow queries will be recorded in a system table `greptime_private.slow_queries`.
## If `log` is selected, the slow queries will be logged in a log file `greptimedb-slow-queries.*`.
record_type = "system_table"

## The threshold of slow query. It can be human readable time string, for example: `10s`, `100ms`, `1s`.
threshold = "30s"

## The sampling ratio of slow query log. The value should be in the range of (0, 1]. For example, `0.1` means 10% of the slow queries will be logged and `1.0` means all slow queries will be logged.
sample_ratio = 1.0

## The TTL of the `slow_queries` system table. Default is `90d` when `record_type` is `system_table`.
ttl = "90d"
```

If you use the Helm chart to deploy GreptimeDB, you can configure the slow query in the `values.yaml` file, for example:

```yaml
slowQuery:
  enable: true
  recordType: "system_table"
  threshold: "30s"
  sampleRatio: "1.0"
  ttl: "90d"
```

With `record_type = "log"`, slow-query output is independent of `logging.level`. It goes to stdout when `logging.append_stdout = true`, and to `greptimedb-slow-queries.*` files when `logging.enable_file_logging = true`. Set `logging.enable_file_logging = false` to disable file output.

When `logging.dir` is empty, standalone uses `<data_home>/logs` and frontend uses `./greptimedb_data/logs`. Output uses the format and file-retention settings in `[logging]`.
