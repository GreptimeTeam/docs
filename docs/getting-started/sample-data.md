---
keywords: [sample data, example dataset, logs, metrics, traces, demo]
description: Load one hour of sample logs, metrics, and traces into GreptimeDB and query them together.
---

# Sample Data

The sample data contains one hour of logs, metrics, and traces from a small online shop that runs in the `shop` namespace of a Kubernetes cluster. From 00:20 to 00:30 UTC on December 1, 2026, some checkouts fail. This page uses the three signals to find out why. Examples in other guides use the same data.

| Table | Content |
| --- | --- |
| `logs` | 100,000 application log lines in JSON format from the `frontend`, `checkout`, `payment`, and `inventory` services |
| `http_requests_total`, `http_request_duration_seconds_*` | A request counter and a latency histogram, with the table structure that Prometheus Remote Write creates |
| `container_cpu_usage_seconds_total`, `container_memory_working_set_bytes`, `kube_pod_container_status_restarts_total` | CPU, memory, and restarts of each pod, with the metric names of cAdvisor and kube-state-metrics |
| `opentelemetry_traces` | 1,250 traces: all failed requests and a sample of the others |

A log line looks like this. Lines that belong to a trace also have a `trace_id` field:

```json
{"ts":1796083200240,"namespace":"shop","pod":"frontend-7d9c5b6f8d-t8wvn","service":"frontend","level":"INFO","message":"POST /checkout status=200 order_id=717950","status":200,"duration_ms":136}
```

## Load the data

[Install and start GreptimeDB](./installation/overview.md), then run the following commands. They create a database named `sample` and load three compressed files, about 1.1 MB in total. GreptimeDB creates the tables.

```shell
curl http://localhost:4000/v1/sql -d 'sql=CREATE DATABASE sample'

# Logs
curl -fsSL https://docs.greptime.com/sample-data/logs.ndjson.gz |
  curl "http://localhost:4000/v1/ingest?db=sample&table=logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
    -H "Content-Type: application/x-ndjson" -H "Content-Encoding: gzip" --data-binary @-

# Metrics
curl -fsSL https://docs.greptime.com/sample-data/metrics.pb.gz |
  curl "http://localhost:4000/v1/otlp/v1/metrics" -H "X-Greptime-DB-Name: sample" \
    -H "Content-Type: application/x-protobuf" -H "Content-Encoding: gzip" --data-binary @-

# Traces
curl -fsSL https://docs.greptime.com/sample-data/traces.pb.gz |
  curl "http://localhost:4000/v1/otlp/v1/traces" -H "X-Greptime-DB-Name: sample" \
    -H "X-Greptime-Pipeline-Name: greptime_trace_v2" \
    -H "Content-Type: application/x-protobuf" -H "Content-Encoding: gzip" --data-binary @-
```

Connect to the `sample` database with a MySQL client:

```shell
mysql -h 127.0.0.1 -P 4002 sample
```

```sql
SELECT count(*) FROM logs;
```

```text
+----------+
| count(*) |
+----------+
|   100000 |
+----------+
```

You can also run the queries in the [dashboard](./installation/greptimedb-dashboard.md) at `http://localhost:4000/dashboard`. Select the `sample` database, and set the time range to December 1, 2026, 00:00 to 01:00 UTC.

Load the files once. The log and trace tables are append-only, so a second load adds the rows again.

## Find the cause of the failed checkouts

Metrics show when the payment service returned `504`. This query runs PromQL inside SQL:

```sql
TQL EVAL ('2026-12-01 00:10:00Z', '2026-12-01 00:40:00Z', '10m')
  sum(increase(http_requests_total{job="payment", code="504"}[10m])) AS timeouts;
```

```text
+-------------------+---------------------+
| timeouts          | greptime_timestamp  |
+-------------------+---------------------+
|                 0 | 2026-12-01 00:10:00 |
|                 0 | 2026-12-01 00:20:00 |
| 328.2051282051282 | 2026-12-01 00:30:00 |
|                 0 | 2026-12-01 00:40:00 |
+-------------------+---------------------+
```

`increase` [extrapolates](https://prometheus.io/docs/prometheus/latest/querying/functions/#increase) to the edges of the window, so the value is close to the number of failed requests, 333, but not equal to it.

Next, find what percentage of payment requests failed on each pod. Each payment request is one log line, so count the lines during these ten minutes:

```sql
SELECT
  pod,
  count(*) AS requests,
  count(CASE WHEN status = 504 THEN 1 END) AS failed,
  round(100.0 * count(CASE WHEN status = 504 THEN 1 END) / count(*), 1) AS failed_percent
FROM logs
WHERE service = 'payment'
  AND ts >= '2026-12-01T00:20:00Z' AND ts < '2026-12-01T00:30:00Z'
GROUP BY pod
ORDER BY pod;
```

```text
+--------------------------+----------+--------+----------------+
| pod                      | requests | failed | failed_percent |
+--------------------------+----------+--------+----------------+
| payment-6c8d9f7b54-2vnfx |      834 |    169 |           20.3 |
| payment-6c8d9f7b54-mz6pd |      833 |    164 |           19.7 |
+--------------------------+----------+--------+----------------+
```

About one in five payments fails, at a similar rate on both pods, which suggests a dependency that they share. Then check the pods themselves. CPU usage is the same before and during the failures:

```sql
TQL EVAL ('2026-12-01 00:15:00Z', '2026-12-01 00:25:00Z', '10m')
  round(sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="shop", container="payment"}[5m])) * 1000) AS cpu_millicores;
```

```text
+----------------+--------------------------+---------------------+
| cpu_millicores | pod                      | greptime_timestamp  |
+----------------+--------------------------+---------------------+
|             26 | payment-6c8d9f7b54-2vnfx | 2026-12-01 00:15:00 |
|             26 | payment-6c8d9f7b54-2vnfx | 2026-12-01 00:25:00 |
|             26 | payment-6c8d9f7b54-mz6pd | 2026-12-01 00:15:00 |
|             26 | payment-6c8d9f7b54-mz6pd | 2026-12-01 00:25:00 |
+----------------+--------------------------+---------------------+
```

Neither pod restarted during the hour:

```sql
SELECT pod, max(greptime_value) AS restarts
FROM kube_pod_container_status_restarts_total
WHERE namespace = 'shop' AND container = 'payment'
GROUP BY pod
ORDER BY pod;
```

```text
+--------------------------+----------+
| pod                      | restarts |
+--------------------------+----------+
| payment-6c8d9f7b54-2vnfx |        0 |
| payment-6c8d9f7b54-mz6pd |        0 |
+--------------------------+----------+
```

Logs show the error:

```sql
SELECT split_part(message, ' order_id', 1) AS error, count(*) AS row_count
FROM logs
WHERE service = 'payment' AND level = 'ERROR'
GROUP BY error
ORDER BY row_count DESC;
```

```text
+----------------------------------------------+-----------+
| error                                        | row_count |
+----------------------------------------------+-----------+
| payment error: provider timeout              |       326 |
| critical error: payment provider unreachable |         7 |
+----------------------------------------------+-----------+
```

Join the logs with the traces to follow one failed request through the services:

```sql
SELECT t.service_name, t.span_name, t.duration_nano / 1000000 AS duration_ms, l.message
FROM opentelemetry_traces t
JOIN logs l ON t.trace_id = l.trace_id AND t.service_name = l.service
WHERE t.trace_id = (
  SELECT trace_id FROM logs
  WHERE matches_term(message, 'provider timeout')
  ORDER BY ts LIMIT 1
)
ORDER BY t.timestamp;
```

```text
+--------------+----------------+-------------+-------------------------------------------------+
| service_name | span_name      | duration_ms | message                                         |
+--------------+----------------+-------------+-------------------------------------------------+
| frontend     | POST /checkout |        3158 | POST /checkout status=504 order_id=795262       |
| checkout     | PlaceOrder     |        3134 | order failed order_id=795262                    |
| payment      | Charge         |        3091 | payment error: provider timeout order_id=795262 |
+--------------+----------------+-------------+-------------------------------------------------+
```

The checkout spent 3,091 of its 3,158 milliseconds waiting for the payment provider.

## Combine the signals in one query

The metrics and logs are in the same database, so one SQL statement can put them side by side. Here PromQL calculates the request count, failure rate, and P99 latency of `payment` from metrics, and SQL adds the number of error logs. Each row covers the five minutes before `window_end`:

```sql
WITH requests AS (
  TQL EVAL ('2026-12-01 00:15:00Z', '2026-12-01 00:35:00Z', '5m')
    round(sum(increase(http_requests_total{job="payment"}[5m]))) AS requests
),
failures AS (
  TQL EVAL ('2026-12-01 00:15:00Z', '2026-12-01 00:35:00Z', '5m')
    round(100 * sum(rate(http_requests_total{job="payment", code="504"}[5m]))
      / sum(rate(http_requests_total{job="payment"}[5m])), 0.1) AS failed_percent
),
latency AS (
  TQL EVAL ('2026-12-01 00:15:00Z', '2026-12-01 00:35:00Z', '5m')
    round(histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket{job="payment"}[5m]))), 0.01) AS p99_seconds
),
errors AS (
  SELECT date_bin('5 minutes'::INTERVAL, ts) + '5 minutes'::INTERVAL AS window_end, count(*) AS error_logs
  FROM logs
  WHERE service = 'payment' AND level = 'ERROR'
  GROUP BY window_end
)
SELECT r.greptime_timestamp AS window_end, r.requests, f.failed_percent, l.p99_seconds, coalesce(e.error_logs, 0) AS error_logs
FROM requests r
JOIN failures f ON r.greptime_timestamp = f.greptime_timestamp
JOIN latency l ON r.greptime_timestamp = l.greptime_timestamp
LEFT JOIN errors e ON r.greptime_timestamp = e.window_end
ORDER BY window_end;
```

```text
+---------------------+----------+----------------+-------------+------------+
| window_end          | requests | failed_percent | p99_seconds | error_logs |
+---------------------+----------+----------------+-------------+------------+
| 2026-12-01 00:15:00 |      834 |              0 |        0.25 |          0 |
| 2026-12-01 00:20:00 |      833 |              0 |        0.25 |          0 |
| 2026-12-01 00:25:00 |      833 |           19.1 |        4.87 |        164 |
| 2026-12-01 00:30:00 |      834 |           20.7 |        4.88 |        169 |
| 2026-12-01 00:35:00 |      833 |              0 |        0.25 |          0 |
+---------------------+----------+----------------+-------------+------------+
```

The failure rate, the latency, and the error logs rise in the same two windows, while the number of requests stays the same. PromQL estimates P99 by interpolating inside a histogram bucket. All payment timeouts fall in the 2.5–5 s bucket, so the estimate is higher than the durations in the logs, which are about 3 seconds. For the syntax, see [TQL in CTEs](/user-guide/query-data/cte.md#using-tql-in-ctes).

## Remove the data

```sql no-run
DROP DATABASE sample;
```

## Next steps

- [Evaluate with Your Own Data](./evaluate-with-your-own-data.md): measure the compressed size, then repeat the steps with your logs.
- [Full-Text Search](/user-guide/logs/fulltext-search.md), [PromQL](/user-guide/query-data/promql.md), and [Traces](/user-guide/traces/read-write.md): more queries on this data.
- [Store and Downsample MQTT Device Readings](/tutorials/iot-mqtt-downsampling.md): an IoT example with its own data.
