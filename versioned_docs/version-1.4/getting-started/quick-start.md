---
title: "Quick Start"
keywords: [quick start, SQL, PromQL, create tables, insert data, query data, metrics, logs, traces, correlation, GreptimeDB dashboard]
description: Write metrics, logs, and traces to GreptimeDB with SQL, then correlate them in one query and run PromQL on the same data.
---

# Quick Start

Before proceeding, please ensure you have [installed GreptimeDB](./installation/overview.md).

This guide uses SQL to create tables, write metrics, logs, and traces, and correlate the three signals in one query. SQL is also GreptimeDB's management interface for creating tables, setting TTL policies, and configuring indexes.

:::tip Already running Prometheus, OpenTelemetry, Loki, or Elasticsearch?
You can start ingesting data immediately using your existing tools — no schema creation needed (GreptimeDB [creates tables automatically](/user-guide/ingest-data/overview.md#automatic-schema-generation)):
- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md)
- [OpenTelemetry (OTLP)](/user-guide/ingest-data/for-observability/opentelemetry.md)
- [Loki Protocol](/user-guide/ingest-data/for-observability/loki.md)
- [Elasticsearch](/user-guide/ingest-data/for-observability/elasticsearch/)

Continue with this guide to see what you can do with the data once it's in.
:::

**What this guide covers:**
- Write metrics with SQL and compare p95 latency across Pods
- Search logs by keyword with a full-text index
- **Correlate metrics, logs, and traces in a single query**
- Run PromQL over HTTP and inside SQL

The data is a small example from an online shop. The `payment` service runs in two Pods, and `payment-1` slows down at `2026-12-01 10:00:10`. All times are in UTC.

## Connect to GreptimeDB

Open the built-in Dashboard at `http://127.0.0.1:4000/dashboard` and run the SQL statements in this guide one at a time. You can also use a MySQL or PostgreSQL client:

```shell
mysql -h 127.0.0.1 -P 4002
```

```shell
psql -h 127.0.0.1 -p 4003 -d public
```

By default, [authentication](/user-guide/deployments-administration/authentication/overview.md) is off, and no username or password is required. For other ways to connect, see [Protocols](/user-guide/protocols/overview.md).

<AnchorAlias id="create-tables" />
<AnchorAlias id="normal-period-before-200010" />
<AnchorAlias id="anomalous-period-after-200010" />
<AnchorAlias id="metrics-table" />
<AnchorAlias id="write-data" />
<AnchorAlias id="query-data" />

## Write and query metrics

Create a table for the latency of gRPC calls, in milliseconds:

```sql
CREATE TABLE grpc_latencies (
  ts TIMESTAMP TIME INDEX,
  pod STRING,
  method_name STRING,
  latency DOUBLE,
  PRIMARY KEY (pod, method_name)
);
```

- `ts` is the [time index](/user-guide/concepts/data-model.md).
- `pod` and `method_name` are [Tag](/user-guide/concepts/data-model.md) columns, which identify a time series.
- `latency` is a [Field](/user-guide/concepts/data-model.md) column, which holds the measured value.

This guide creates tables with SQL. With protocols such as OpenTelemetry, Prometheus Remote Write, and InfluxDB Line Protocol, GreptimeDB [creates tables automatically](/user-guide/ingest-data/overview.md#automatic-schema-generation).

Insert 15 seconds of data for both Pods:

```sql
INSERT INTO grpc_latencies (ts, pod, method_name, latency) VALUES
  ('2026-12-01 10:00:06', 'payment-1', 'Charge', 103.0),
  ('2026-12-01 10:00:06', 'payment-2', 'Charge', 113.0),
  ('2026-12-01 10:00:07', 'payment-1', 'Charge', 103.5),
  ('2026-12-01 10:00:07', 'payment-2', 'Charge', 107.0),
  ('2026-12-01 10:00:08', 'payment-1', 'Charge', 104.0),
  ('2026-12-01 10:00:08', 'payment-2', 'Charge', 96.0),
  ('2026-12-01 10:00:09', 'payment-1', 'Charge', 104.5),
  ('2026-12-01 10:00:09', 'payment-2', 'Charge', 114.0),
  ('2026-12-01 10:00:10', 'payment-1', 'Charge', 150.0),
  ('2026-12-01 10:00:10', 'payment-2', 'Charge', 110.0),
  ('2026-12-01 10:00:11', 'payment-1', 'Charge', 200.0),
  ('2026-12-01 10:00:11', 'payment-2', 'Charge', 102.0),
  ('2026-12-01 10:00:12', 'payment-1', 'Charge', 1000.0),
  ('2026-12-01 10:00:12', 'payment-2', 'Charge', 108.0),
  ('2026-12-01 10:00:13', 'payment-1', 'Charge', 80.0),
  ('2026-12-01 10:00:13', 'payment-2', 'Charge', 111.0),
  ('2026-12-01 10:00:14', 'payment-1', 'Charge', 4200.0),
  ('2026-12-01 10:00:14', 'payment-2', 'Charge', 95.0),
  ('2026-12-01 10:00:15', 'payment-1', 'Charge', 90.0),
  ('2026-12-01 10:00:15', 'payment-2', 'Charge', 115.0),
  ('2026-12-01 10:00:16', 'payment-1', 'Charge', 3000.0),
  ('2026-12-01 10:00:16', 'payment-2', 'Charge', 95.0),
  ('2026-12-01 10:00:17', 'payment-1', 'Charge', 320.0),
  ('2026-12-01 10:00:17', 'payment-2', 'Charge', 115.0),
  ('2026-12-01 10:00:18', 'payment-1', 'Charge', 3500.0),
  ('2026-12-01 10:00:18', 'payment-2', 'Charge', 95.0),
  ('2026-12-01 10:00:19', 'payment-1', 'Charge', 100.0),
  ('2026-12-01 10:00:19', 'payment-2', 'Charge', 115.0),
  ('2026-12-01 10:00:20', 'payment-1', 'Charge', 2500.0),
  ('2026-12-01 10:00:20', 'payment-2', 'Charge', 95.0);
```

Compare the two Pods from `10:00:10`:

```sql
SELECT
  pod,
  round(approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY latency)) AS p95_latency,
  max(latency) AS max_latency
FROM grpc_latencies
WHERE ts >= '2026-12-01 10:00:10'
GROUP BY pod
ORDER BY pod;
```

```text
+-----------+-------------+-------------+
| pod       | p95_latency | max_latency |
+-----------+-------------+-------------+
| payment-1 |        4165 |        4200 |
| payment-2 |         115 |         115 |
+-----------+-------------+-------------+
```

The p95 latency of `payment-1` is 4165 ms, against 115 ms for `payment-2`.

### Filter by tags and time index

Read the latest values of `payment-1`:

```sql
SELECT *
FROM grpc_latencies
WHERE pod = 'payment-1' AND ts > '2026-12-01 10:00:15'
ORDER BY ts;
```

```text
+---------------------+-----------+-------------+---------+
| ts                  | pod       | method_name | latency |
+---------------------+-----------+-------------+---------+
| 2026-12-01 10:00:16 | payment-1 | Charge      |    3000 |
| 2026-12-01 10:00:17 | payment-1 | Charge      |     320 |
| 2026-12-01 10:00:18 | payment-1 | Charge      |    3500 |
| 2026-12-01 10:00:19 | payment-1 | Charge      |     100 |
| 2026-12-01 10:00:20 | payment-1 | Charge      |    2500 |
+---------------------+-----------+-------------+---------+
```

### Range query

Use a [range query](/reference/sql/range.md) to calculate the p95 latency in 5-second windows. `ts` is the start of each window:

```sql
SELECT
  ts,
  pod,
  approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY latency)
    RANGE '5s' AS p95_latency
FROM grpc_latencies
ALIGN '5s'
ORDER BY pod, ts;
```

```text
+---------------------+-----------+-------------+
| ts                  | pod       | p95_latency |
+---------------------+-----------+-------------+
| 2026-12-01 10:00:05 | payment-1 |       104.5 |
| 2026-12-01 10:00:10 | payment-1 |        4200 |
| 2026-12-01 10:00:15 | payment-1 |        3500 |
| 2026-12-01 10:00:20 | payment-1 |        2500 |
| 2026-12-01 10:00:05 | payment-2 |         114 |
| 2026-12-01 10:00:10 | payment-2 |         111 |
| 2026-12-01 10:00:15 | payment-2 |         115 |
| 2026-12-01 10:00:20 | payment-2 |          95 |
+---------------------+-----------+-------------+
```

<AnchorAlias id="logs-table" />
<AnchorAlias id="error-logs-during-the-anomaly" />
<AnchorAlias id="search-logs-by-keyword" />

## Write and search logs

Create a table for application logs:

```sql
CREATE TABLE app_logs (
  ts TIMESTAMP TIME INDEX,
  pod STRING,
  log_level STRING,
  log_msg STRING FULLTEXT INDEX WITH('case_sensitive' = 'false'),
  PRIMARY KEY (pod, log_level)
) WITH ('append_mode'='true');
```

- The [full-text index](/user-guide/manage-data/data-index.md#full-text-index) on `log_msg` speeds up keyword search.
- [`append_mode`](/user-guide/deployments-administration/performance-tuning/design-table.md#when-to-use-append-only-tables) keeps every row without deduplication, which suits logs.

Insert the logs of both Pods:

```sql
INSERT INTO app_logs (ts, pod, log_level, log_msg) VALUES
  ('2026-12-01 10:00:11', 'payment-1', 'INFO', 'payment accepted order_id=1003'),
  ('2026-12-01 10:00:12', 'payment-1', 'WARN', 'slow response from payment provider order_id=1005'),
  ('2026-12-01 10:00:12', 'payment-2', 'INFO', 'payment accepted order_id=1006'),
  ('2026-12-01 10:00:14', 'payment-1', 'ERROR', 'payment provider timeout order_id=1009'),
  ('2026-12-01 10:00:14', 'payment-2', 'INFO', 'payment accepted order_id=1010'),
  ('2026-12-01 10:00:16', 'payment-1', 'ERROR', 'payment provider timeout order_id=1013'),
  ('2026-12-01 10:00:16', 'payment-2', 'INFO', 'payment accepted order_id=1014'),
  ('2026-12-01 10:00:18', 'payment-1', 'ERROR', 'payment provider timeout order_id=1017'),
  ('2026-12-01 10:00:20', 'payment-1', 'ERROR', 'payment provider timeout order_id=1021');
```

Search for a keyword with the `@@` operator. For more search functions, see [Full-Text Search](/user-guide/logs/fulltext-search.md).

```sql
SELECT ts, pod, log_level, log_msg
FROM app_logs
WHERE lower(log_msg) @@ 'timeout'
ORDER BY ts;
```

```text
+---------------------+-----------+-----------+----------------------------------------+
| ts                  | pod       | log_level | log_msg                                |
+---------------------+-----------+-----------+----------------------------------------+
| 2026-12-01 10:00:14 | payment-1 | ERROR     | payment provider timeout order_id=1009 |
| 2026-12-01 10:00:16 | payment-1 | ERROR     | payment provider timeout order_id=1013 |
| 2026-12-01 10:00:18 | payment-1 | ERROR     | payment provider timeout order_id=1017 |
| 2026-12-01 10:00:20 | payment-1 | ERROR     | payment provider timeout order_id=1021 |
+---------------------+-----------+-----------+----------------------------------------+
```

<AnchorAlias id="traces-table" />
<AnchorAlias id="trace-spans-during-the-anomaly" />

## Write traces

Create a table for request spans. The [skipping index](/user-guide/manage-data/data-index.md#skipping-index) on `trace_id` speeds up lookups of a single trace:

```sql
CREATE TABLE traces (
  ts TIMESTAMP TIME INDEX,
  trace_id STRING SKIPPING INDEX,
  span_id STRING,
  parent_span_id STRING,
  service_name STRING,
  pod STRING,
  operation STRING,
  duration DOUBLE,
  status_code INT,
  PRIMARY KEY (service_name, pod)
) WITH ('append_mode'='true');
```

Each request has a `PlaceOrder` span in the `checkout` service and a `Charge` span in `payment`:

```sql
INSERT INTO traces (ts, trace_id, span_id, parent_span_id, service_name, pod, operation, duration, status_code) VALUES
  ('2026-12-01 10:00:12', 'trace1', 'span1', '', 'checkout', 'checkout-1', 'PlaceOrder', 1050.0, 0),
  ('2026-12-01 10:00:12', 'trace1', 'span2', 'span1', 'payment', 'payment-1', 'Charge', 1000.0, 0),
  ('2026-12-01 10:00:12', 'trace2', 'span3', '', 'checkout', 'checkout-1', 'PlaceOrder', 115.0, 0),
  ('2026-12-01 10:00:12', 'trace2', 'span4', 'span3', 'payment', 'payment-2', 'Charge', 108.0, 0),
  ('2026-12-01 10:00:14', 'trace3', 'span5', '', 'checkout', 'checkout-1', 'PlaceOrder', 4250.0, 2),
  ('2026-12-01 10:00:14', 'trace3', 'span6', 'span5', 'payment', 'payment-1', 'Charge', 4200.0, 2),
  ('2026-12-01 10:00:16', 'trace4', 'span7', '', 'checkout', 'checkout-1', 'PlaceOrder', 3060.0, 2),
  ('2026-12-01 10:00:16', 'trace4', 'span8', 'span7', 'payment', 'payment-1', 'Charge', 3000.0, 2),
  ('2026-12-01 10:00:18', 'trace5', 'span9', '', 'checkout', 'checkout-1', 'PlaceOrder', 3550.0, 2),
  ('2026-12-01 10:00:18', 'trace5', 'span10', 'span9', 'payment', 'payment-1', 'Charge', 3500.0, 2),
  ('2026-12-01 10:00:20', 'trace6', 'span11', '', 'checkout', 'checkout-1', 'PlaceOrder', 2560.0, 2),
  ('2026-12-01 10:00:20', 'trace6', 'span12', 'span11', 'payment', 'payment-1', 'Charge', 2500.0, 2);
```

## Correlate metrics, logs, and traces

The three signals are in one database, so one SQL query can join them. For each Pod and 5-second window, this query returns the p95 latency, the number of error logs, and the slow spans:

```sql
WITH
  metrics AS (
    SELECT
      ts, pod,
      approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY latency)
        RANGE '5s' AS p95_latency
    FROM grpc_latencies
    ALIGN '5s'
  ),
  logs AS (
    SELECT
      ts, pod,
      count(log_msg) RANGE '5s' AS num_errors
    FROM app_logs
    WHERE log_level = 'ERROR'
    ALIGN '5s'
  ),
  slow_traces AS (
    SELECT
      date_bin(INTERVAL '5' seconds, ts) AS ts,
      pod,
      count(*) AS slow_spans,
      max(duration) AS max_span_duration
    FROM traces
    WHERE service_name = 'payment' AND duration > 500
    GROUP BY 1, 2
  )
SELECT
  m.ts,
  m.pod,
  m.p95_latency,
  coalesce(l.num_errors, 0) AS num_errors,
  coalesce(t.slow_spans, 0) AS slow_spans,
  t.max_span_duration
FROM metrics m
LEFT JOIN logs l ON m.pod = l.pod AND m.ts = l.ts
LEFT JOIN slow_traces t ON m.pod = t.pod AND m.ts = t.ts
ORDER BY m.ts, m.pod;
```

```text
+---------------------+-----------+-------------+------------+------------+-------------------+
| ts                  | pod       | p95_latency | num_errors | slow_spans | max_span_duration |
+---------------------+-----------+-------------+------------+------------+-------------------+
| 2026-12-01 10:00:05 | payment-1 |       104.5 |          0 |          0 |              NULL |
| 2026-12-01 10:00:05 | payment-2 |         114 |          0 |          0 |              NULL |
| 2026-12-01 10:00:10 | payment-1 |        4200 |          1 |          2 |              4200 |
| 2026-12-01 10:00:10 | payment-2 |         111 |          0 |          0 |              NULL |
| 2026-12-01 10:00:15 | payment-1 |        3500 |          2 |          2 |              3500 |
| 2026-12-01 10:00:15 | payment-2 |         115 |          0 |          0 |              NULL |
| 2026-12-01 10:00:20 | payment-1 |        2500 |          1 |          1 |              2500 |
| 2026-12-01 10:00:20 | payment-2 |          95 |          0 |          0 |              NULL |
+---------------------+-----------+-------------+------------+------------+-------------------+
```

**From `10:00:10`, the p95 latency of `payment-1` rises to 4200 ms, together with timeout errors and slow `Charge` spans. `payment-2` is not affected.** Metrics, logs, and traces answer the question in one query, without switching between systems.

To investigate a larger incident with 100,000 log lines, Kubernetes metrics, and traces, continue with [Sample Data](./sample-data.md).

## Query with PromQL

GreptimeDB supports [PromQL](/user-guide/query-data/promql.md) natively. Query the same table through the Prometheus-compatible HTTP API:

```bash
curl -X POST \
  --data-urlencode 'query=round(quantile_over_time(0.95, grpc_latencies[5s]))' \
  --data-urlencode 'start=2026-12-01T10:00:15Z' \
  --data-urlencode 'end=2026-12-01T10:00:15Z' \
  --data-urlencode 'step=5s' \
  'http://localhost:4000/v1/prometheus/api/v1/query_range'
```

<details>
<summary>Output</summary>

```json
{
  "status": "success",
  "data": {
    "resultType": "matrix",
    "result": [
      {
        "metric": {
          "__name__": "grpc_latencies",
          "method_name": "Charge",
          "pod": "payment-1"
        },
        "values": [
          [
            1796119215.0,
            "3560.0"
          ]
        ]
      },
      {
        "metric": {
          "__name__": "grpc_latencies",
          "method_name": "Charge",
          "pod": "payment-2"
        },
        "values": [
          [
            1796119215.0,
            "114.0"
          ]
        ]
      }
    ]
  }
}
```

</details>

### Mix SQL and PromQL

Use [TQL](/reference/sql/tql.md) to run PromQL from a SQL client:

```sql
TQL EVAL ('2026-12-01 10:00:00Z', '2026-12-01 10:00:20Z', '5s')
  round(quantile_over_time(0.95, grpc_latencies[5s])) AS p95_latency;
```

```text
+-------------+-----------+-------------+---------------------+
| p95_latency | pod       | method_name | ts                  |
+-------------+-----------+-------------+---------------------+
|         141 | payment-1 | Charge      | 2026-12-01 10:00:10 |
|        3560 | payment-1 | Charge      | 2026-12-01 10:00:15 |
|        3400 | payment-1 | Charge      | 2026-12-01 10:00:20 |
|         114 | payment-2 | Charge      | 2026-12-01 10:00:10 |
|         114 | payment-2 | Charge      | 2026-12-01 10:00:15 |
|         115 | payment-2 | Charge      | 2026-12-01 10:00:20 |
+-------------+-----------+-------------+---------------------+
```

A PromQL range such as `[5s]` covers the 5 seconds before each timestamp, while the windows of the SQL range query start at `ts`. To join PromQL results with logs over the same windows, see [Combine the signals in one query](./sample-data.md#combine-the-signals-in-one-query).

## GreptimeDB Dashboard

The built-in [Dashboard](./installation/greptimedb-dashboard.md) at `http://localhost:4000/dashboard` runs SQL and PromQL in **Table Query**. **Metrics Query**, **Logs Query**, and **Traces Query** provide a view for each signal.

## Next steps

**Connect your existing stack:**
- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md) — point your Prometheus at GreptimeDB
- [OpenTelemetry](/user-guide/ingest-data/for-observability/opentelemetry.md) — configure OTel Collector to send metrics, logs, and traces
- [Jaeger](/user-guide/query-data/jaeger.md) — use GreptimeDB as Jaeger's storage backend
- [Loki](/user-guide/ingest-data/for-observability/loki.md) — send logs using Loki protocol
- [Elasticsearch](/user-guide/ingest-data/for-observability/elasticsearch/) — send logs, traces and events using Elasticsearch `_bulk` API
- Find [all ingestion methods](/user-guide/ingest-data/overview/#recommended-data-ingestion-methods).

**Visualize and monitor:**
- [Grafana integration](/user-guide/integrations/grafana.md) — connect Grafana with SQL or PromQL datasource
- [Official Dashboard](/getting-started/installation/greptimedb-dashboard.md) — the embedded dashboard at `http://localhost:4000/dashboard`

**Go deeper:**
- [Why GreptimeDB](/user-guide/concepts/why-greptimedb.md) — architecture, cost comparison, and how GreptimeDB compares
- [Observability 2.0 and wide events](/user-guide/concepts/observability-2.md) — where wide events fit, and what they cost
- [Demo scene](https://github.com/GreptimeTeam/demo-scene/) — more hands-on examples
- [User Guide](/user-guide/overview.md) — complete reference
