---
keywords: [migrate from Loki, Loki push API, log migration, Grafana Alloy, log pipelines]
description: Guide to migrating from Loki to GreptimeDB, including Loki-compatible ingestion, dual-write cutover, data model mapping, and pipeline-based log parsing.
---

# Migrate from Loki

This guide explains how to migrate Loki log ingestion to GreptimeDB.
GreptimeDB supports the Loki push API for log ingestion, so existing Loki-compatible writers can send logs to GreptimeDB with minimal configuration changes.

The Loki-compatible endpoint in GreptimeDB is for ingestion.
For querying and dashboards, use GreptimeDB SQL, [full-text search](/user-guide/logs/fulltext-search.md), the [GreptimeDB Dashboard](/getting-started/installation/greptimedb-dashboard.md), and the [Grafana integration](/user-guide/integrations/grafana.md) instead of LogQL.

## Before you start the migration

Review the current Loki deployment and decide how logs should be stored in GreptimeDB:

* Identify every writer that sends logs to Loki, such as Grafana Alloy, OpenTelemetry Collector, Promtail, Fluent Bit, Vector, or custom clients.
* Plan the target GreptimeDB database and table name. If no table header is provided, GreptimeDB writes Loki logs to `loki_logs`.
* Review Loki stream labels. GreptimeDB stores labels as tag columns, which form the primary key and suit common filters such as service, environment, and log level. Extract identifiers such as request IDs, user IDs, and trace IDs into field columns with a pipeline, and add a [skipping index](/user-guide/manage-data/data-index.md#skipping-index) to look them up quickly.
* Decide whether raw log lines are enough or whether you need a GreptimeDB pipeline to parse log lines into structured columns.
* Plan historical migration. GreptimeDB does not import Loki chunk or index files directly; migrate historical logs by replaying from the original log sources, archives, or exported records through GreptimeDB's log ingestion APIs.

For new collector changes, [Grafana Alloy](/user-guide/integrations/alloy.md) is recommended.
If you still run an existing Loki-compatible client, you can retarget it to GreptimeDB by changing the Loki push URL and adding GreptimeDB headers.

## Migration steps

### Configure the GreptimeDB Loki endpoint

Send Loki push requests to:

```text
http{s}://<host>:4000/v1/loki/api/v1/push
```

Use the following GreptimeDB-specific headers:

| Header | Required | Description |
| --- | --- | --- |
| `X-Greptime-DB-Name` | No | Target database name. The default is `public`. |
| `X-Greptime-Log-Table-Name` | No | Target log table name. The default is `loki_logs`. |
| `Authorization` | Depends on deployment | Basic authentication with Base64-encoded `<username>:<password>`. |
| `X-Greptime-Pipeline-Name` or `X-Greptime-Log-Pipeline-Name` | No | Pipeline name for parsing Loki entries before insertion. |

GreptimeDB accepts the same Loki push body shapes:

* `Content-Type: application/x-protobuf`: a Snappy-compressed Loki `PushRequest`.
* `Content-Type: application/json`: a JSON body with a top-level `streams` array.

The following JSON request is useful for a quick connectivity check:

```bash
curl -X POST "http://localhost:4000/v1/loki/api/v1/push" \
  -H "Content-Type: application/json" \
  -H "X-Greptime-DB-Name: public" \
  -H "X-Greptime-Log-Table-Name: loki_demo_logs" \
  --data-raw '{
    "streams": [
      {
        "stream": {
          "job": "api",
          "env": "prod"
        },
        "values": [
          ["1731748568804293888", "request completed", {"trace_id": "abc"}]
        ]
      }
    ]
  }'
```

### Dual-write to Loki and GreptimeDB

During migration, write to both Loki and GreptimeDB until you have validated ingestion, retention, dashboards, and alerts.

The following Alloy example keeps the existing Loki sink and adds GreptimeDB as a second Loki-compatible sink:

```hcl
loki.source.file "app" {
  targets = [
    {__path__ = "/var/log/app/*.log"},
  ]
  forward_to = [loki.process.app.receiver]

  file_match {
    enabled = true
  }
}

loki.process "app" {
  forward_to = [
    loki.write.existing_loki.receiver,
    loki.write.greptimedb.receiver,
  ]

  stage.static_labels {
    values = {
      job = "app",
      env = "prod",
    }
  }
}

loki.write "existing_loki" {
  endpoint {
    url = "http://loki:3100/loki/api/v1/push"
  }
}

loki.write "greptimedb" {
  endpoint {
    url = "http://greptimedb:4000/v1/loki/api/v1/push"
    headers = {
      "X-Greptime-DB-Name"        = "public",
      "X-Greptime-Log-Table-Name" = "loki_app_logs",
    }

    basic_auth {
      username = "<greptime_user>"
      password = "<greptimedb_password>"
    }
  }
}
```

If your collector already has a Loki output, keep its labels and processing stages unchanged at first.
Only change the GreptimeDB sink URL, database header, table header, and authentication settings.
This example follows the Loki component pattern in the [Grafana Alloy guide](/user-guide/ingest-data/for-observability/alloy.md): `loki.source.file` reads files, `loki.process` keeps label processing in the Loki pipeline, and `loki.write.endpoint` carries the GreptimeDB URL, custom headers, and optional Basic authentication.
Because the example uses a glob pattern in `__path__`, `file_match` enables Alloy's built-in file discovery so the pattern is expanded to matching files. If you use an exact file path, you can omit `file_match`. `file_match` requires Alloy 1.12 or later.

### Validate the direct ingestion data model

Without a pipeline, GreptimeDB stores Loki entries in a raw log table:

| Loki data | GreptimeDB column |
| --- | --- |
| Entry timestamp | `greptime_timestamp` time index |
| Log line | `line` field |
| Structured metadata | `structured_metadata` JSON field |
| Stream labels | String tag columns |

For direct ingestion, let GreptimeDB create the table on the first write.
Do not pre-create the direct-ingest table with SQL to specify label columns.
Labels are dynamic and become tag columns in the generated schema.
If you need a custom schema, use a pipeline and create the table from the pipeline configuration.

Use SQL to verify the result:

```sql
DESC loki_app_logs;

SELECT greptime_timestamp, line, job, env, structured_metadata
FROM loki_app_logs
ORDER BY greptime_timestamp DESC
LIMIT 10;
```

You can also check that the table is recognized as Loki log data:

```sql
SELECT table_schema, table_name, signal_type, source
FROM information_schema.table_semantics
WHERE table_name = 'loki_app_logs';
```

You can also open the [GreptimeDB Dashboard](/getting-started/installation/greptimedb-dashboard.md) at `http://<host>:4000/dashboard` and use **Logs Query** to query the ingested logs.

### Parse Loki log lines with a pipeline

Use a GreptimeDB pipeline when the Loki log line contains JSON, logfmt, Nginx access logs, or another structured format that should become queryable columns.
If you use an AI coding agent to create the pipeline, you can give it the [`greptimedb-pipeline` Skill](/faq-and-others/vibecoding.md#greptimedb-skills) so it can generate, dry-run, and refine the pipeline configuration.

When `X-Greptime-Pipeline-Name` or `X-Greptime-Log-Pipeline-Name` is present, GreptimeDB sends each Loki entry through the pipeline with these input fields:

| Pipeline input field | Description |
| --- | --- |
| `greptime_timestamp` | Loki entry timestamp. |
| `loki_line` | Original Loki log line. |
| `loki_label_<name>` | Loki stream label value. |
| `loki_metadata_<name>` | Loki structured metadata value. |

For example, suppose Alloy reads the following ZooKeeper log file:

```text
2015-08-25 11:23:58,959 - WARN  [LearnerHandler-/10.10.34.11:45441:Leader@574] - Committing zxid 0xf00000000 from /10.10.34.13:2888 not first!
2015-08-25 11:23:58,960 - WARN  [LearnerHandler-/10.10.34.11:45441:Leader@576] - First is 0x0
2015-08-25 11:23:58,960 - INFO  [LearnerHandler-/10.10.34.11:45441:Leader@598] - Have quorum of supporters; starting up and setting last processed zxid: 0xf00000000
2015-08-25 11:26:27,891 - INFO  [/10.10.34.13:3888:QuorumCnxManager$Listener@493] - Received connection request /10.10.34.12:57513
2015-08-25 11:26:27,897 - INFO  [WorkerReceiver[myid=3]:FastLeaderElection@542] - Notification: 2 (n.leader), 0xd0000001b (n.zxid), 0x1 (n.round), LOOKING (n.state), 2 (n.sid), 0xd (n.peerEPoch), LEADING (my state)
2015-08-25 11:26:27,898 - INFO  [WorkerReceiver[myid=3]:FastLeaderElection@542] - Notification: 3 (n.leader), 0xd0000001b (n.zxid), 0x3 (n.round), LOOKING (n.state), 2 (n.sid), 0xe (n.peerEPoch), LEADING (my state)
2015-08-25 11:26:28,138 - INFO  [LearnerHandler-/10.10.34.12:38330:LearnerHandler@263] - Follower sid: 2 : info : org.apache.zookeeper.server.quorum.QuorumPeer$QuorumServer@7761c32f
2015-08-25 11:26:28,159 - INFO  [LearnerHandler-/10.10.34.12:38330:LearnerHandler@318] - Synchronizing with Follower sid: 2 maxCommittedLog=0x0 minCommittedLog=0x0 peerLastZxid=0xd0000001b
2015-08-25 11:26:28,159 - INFO  [LearnerHandler-/10.10.34.12:38330:LearnerHandler@395] - Sending SNAP
2015-08-25 11:26:28,159 - INFO  [LearnerHandler-/10.10.34.12:38330:LearnerHandler@419] - Sending snapshot last zxid of peer is 0xd0000001b  zxid of leader is 0xf00000000sent zxid of db as 0xf00000000
```

Create a pipeline that extracts the ZooKeeper timestamp, level, thread, source line, and message:

```yaml
# zk_pipeline.yaml
version: 2
processors:
  - regex:
      fields:
        - loki_line, zk
      patterns:
        - '^(?<timestamp>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},\d{3}) - (?<level>[A-Z]+)\s+\[(?<thread>.*)@(?<source_line>\d+)\] - (?<message>.*)$'
      ignore_missing: true
  - date:
      fields:
        - zk_timestamp
      formats:
        - "%Y-%m-%d %H:%M:%S,%3f"
      timezone: "UTC"
  - select:
      fields:
        - zk_timestamp
        - zk_level
        - zk_thread
        - zk_source_line
        - zk_message
        - loki_label_job
        - loki_label_env
transform:
  - field: zk_timestamp
    type: time
    index: timestamp
  - fields:
      - zk_level
      - loki_label_job
      - loki_label_env
    type: string
    tag: true
  - field: zk_thread
    type: string
    index: inverted
  - field: zk_source_line
    type: int32
  - field: zk_message
    type: string
    index: fulltext
```

The sample timestamps do not include a time zone. Set `timezone` to the time zone used by the log producer.

Upload the pipeline:

```bash
curl -X POST "http://localhost:4000/v1/pipelines/zk_logs" \
  -F "file=@zk_pipeline.yaml"
```

Then add the pipeline header to the GreptimeDB Loki sink:

```hcl
loki.write "greptimedb" {
  endpoint {
    url = "http://greptimedb:4000/v1/loki/api/v1/push"
    headers = {
      "X-Greptime-DB-Name"        = "public",
      "X-Greptime-Log-Table-Name" = "loki_zookeeper_logs",
      "X-Greptime-Pipeline-Name"  = "zk_logs",
    }
  }
}
```

When Alloy sends the ZooKeeper log file through this sink, GreptimeDB applies the pipeline before inserting rows into `loki_zookeeper_logs`.

After writing through the pipeline, query the structured columns:

```sql
SELECT
  zk_timestamp,
  loki_label_job AS job,
  loki_label_env AS env,
  zk_level,
  zk_thread,
  zk_source_line,
  zk_message
FROM loki_zookeeper_logs
WHERE zk_level = 'WARN'
ORDER BY zk_timestamp DESC
LIMIT 10;
```

For full-text search on parsed message fields, see [Full-Text Search](/user-guide/logs/fulltext-search.md).

### Rewrite LogQL queries in SQL

The following examples query a `loki_app_logs` table that was written without a pipeline and has the stream labels `app` and `level`.

A stream selector or a line filter becomes a condition in the `WHERE` clause:

| LogQL | SQL condition |
| --- | --- |
| `{app="api"}` | `app = 'api'` |
| `{app="api", level!="info"}` | `` app = 'api' AND `level` != 'info' `` |
| `{app=~"api\|web"}` | `app ~ '^(api\|web)$'` |
| `\|= "timeout"` | `line LIKE '%timeout%'` |
| `!= "healthz"` | `line NOT LIKE '%healthz%'` |
| `\|~ "timeout\|refused"` | `line ~ 'timeout\|refused'` |
| `!~ "healthz\|metrics"` | `line !~ 'healthz\|metrics'` |
| `\|~ "(?i)connection"` | `line ILIKE '%connection%'` |
| `\| trace_id="t7"` (structured metadata) | `json_get_string(structured_metadata, 'trace_id') = 't7'` |
| `\| json \| status >= 500` | `json_get_int(parse_json(line), 'status') >= 500` |

The replacements for `| json` in this section apply to streams in which every line is a JSON object. `parse_json` returns an error for any other line that the query reads. If a stream also contains plain text, replace `parse_json(line)` with the following expression, which returns `NULL` for the plain-text lines:

```sql no-run
CASE WHEN line LIKE '{%}' THEN parse_json(line) END
```

A metric query becomes an aggregation:

| LogQL | SQL |
| --- | --- |
| `sum by (level) (count_over_time({app="api"}[1h]))` | `` SELECT `level`, count(*) AS total FROM loki_app_logs WHERE app = 'api' AND greptime_timestamp > now() - '1 hour'::INTERVAL GROUP BY `level` `` |
| `topk(3, sum by (path) (count_over_time({app="api"} \| json [1h])))` | `SELECT json_get_string(parse_json(line), 'path') AS path, count(*) AS total FROM loki_app_logs WHERE app = 'api' AND greptime_timestamp > now() - '1 hour'::INTERVAL GROUP BY path ORDER BY total DESC LIMIT 3` |
| `quantile_over_time(0.95, {app="api"} \| json \| unwrap duration_ms [1h]) by (level)` | `` SELECT `level`, approx_percentile_cont(json_get_float(parse_json(line), 'duration_ms'), 0.95) AS p95 FROM loki_app_logs WHERE app = 'api' AND greptime_timestamp > now() - '1 hour'::INTERVAL GROUP BY `level` `` |
| `sum(count_over_time({app="api", level="error"}[1h])) / sum(count_over_time({app="api"}[1h]))` | `` SELECT count(CASE WHEN `level` = 'error' THEN 1 END)::DOUBLE / count(*) AS error_ratio FROM loki_app_logs WHERE app = 'api' AND greptime_timestamp > now() - '1 hour'::INTERVAL `` |

For a query over time, such as `sum by (level) (rate({app="api"} |= "timeout" [5m]))` with a step of one minute, use a [range query](/reference/sql/range.md). `RANGE` is the window of the LogQL query, and `ALIGN` is its step:

```sql only=http,mysql
SELECT
  greptime_timestamp,
  `level`,
  count(*) RANGE '5m' / 300.0 AS logs_per_second
FROM loki_app_logs
WHERE app = 'api'
  AND line LIKE '%timeout%'
  AND greptime_timestamp > now() - '1 hour'::INTERVAL
ALIGN '1m' BY (`level`)
ORDER BY greptime_timestamp, `level`;
```

A range query labels each window with its start time, and LogQL uses the end time. Shift one of the results by the window length when you compare the two charts.

To count each row in only one window, group the rows with `date_bin('5 minutes'::INTERVAL, greptime_timestamp)` instead.

To speed up searches in `line`, add a full-text index:

```sql
ALTER TABLE loki_app_logs
MODIFY COLUMN line
SET FULLTEXT INDEX WITH (analyzer = 'English', case_sensitive = 'false', backend = 'bloom');
```

Then search for whole words with [`matches_term(line, 'timeout')`](/user-guide/logs/fulltext-search.md), which uses the index to skip data that does not contain the word.

If you query the same JSON fields often, extract them into columns with a [pipeline](#parse-loki-log-lines-with-a-pipeline); filters and aggregations then read these columns directly.

### Migrate historical logs

For a full historical migration, replay data into GreptimeDB rather than copying Loki storage files.
Common approaches include:

* Replay from the original log files or object-storage archives with Alloy, Vector, Fluent Bit, or custom scripts.
* Export selected Loki query results into newline-delimited records, convert them to Loki push JSON, and write them to GreptimeDB.
* Backfill only the retention window that must remain searchable after cutover, then rely on dual-write for new data.

Import one time range at a time through a staging table, so that you can check each range and repeat a failed import:

1. After dual write has created `loki_app_logs`, create the staging table:

   ```sql
   CREATE TABLE loki_app_logs_import LIKE loki_app_logs;
   ```

2. Replay the logs with their original timestamps and with `X-Greptime-Log-Table-Name` set to `loki_app_logs_import`. In Alloy, run the backfill as a separate process with its own configuration file and an empty `--storage.path`, so that the historical logs do not go to the dual-write sinks and the live collector keeps its file positions. Set `__path__` to the files of this range. `stage.timestamp` takes the time from the log line; without it, each entry gets the time at which Alloy reads it. The following example is for lines that start with an RFC 3339 timestamp:

   ```hcl
   loki.source.file "backfill" {
     targets = [
       {__path__ = "/var/log/app/archive/*.log"},
     ]
     forward_to = [loki.process.backfill.receiver]

     file_match {
       enabled = true
     }
   }

   loki.process "backfill" {
     forward_to = [loki.write.backfill.receiver]

     stage.regex {
       expression = "^(?P<time>\\S+)"
     }

     stage.timestamp {
       source = "time"
       format = "RFC3339Nano"
     }

     stage.static_labels {
       values = {
         job = "app",
         env = "prod",
       }
     }
   }

   loki.write "backfill" {
     endpoint {
       url = "http://greptimedb:4000/v1/loki/api/v1/push"
       headers = {
         "X-Greptime-DB-Name"        = "public",
         "X-Greptime-Log-Table-Name" = "loki_app_logs_import",
       }

       basic_auth {
         username = "<greptime_user>"
         password = "<greptimedb_password>"
       }
     }
   }
   ```

3. Compare the row count with the source. If the counts differ, stop the backfill process, run `TRUNCATE TABLE loki_app_logs_import`, and start the backfill again with a new, empty `--storage.path`. Alloy records in this directory how far it has read each file, and skips those lines if you reuse the directory.

4. Copy the rows that are older than the start of dual write. Replace the timestamp with your start time in UTC, and keep the `Z` suffix so that the session time zone does not change it. The columns here are those of the Alloy example; list all columns of your own table on both sides:

   ```sql
   INSERT INTO loki_app_logs (greptime_timestamp, line, structured_metadata, job, env, filename)
   SELECT greptime_timestamp, line, structured_metadata, job, env, filename
   FROM loki_app_logs_import
   WHERE greptime_timestamp < '2026-12-15T08:00:00Z';
   ```

   The two statements list the columns by name because each new label adds a column at the end of its table, so the column order of the two tables can differ. If the staging table has a label column that `loki_app_logs` does not have, add the column to `loki_app_logs` first:

   ```sql no-run
   ALTER TABLE loki_app_logs ADD COLUMN IF NOT EXISTS <label> STRING;
   ```

5. After the `INSERT` succeeds, empty the staging table:

   ```sql
   TRUNCATE TABLE loki_app_logs_import;
   ```

If the `INSERT` in step 4 fails or the connection is lost, some or all of the rows can already be in `loki_app_logs`. Keep the staging table. If the connection was lost, the original `INSERT` can still be running on the server: wait until [`SHOW PROCESSLIST`](/reference/sql/show.md#show-processlist) no longer lists it, because overlapping copies insert duplicate rows.

Then run the following statement, which copies only the missing rows. It can be repeated after the previous run has ended. List the same columns as in step 4:

```sql
INSERT INTO loki_app_logs (greptime_timestamp, line, structured_metadata, job, env, filename)
SELECT greptime_timestamp, line, structured_metadata, job, env, filename
FROM (
  SELECT greptime_timestamp, line, structured_metadata, job, env, filename,
    row_number() OVER (
      PARTITION BY greptime_timestamp, line, structured_metadata, job, env, filename
      ORDER BY greptime_timestamp
    ) AS copy_number
  FROM loki_app_logs_import
  WHERE greptime_timestamp < '2026-12-15T08:00:00Z'
  EXCEPT
  SELECT greptime_timestamp, line, structured_metadata, job, env, filename,
    row_number() OVER (
      PARTITION BY greptime_timestamp, line, structured_metadata, job, env, filename
      ORDER BY greptime_timestamp
    ) AS copy_number
  FROM loki_app_logs
  WHERE greptime_timestamp < '2026-12-15T08:00:00Z'
) AS missing_rows;
```

`copy_number` numbers log records with identical content, so every record is kept. For a large table, add the start of the imported range to both `WHERE` clauses.

Repeat steps 2 to 5 for each time range, and then drop the staging table.

### Cut over reads and writes

Before disabling Loki writes, validate:

* Recent logs are present in GreptimeDB for every important service, namespace, and environment.
* Row counts or sampled records match Loki for the same time windows. Loki stores entries with the same labels, timestamp, and line once, so compare distinct entries if the collector retried requests.
* GreptimeDB retention settings match the required log retention period.
* Dashboards and alerts have been moved from LogQL to SQL or GreptimeDB log queries.
* Full-text or skipping indexes exist for the columns used by frequent searches.

After validation, remove the Loki sink from the collector configuration and keep the GreptimeDB sink as the only log destination.

## Troubleshooting

### Unsupported content type

Set `Content-Type` to `application/x-protobuf` for Loki protobuf push clients or `application/json` for JSON requests.

### Protobuf decode or Snappy errors

Loki protobuf push bodies must be Snappy-compressed.
Do not send raw protobuf bytes without Snappy compression.

### Missing labels in GreptimeDB

Check the collector processing stages before `loki.write`.
Only labels that remain on the Loki stream when the request is sent become GreptimeDB tag columns.

### Table schema mismatch

For direct Loki ingestion, let GreptimeDB auto-create the table.
If you need a custom schema, use a pipeline and generate or create the table from the pipeline configuration.

## Related documentation

* [Loki protocol](/user-guide/ingest-data/for-observability/loki.md)
* [Grafana Alloy](/user-guide/ingest-data/for-observability/alloy.md)
* [Manage Pipelines](/user-guide/logs/manage-pipelines.md)
* [Full-Text Search](/user-guide/logs/fulltext-search.md)
