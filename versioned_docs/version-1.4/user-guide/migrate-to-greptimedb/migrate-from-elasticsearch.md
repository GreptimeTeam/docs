---
keywords: [migrate from Elasticsearch, Elasticsearch bulk API, Query DSL to SQL, Filebeat, Logstash, Vector, log migration, ELK]
description: Migrate logs from Elasticsearch to GreptimeDB, including _bulk ingestion, schema and index design, dual write, historical import, Query DSL to SQL mappings, cutover, and rollback.
---

# Migrate from Elasticsearch

This guide explains how to migrate logs from Elasticsearch to GreptimeDB.
GreptimeDB accepts the Elasticsearch `_bulk` API, so Filebeat, Logstash, Vector, and other clients keep sending logs after you change the endpoint and the index name. Queries move from Query DSL to SQL.

GreptimeDB stores logs as compressed columns in object storage. Compared with raw logs on block storage, storage cost drops by up to 50x. See [Why GreptimeDB](/user-guide/concepts/why-greptimedb.md).

| What you use in Elasticsearch | After migration | What to change |
| --- | --- | --- |
| `_bulk` ingestion from Filebeat, Logstash, Vector, or Telegraf | Works as is | Change the endpoint and the index name, and turn off template and ILM setup |
| Indexes and mappings | Tables, created on the first write | Define the column types and indexes in a [pipeline](/user-guide/logs/manage-pipelines.md) |
| Ingest pipelines | GreptimeDB pipelines | Rewrite the processors |
| Daily indexes and ILM deletion | One table with a [TTL](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies) | Set the TTL on the table or the database |
| Query DSL, KQL, and Lucene queries | SQL | [Rewrite the queries](#rewrite-query-dsl-in-sql) |
| Kibana | [Grafana](/user-guide/integrations/grafana.md) and the [GreptimeDB Dashboard](/getting-started/installation/greptimedb-dashboard.md) | Rebuild the dashboards |
| Alerts | Grafana alerting on SQL queries | Rebuild the rules |
| Existing documents | Exported with Logstash and sent through `_bulk` | [Import them by time range](#migrate-historical-logs) |

## Before you start the migration

- [Install GreptimeDB](/getting-started/installation/overview.md), and note the HTTP address, the database name, and the credentials. The examples use `localhost:4000` and the `public` database. They quote column names with backticks. Over the PostgreSQL protocol, use double quotes.
- List the writers that send documents to Elasticsearch, and the dashboards, alerts, and applications that query it.
- Export the mapping of each index with `GET /<index>/_mapping`. The mapping is the starting point for the table schema.
- Decide how much history to import. In many log systems, dual write for one retention period is enough, and no import is needed.

## Design the table

Without a pipeline, GreptimeDB creates a column for each JSON field and uses the arrival time as the time index. This is enough for a first test.
For the migration, define a pipeline, so that the event time becomes the time index and each column has a fixed type.

### Map fields to columns

Use one table for each kind of log. Daily indexes such as `app-logs-2026.12.01` become one table, because GreptimeDB partitions data by time internally and expires it by TTL.

| Elasticsearch mapping | GreptimeDB column |
| --- | --- |
| `@timestamp` (`date`) | `TIMESTAMP` time index |
| `keyword` with few values that most queries filter on, such as service, environment, or level | `STRING` tag |
| `keyword` with many values, such as trace ID, request ID, or user ID | `STRING` field with a [skipping index](/user-guide/manage-data/data-index.md#skipping-index) |
| `text` | `STRING` field with a [full-text index](/user-guide/manage-data/data-index.md#full-text-index) |
| `integer`, `long` | `INT`, `BIGINT` |
| `float`, `double` | `FLOAT`, `DOUBLE` |
| `boolean` | `BOOLEAN` |

Tags form the primary key and determine the sort order of the data, so choose two or three that appear in most queries. See [Design your table schema](/user-guide/deployments-administration/performance-tuning/design-table.md).

### Create a pipeline

The rest of this guide uses application logs in the following format:

```json
{"@timestamp": "2026-12-01T00:00:01.500Z", "service": "checkout", "level": "error", "status": 500, "duration_ms": 184.2, "trace_id": "00000000000000a7", "user": "u3", "message": "Connection refused by upstream"}
```

Save the following pipeline as `app_logs.yaml`:

```yaml
version: 2
processors:
  - date:
      fields:
        - "@timestamp, ts"
      formats:
        - "%Y-%m-%dT%H:%M:%S%.fZ"
  - select:
      fields:
        - ts
        - service
        - level
        - status
        - duration_ms
        - trace_id
        - user
        - message
transform:
  - field: ts
    type: timestamp, ms
    index: timestamp
  - fields:
      - service
      - level
    type: string
    tag: true
  - field: status
    type: int32
  - field: duration_ms
    type: float64
  - field: trace_id
    type: string
    index: skipping
  - field: user
    type: string
  - field: message
    type: string
    index: fulltext
```

`select` keeps the listed fields and drops metadata that collectors add, such as `agent` and `host`.
A value that cannot be converted to the column type rejects the whole `_bulk` request with status `400`. To store `NULL` for such a value instead, add `on_failure: ignore` to the field.

If the documents contain nested objects, as in the Elastic Common Schema, copy the nested values to top-level fields with a `vrl` processor, and use the new names in `select` and `transform`:

```yaml
processors:
  - vrl:
      source: |
        .service_name = .service.name
        .log_level = .log.level
        .
```

Upload the pipeline:

```bash
curl -X POST "http://localhost:4000/v1/pipelines/app_logs" \
  -F "file=@app_logs.yaml"
```

### Create the table

GreptimeDB creates the table on the first write. To set a TTL or partition rules before that, generate the DDL from the pipeline:

```bash
curl "http://localhost:4000/v1/pipelines/app_logs/ddl?table=app_logs"
```

Add the options to the generated statement and run it:

```sql only=http,mysql
CREATE TABLE IF NOT EXISTS app_logs (
  ts TIMESTAMP(3) NOT NULL,
  `service` STRING NULL,
  `level` STRING NULL,
  `status` INT NULL,
  duration_ms DOUBLE NULL,
  trace_id STRING NULL SKIPPING INDEX WITH (type = 'BLOOM', granularity = '10240', false_positive_rate = '0.01'),
  `user` STRING NULL,
  `message` STRING NULL FULLTEXT INDEX WITH (analyzer = 'English', case_sensitive = 'false', backend = 'bloom'),
  TIME INDEX (ts),
  PRIMARY KEY (`service`, `level`)
) WITH (
  append_mode = 'true',
  ttl = '30d'
);
```

`append_mode = 'true'` keeps every document as its own row, which suits logs. If an application updates documents by ID, follow the next section before you create the table.

### Update documents by ID

GreptimeDB stores the document body and does not store the `_id` in the `_bulk` action metadata. To let a new version of a document replace the previous one, store the ID in a column:

1. Write the Elasticsearch document ID into the body of every document, for example as `doc_id`. Send updates as complete documents with the `index` action. The `update` and `delete` actions are rejected.
2. In the pipeline, add `doc_id` to the `select` list, and make it a tag. Use only fields that never change as the other tags. If `level` can change, for example, replace the first `fields` entry in `transform` with:

   ```yaml
     - fields:
         - service
         - doc_id
       type: string
       tag: true
     - field: level
       type: string
   ```

3. Generate the DDL again from the changed pipeline, remove `append_mode`, and create the table. The primary key contains the same columns as the tags: ``PRIMARY KEY (`service`, doc_id)``.
4. When you configure [dual write](#write-to-elasticsearch-and-greptimedb-at-the-same-time), set `_id` in the Elasticsearch output from the same field, so that the import later finds the same ID:
   - Logstash: add `document_id => "%{doc_id}"`.
   - Vector: add `id_key: doc_id` to the sink, and set `bulk.action` to `index`.

A row replaces the previous one when the timestamp and all primary key columns are the same, so an update must keep the original `@timestamp`. Without the ID in the primary key, different documents with the same tags and timestamp are stored as one row. See [Write semantics](/user-guide/ingest-data/write-semantics.md#deduplicating-tables).

## Write to Elasticsearch and GreptimeDB at the same time

Keep the Elasticsearch output and add GreptimeDB as a second one. Set the index name to the table name, `app_logs`, without a date suffix.

### Logstash

```
output {
  elasticsearch {
    hosts => ["http://elasticsearch:9200"]
    index => "app-logs"
  }
  elasticsearch {
    hosts => ["http://greptimedb:4000/v1/elasticsearch"]
    index => "app_logs"
    data_stream => false
    manage_template => false
    ilm_enabled => false
    parameters => {
      "pipeline_name" => "app_logs"
    }
    # user => "<username>"
    # password => "<password>"
  }
}
```

### Vector

```yaml
sinks:
  elasticsearch:
    type: elasticsearch
    inputs: [parsed_logs]
    endpoints: ["http://elasticsearch:9200"]
    bulk:
      action: create
      index: app-logs
  greptimedb:
    type: elasticsearch
    inputs: [parsed_logs]
    endpoints: ["http://greptimedb:4000/v1/elasticsearch"]
    api_version: v8
    bulk:
      action: create
      index: app_logs
    query:
      pipeline_name: app_logs
    healthcheck:
      enabled: false
```

The pipeline reads the event time from `@timestamp`. If your Vector events use `timestamp` instead, change the field name in the `date` processor.

### Filebeat

A Filebeat process has one output. For dual write, send Filebeat events to Logstash and use the two outputs shown above, or run a second Filebeat process with its own `--path.data` directory and the following output:

```yaml
output.elasticsearch:
  hosts: ["http://greptimedb:4000/v1/elasticsearch"]
  index: "app_logs"
  parameters:
    pipeline_name: app_logs

setup.ilm.enabled: false
setup.template.enabled: false
```

For more collector settings, see [Elasticsearch](/user-guide/ingest-data/for-observability/elasticsearch.md).

### Check the ingested rows

```sql only=http,mysql
SELECT ts, `service`, `level`, `message`
FROM app_logs
ORDER BY ts DESC
LIMIT 10;
```

Record the time when dual write started. The historical import covers the documents before this time.

## Migrate historical logs

Logstash can read documents from Elasticsearch and send them to GreptimeDB through the same pipeline.
Import one time range at a time into a staging table, and copy the rows to `app_logs` after the row count matches. A failed range can then be imported again without leaving duplicate rows in `app_logs`.

1. Create the staging table:

   ```sql only=http,mysql
   CREATE TABLE app_logs_import LIKE app_logs;
   ```

2. Save the following configuration as `import.conf`, and set the time range:

   ```
   input {
     elasticsearch {
       hosts => ["http://elasticsearch:9200"]
       index => "app-logs"
       query => '{"query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}}, "sort": ["_doc"]}'
     }
   }
   output {
     elasticsearch {
       hosts => ["http://greptimedb:4000/v1/elasticsearch"]
       index => "app_logs_import"
       data_stream => false
       manage_template => false
       ilm_enabled => false
       parameters => {
         "pipeline_name" => "app_logs"
       }
     }
   }
   ```

   To read several daily indexes, use a pattern such as `app-logs-*`.

3. Run the import with its own data directory, so that it can run next to the Logstash process that handles dual write. Logstash exits after it reads the last document:

   ```bash
   bin/logstash --path.data /tmp/logstash-import -f import.conf
   ```

4. Compare the row counts:

   ```bash
   curl "http://elasticsearch:9200/app-logs/_count" \
     -H "Content-Type: application/json" \
     -d '{"query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}}}'
   ```

   ```sql only=http,mysql
   SELECT count(*) FROM app_logs_import;
   ```

   If the counts differ, run `TRUNCATE TABLE app_logs_import` and import the range again.

5. Copy the rows:

   ```sql only=http,mysql
   INSERT INTO app_logs (ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`)
   SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
   FROM app_logs_import;
   ```

6. After the `INSERT` succeeds, empty the staging table:

   ```sql only=http,mysql
   TRUNCATE TABLE app_logs_import;
   ```

Repeat steps 2 to 6 for each time range.

For the range in which dual write started, `app_logs` already contains some of the rows. Replace the `INSERT` in step 5 with a statement that copies only the missing ones:

```sql only=http,mysql
INSERT INTO app_logs (ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`)
SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
FROM (
  SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`,
    row_number() OVER (
      PARTITION BY ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
      ORDER BY ts
    ) AS copy_number
  FROM app_logs_import
  EXCEPT
  SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`,
    row_number() OVER (
      PARTITION BY ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
      ORDER BY ts
    ) AS copy_number
  FROM app_logs
  WHERE ts >= '2026-12-15T00:00:00Z' AND ts < '2026-12-16T00:00:00Z'
) AS missing_rows;
```

`copy_number` numbers log records with identical content, so every record is kept. If an `INSERT` in step 5 was interrupted, keep the staging table, wait until [`SHOW PROCESSLIST`](/reference/sql/show.md#show-processlist) no longer lists it, and use this statement, with the time range of that import in the `WHERE` clause.

For a table that [updates documents by ID](#update-documents-by-id), change the import as follows:

- In `import.conf`, copy the document ID to `doc_id`. Replace the `input` block with the following blocks, and keep the `output` block:

  ```
  input {
    elasticsearch {
      hosts => ["http://elasticsearch:9200"]
      index => "app-logs"
      query => '{"query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}}, "sort": ["_doc"]}'
      docinfo => true
      docinfo_target => "[@metadata][doc]"
    }
  }
  filter {
    mutate {
      replace => { "doc_id" => "%{[@metadata][doc][_id]}" }
    }
  }
  ```

- Add `doc_id` to both column lists in step 5, and use that `INSERT` for every range, including the one in which dual write started. Rows that exist in both tables are stored once.
- The row that is written last replaces the earlier one. Pause updates to documents in the range from the start of step 3 until step 5 finishes, so that the import does not overwrite a newer version.

Drop the staging table after the last range:

```sql only=http,mysql
DROP TABLE app_logs_import;
```

## Rewrite Query DSL in SQL

Send SQL through the [MySQL](/user-guide/protocols/mysql.md), [PostgreSQL](/user-guide/protocols/postgresql.md), or [HTTP](/user-guide/protocols/http.md) protocol. SQL also covers operations that need client code with Query DSL, such as joining logs with traces.

### Filters

| Query DSL | SQL condition |
| --- | --- |
| `{"term": {"service": "cart"}}` | `` `service` = 'cart' `` |
| `{"terms": {"level": ["warn", "error"]}}` | `` `level` IN ('warn', 'error') `` |
| `{"range": {"status": {"gte": 500}}}` | `` `status` >= 500 `` |
| `{"range": {"@timestamp": {"gte": "now-1h"}}}` | `ts >= now() - '1 hour'::INTERVAL` |
| `{"exists": {"field": "user"}}` | `` `user` IS NOT NULL `` |
| `{"prefix": {"trace_id": "00000000000000a"}}` | `trace_id LIKE '00000000000000a%'` |
| `{"wildcard": {"service": {"value": "c*t"}}}` | `` `service` LIKE 'c%t' `` |
| `{"regexp": {"service": "ca.*\|sea.*"}}` | `` `service` ~ '^(ca.*\|sea.*)$' `` |
| `bool` with `must` or `filter` | `AND` |
| `bool` with `should` | `OR` |
| `bool` with `must_not` | `NOT`, `!=`, `NOT IN` |

A negated comparison such as `` `level` != 'info' `` skips rows in which the column is `NULL`, whereas `must_not` returns documents without the field. Add `` OR `level` IS NULL `` to include them.

### Full-text search

Elasticsearch lowercases text during analysis. Use `lower()` to get the same case-insensitive matches; the full-text index covers this form when `case_sensitive = 'false'`.

| Query DSL | SQL condition |
| --- | --- |
| `{"match": {"message": "connection"}}` | `` matches_term(lower(`message`), 'connection') `` |
| `{"match": {"message": "timeout refused"}}` | `` matches_term(lower(`message`), 'timeout') OR matches_term(lower(`message`), 'refused') `` |
| `{"match": {"message": {"query": "connection timeout", "operator": "and"}}}` | `` matches_term(lower(`message`), 'connection') AND matches_term(lower(`message`), 'timeout') `` |
| `{"match_phrase": {"message": "payment declined"}}` | `` matches_term(lower(`message`), 'payment declined') `` |

A log search usually sorts by time instead of by score:

```sql only=http,mysql
SELECT ts, `service`, `message`
FROM app_logs
WHERE `level` = 'error'
  AND matches_term(lower(`message`), 'connection')
  AND ts >= now() - '1 hour'::INTERVAL
ORDER BY ts DESC
LIMIT 100;
```

See [Full-Text Search](/user-guide/logs/fulltext-search.md) for the matching rules.

### Aggregations

| Aggregation | SQL |
| --- | --- |
| `terms` on `service`, `size: 10` | `` SELECT `service`, count(*) AS total FROM app_logs GROUP BY `service` ORDER BY total DESC LIMIT 10 `` |
| `date_histogram` with `fixed_interval: 30m` | `SELECT date_bin('30 minutes'::INTERVAL, ts) AS time_window, count(*) AS total FROM app_logs GROUP BY time_window ORDER BY time_window` |
| `terms` with a nested `avg` | `` SELECT `service`, avg(duration_ms) AS avg_duration FROM app_logs GROUP BY `service` `` |
| `stats` | `SELECT count(duration_ms), min(duration_ms), max(duration_ms), avg(duration_ms), sum(duration_ms) FROM app_logs` |
| `percentiles` at 95 and 99 | `SELECT approx_percentile_cont(duration_ms, 0.95), approx_percentile_cont(duration_ms, 0.99) FROM app_logs` |
| `cardinality` | `SELECT approx_distinct(trace_id) FROM app_logs` |
| `filter` | `` SELECT count(CASE WHEN `status` >= 500 THEN 1 END) FROM app_logs `` |

For aggregations that dashboards run repeatedly, compute the results as data arrives with [Flow](/user-guide/flow-computation/overview.md).

## Compare query results

Compare the number of documents and rows per hour over the same time range:

```bash
curl "http://elasticsearch:9200/app-logs/_search" \
  -H "Content-Type: application/json" \
  -d '{
    "size": 0,
    "query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}},
    "aggs": {"per_hour": {"date_histogram": {"field": "@timestamp", "fixed_interval": "1h"}}}
  }'
```

```sql only=http,mysql
SELECT date_bin('1 hour'::INTERVAL, ts) AS time_window, count(*) AS total
FROM app_logs
WHERE ts >= '2026-12-01T00:00:00Z' AND ts < '2026-12-02T00:00:00Z'
GROUP BY time_window
ORDER BY time_window;
```

If an hour differs, group both queries by `service` to find the writer that is missing. Then run the rewritten versions of your most important searches and aggregations in both systems.

## Cut over

1. Switch the dashboards, alerts, and applications to GreptimeDB.
2. Confirm that the per-hour counts match for the full retention period and that the TTL in GreptimeDB matches the retention policy.
3. Remove the Elasticsearch output from the collectors.
4. Keep the Elasticsearch cluster in read-only use until you no longer need to roll back, and then shut it down.

## Roll back

Until step 3 of the cutover, Elasticsearch receives all data. Point the dashboards, alerts, and applications back to Elasticsearch.

After step 3, Elasticsearch does not have the logs written since then. Add the Elasticsearch output to the collectors again before you switch the queries back. The newer logs remain in GreptimeDB and can be queried there.

## Related documentation

- [Elasticsearch ingestion](/user-guide/ingest-data/for-observability/elasticsearch.md)
- [Manage Pipelines](/user-guide/logs/manage-pipelines.md)
- [Data Index](/user-guide/manage-data/data-index.md)
- [Write semantics](/user-guide/ingest-data/write-semantics.md)
