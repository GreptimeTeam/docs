---
keywords: [OpenTelemetry, OTel Collector, metrics, logs, traces, root cause analysis, SQL join, observability, GreptimeDB]
description: Send metrics, logs, and traces from an instrumented Python service to GreptimeDB through the OpenTelemetry Collector, then find the cause of a fault by joining the three signals in SQL.
---

# Find the Cause of a Fault with Metrics, Logs, and Traces

Checkouts in an online shop start to fail. The checkout code has not changed, and its own queries are fast.
The failing requests are the victims, and the cause is a different request that appears in none of their traces.

GreptimeDB stores metrics, logs, and traces in one database, so a single SQL statement can join them.
In this tutorial, you send all three signals from a small Python service through the OpenTelemetry Collector,
cause this fault, and find the request behind it with SQL.

## Architecture Overview

```mermaid
flowchart LR
  shop[shop<br/>Python service] -- OTLP --> otel[OpenTelemetry Collector]
  otel -- traces --> t[(opentelemetry_traces)]
  otel -- logs --> l[(opentelemetry_logs)]
  otel -- metrics --> m[(one table per metric)]
```

## Prerequisites

- A new GreptimeDB instance with an empty data directory, running in [standalone mode](/getting-started/installation/greptimedb-standalone.md) on the default ports. The tutorial changes and drops tables in the `public` database. If GreptimeDB already runs on this machine, stop it and start the new instance from another directory, so that it has its own `greptimedb_data`
- The `otelcol-contrib` binary from the [OpenTelemetry Collector releases](https://github.com/open-telemetry/opentelemetry-collector-releases/releases)
- Python 3, `curl`, and a MySQL client

Tested on macOS with the following versions:

| Component | Version |
| --- | --- |
| GreptimeDB | v1.4.0-beta.2 and v1.4.0-nightly-20261223 |
| OpenTelemetry Collector Contrib | 0.167.0 |
| OpenTelemetry Python | SDK 1.46.2, instrumentation 0.67b2 |
| Python | 3.11 |

Create a working directory and install the Python packages:

```bash
mkdir otel-tutorial && cd otel-tutorial
python3 -m venv venv
source venv/bin/activate
pip install flask==3.1.3 \
  opentelemetry-distro==0.67b2 \
  opentelemetry-exporter-otlp-proto-http==1.46.2 \
  opentelemetry-instrumentation-flask==0.67b2 \
  opentelemetry-instrumentation-logging==0.67b2
```

Run the commands in the following sections from this directory. In each new terminal, activate the virtual environment first.

## Start the Collector

Create `otelcol.yaml`:

```yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 127.0.0.1:4318

exporters:
  otlp_http/traces:
    endpoint: http://127.0.0.1:4000/v1/otlp
    headers:
      x-greptime-pipeline-name: greptime_trace_v2
  otlp_http/logs:
    endpoint: http://127.0.0.1:4000/v1/otlp
  otlp_http/metrics:
    endpoint: http://127.0.0.1:4000/v1/otlp

service:
  pipelines:
    traces:
      receivers: [otlp]
      exporters: [otlp_http/traces]
    logs:
      receivers: [otlp]
      exporters: [otlp_http/logs]
    metrics:
      receivers: [otlp]
      exporters: [otlp_http/metrics]
```

Each signal has its own exporter because the headers are specific to a signal.
`x-greptime-pipeline-name: greptime_trace_v2` selects the [trace data model](/user-guide/traces/data-model.md#greptime_trace_v2)
that stores span attributes in `JSON2` columns.

Start the Collector:

```bash
otelcol-contrib --config otelcol.yaml
```

## Start the Service

Create `shop.py`:

```python
import logging
import random
import threading
import time

from flask import Flask
from opentelemetry import metrics, trace
from opentelemetry.metrics import Observation

POOL_SIZE = 5
POOL_TIMEOUT = 2.0

app = Flask(__name__)
log = logging.getLogger("shop")
log.setLevel(logging.INFO)
tracer = trace.get_tracer("shop")
meter = metrics.get_meter("shop")


class PoolTimeout(Exception):
    pass


class Pool:
    """A stand-in for a database connection pool."""

    def __init__(self, size):
        self.slots = threading.BoundedSemaphore(size)
        self.lock = threading.Lock()
        self.used = 0
        self.pending = 0

    def _add(self, used=0, pending=0):
        with self.lock:
            self.used += used
            self.pending += pending

    def query(self, statement, seconds):
        with tracer.start_as_current_span("db.acquire"):
            self._add(pending=1)
            acquired = self.slots.acquire(timeout=POOL_TIMEOUT)
            self._add(pending=-1)
            if not acquired:
                raise PoolTimeout(f"no database connection after {POOL_TIMEOUT}s")
        self._add(used=1)
        try:
            with tracer.start_as_current_span("db.query") as span:
                span.set_attribute("db.query.text", statement)
                time.sleep(seconds)
        finally:
            self._add(used=-1)
            self.slots.release()


pool = Pool(POOL_SIZE)
meter.create_observable_gauge(
    "shop.db.pool.used", callbacks=[lambda _: [Observation(pool.used)]]
)
meter.create_observable_gauge(
    "shop.db.pool.pending", callbacks=[lambda _: [Observation(pool.pending)]]
)


@app.post("/checkout")
def checkout():
    try:
        pool.query("INSERT INTO orders ...", random.uniform(0.01, 0.04))
    except PoolTimeout as e:
        log.error("checkout failed: %s", e)
        return {"error": "try again later"}, 503
    log.info("order placed")
    return {"status": "ok"}


@app.get("/reports/daily")
def daily_report():
    pool.query("SELECT * FROM orders ORDER BY created_at", 6)
    log.info("daily report exported")
    return {"status": "ok"}
```

The service has two endpoints that share a pool of five database connections:

- `POST /checkout` holds a connection for 10 to 40 ms. It returns `503` when it gets no connection within two seconds.
- `GET /reports/daily` holds a connection for six seconds.

The connection pool is simulated, so the tutorial needs no database.

OpenTelemetry's Flask instrumentation creates a span and a duration metric for each request.
`shop.py` adds spans for waiting on the pool and running the query, and two gauges for the state of the pool.
Log records carry the trace ID and span ID of the request that wrote them.

Create `run-shop.sh`, which configures the OpenTelemetry SDK and starts the service:

```bash
#!/usr/bin/env bash
export OTEL_SERVICE_NAME=shop
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_TRACES_EXPORTER=otlp
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_SEMCONV_STABILITY_OPT_IN=http
export OTEL_METRIC_EXPORT_INTERVAL=5000
exec opentelemetry-instrument flask --app shop run --port 5001
```

`OTEL_METRIC_EXPORT_INTERVAL` is in milliseconds. The tutorial exports metrics every five seconds, so that a short fault covers several data points.

Start the service in a second terminal:

```bash
bash run-shop.sh
```

## Cause the Fault

Create `checkouts.sh`, which sends about nine checkouts per second:

```bash
#!/usr/bin/env bash
# Usage: ./checkouts.sh SECONDS
end=$((SECONDS + ${1:-180}))
while [ $SECONDS -lt $end ]; do
  curl -s -o /dev/null -X POST http://127.0.0.1:5001/checkout &
  sleep 0.1
done
wait
```

Create `reports.sh`, which stands for a scheduled job that exports reports, five at a time:

```bash
#!/usr/bin/env bash
# Five exports at a time, four rounds
for round in 1 2 3 4; do
  for i in 1 2 3 4 5; do
    curl -s -o /dev/null http://127.0.0.1:5001/reports/daily &
  done
  wait
done
```

In a third terminal, start the checkouts, wait 40 seconds, and run the report job:

```bash
bash checkouts.sh 95 &
sleep 40
bash reports.sh
wait
```

Wait about ten seconds after the scripts finish, so that the SDK exports the remaining data.
Then connect to GreptimeDB:

```bash
mysql -h 127.0.0.1 -P 4002 public
```

```sql
SHOW TABLES;
```

```text
+---------------------------------------------+
| Tables_in_public                            |
+---------------------------------------------+
| greptime_physical_table                     |
| http_server_active_requests                 |
| http_server_request_duration_seconds_bucket |
| http_server_request_duration_seconds_count  |
| http_server_request_duration_seconds_sum    |
| opentelemetry_logs                          |
| opentelemetry_traces                        |
| opentelemetry_traces_operations             |
| opentelemetry_traces_services               |
| shop_db_pool_pending                        |
| shop_db_pool_used                           |
+---------------------------------------------+
```

GreptimeDB created these tables when the first data arrived.
OTLP metric names are converted to the Prometheus style:
`http.server.request.duration` in seconds becomes `http_server_request_duration_seconds_bucket`, `_count`, and `_sum`, and `shop.db.pool.used` becomes `shop_db_pool_used`.

The outputs in the following sections are from one run. Your timestamps and counts differ.

## See the Symptom in Metrics

An alert on the error rate reads the request metric.
`http_server_request_duration_seconds_count` is a cumulative counter, so subtract the previous sample to get the requests in each interval:

```sql
SELECT date_bin('10 seconds'::INTERVAL, greptime_timestamp) AS time,
  sum(CASE WHEN http_response_status_code < '500' THEN requests ELSE 0 END) AS succeeded,
  sum(CASE WHEN http_response_status_code >= '500' THEN requests ELSE 0 END) AS failed
FROM (
  SELECT greptime_timestamp, http_response_status_code,
    greptime_value - lag(greptime_value, 1, 0.0) OVER (
      PARTITION BY instance, http_response_status_code
      ORDER BY greptime_timestamp
    ) AS requests
  FROM http_server_request_duration_seconds_count
  WHERE service_name = 'shop' AND http_route = '/checkout'
)
GROUP BY 1
ORDER BY 1;
```

```text
+---------------------+-----------+--------+
| time                | succeeded | failed |
+---------------------+-----------+--------+
| 2026-12-27 19:45:20 |         4 |      0 |
| 2026-12-27 19:45:30 |        89 |      0 |
| 2026-12-27 19:45:40 |        90 |      0 |
| 2026-12-27 19:45:50 |        91 |      0 |
| 2026-12-27 19:46:00 |        86 |      0 |
| 2026-12-27 19:46:10 |        19 |     59 |
| 2026-12-27 19:46:20 |        38 |     54 |
| 2026-12-27 19:46:30 |        75 |     35 |
| 2026-12-27 19:46:40 |        91 |      0 |
| 2026-12-27 19:46:50 |        92 |      0 |
| 2026-12-27 19:47:00 |        23 |      0 |
| 2026-12-27 19:47:10 |         0 |      0 |
+---------------------+-----------+--------+
```

Checkouts fail from 19:46:10 to 19:46:40. The metric shows when the fault happened and how large it is, but not why.

## Join the Three Signals by Time

Compute one aggregate per signal in 10-second windows, and join them on the window:

- from traces, the number of checkouts and their p95 latency
- from metrics, the used connections and the requests waiting for one
- from logs, the number of errors

```sql
WITH
  requests AS (
    SELECT date_bin('10 seconds'::INTERVAL, timestamp) AS time,
      count(*) AS checkouts,
      round(approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_nano) / 1e6) AS p95_ms
    FROM opentelemetry_traces
    WHERE service_name = 'shop' AND span_name = 'POST /checkout'
    GROUP BY 1
  ),
  pool AS (
    SELECT date_bin('10 seconds'::INTERVAL, u.greptime_timestamp) AS time,
      max(u.greptime_value) AS conns_used,
      max(p.greptime_value) AS conns_pending
    FROM shop_db_pool_used u
    JOIN shop_db_pool_pending p
      ON u.instance = p.instance AND u.greptime_timestamp = p.greptime_timestamp
    GROUP BY 1
  ),
  errors AS (
    SELECT date_bin('10 seconds'::INTERVAL, timestamp) AS time,
      count(*) AS error_logs
    FROM opentelemetry_logs
    WHERE service_name = 'shop' AND severity_text = 'ERROR'
    GROUP BY 1
  )
SELECT r.time, checkouts, p95_ms, conns_used, conns_pending, coalesce(error_logs, 0) AS error_logs
FROM requests r
LEFT JOIN pool p ON r.time = p.time
LEFT JOIN errors e ON r.time = e.time
ORDER BY r.time;
```

```text
+---------------------+-----------+--------+------------+---------------+------------+
| time                | checkouts | p95_ms | conns_used | conns_pending | error_logs |
+---------------------+-----------+--------+------------+---------------+------------+
| 2026-12-27 19:45:20 |        17 |     44 |          1 |             0 |          0 |
| 2026-12-27 19:45:30 |        89 |     47 |          1 |             0 |          0 |
| 2026-12-27 19:45:40 |        90 |     49 |          1 |             0 |          0 |
| 2026-12-27 19:45:50 |        91 |     48 |          0 |             0 |          0 |
| 2026-12-27 19:46:00 |        90 |   2010 |          5 |             5 |          0 |
| 2026-12-27 19:46:10 |        92 |   2011 |          5 |            19 |         71 |
| 2026-12-27 19:46:20 |        92 |   2011 |          5 |            19 |         54 |
| 2026-12-27 19:46:30 |        91 |   1951 |          0 |             0 |         23 |
| 2026-12-27 19:46:40 |        91 |     48 |          1 |             0 |          0 |
| 2026-12-27 19:46:50 |        91 |     46 |          0 |             0 |          0 |
| 2026-12-27 19:47:00 |        12 |     45 |          0 |             0 |          0 |
+---------------------+-----------+--------+------------+---------------+------------+
```

The three signals line up.
When the pool reaches its limit of five connections, up to 19 requests wait, and p95 latency goes from about 50 ms to the two-second timeout.
The number of checkouts per window does not change, so checkout traffic did not exhaust the pool.

## Follow One Failed Request

Take the latest error log, and use its trace ID to list the spans of the request.
Joining on the span ID as well places each log line next to the span that wrote it:

```sql
SELECT t.span_name, t.timestamp, round(t.duration_nano / 1e6, 1) AS ms, t.span_status_code, l.severity_text, l.body
FROM opentelemetry_traces t
LEFT JOIN opentelemetry_logs l ON t.trace_id = l.trace_id AND t.span_id = l.span_id
WHERE t.trace_id = (
  SELECT trace_id FROM opentelemetry_logs
  WHERE severity_text = 'ERROR'
  ORDER BY timestamp DESC
  LIMIT 1
)
ORDER BY t.timestamp;
```

```text
+----------------+----------------------------+--------+-------------------+---------------+----------------------------------------------------+
| span_name      | timestamp                  | ms     | span_status_code  | severity_text | body                                               |
+----------------+----------------------------+--------+-------------------+---------------+----------------------------------------------------+
| POST /checkout | 2026-12-27 19:46:30.434670 | 2003.3 | STATUS_CODE_ERROR | ERROR         | checkout failed: no database connection after 2.0s |
| db.acquire     | 2026-12-27 19:46:30.434897 | 2002.9 | STATUS_CODE_ERROR | NULL          | NULL                                               |
+----------------+----------------------------+--------+-------------------+---------------+----------------------------------------------------+
```

The checkout spent its two seconds in `db.acquire` and has no `db.query` span: it never got a connection.
Its trace ends there. The next question is who held the five connections.

## Find Who Held the Connections

The holder is in other traces: a `db.query` span that overlaps in time with the wait of a failed checkout.
Join the signals once more:

- `failed` starts from the error logs and finds the `db.acquire` span of each failed checkout.
- `held` lists every `db.query` span with the request it belongs to.
- The final join matches each wait with the queries that ran during it.

```sql only=http,mysql
WITH
  failed AS (
    SELECT w.trace_id, w.timestamp AS wait_start, w.timestamp_end AS wait_end
    FROM opentelemetry_logs l
    JOIN opentelemetry_traces w ON l.trace_id = w.trace_id
    WHERE l.severity_text = 'ERROR' AND l.body LIKE '%no database connection%'
      AND w.span_name = 'db.acquire'
  ),
  held AS (
    SELECT root.span_name AS request, q.trace_id, q.duration_nano,
      q.span_attributes.`db.query.text`::STRING AS query,
      q.timestamp AS held_start, q.timestamp_end AS held_end
    FROM opentelemetry_traces q
    JOIN opentelemetry_traces root ON q.trace_id = root.trace_id
    WHERE q.span_name = 'db.query' AND root.parent_span_id IS NULL
  )
SELECT h.request, h.query,
  count(DISTINCT f.trace_id) AS checkouts_blocked,
  count(DISTINCT h.trace_id) AS requests,
  round(avg(h.duration_nano) / 1e9, 2) AS avg_hold_s
FROM failed f
JOIN held h ON h.held_start < f.wait_end AND h.held_end > f.wait_start
GROUP BY h.request, h.query
ORDER BY checkouts_blocked DESC;
```

```text
+--------------------+------------------------------------------+-------------------+----------+------------+
| request            | query                                    | checkouts_blocked | requests | avg_hold_s |
+--------------------+------------------------------------------+-------------------+----------+------------+
| GET /reports/daily | SELECT * FROM orders ORDER BY created_at |               148 |       20 |       6.01 |
| POST /checkout     | INSERT INTO orders ...                   |                 1 |        9 |       0.03 |
+--------------------+------------------------------------------+-------------------+----------+------------+
```

`GET /reports/daily` held connections during all 148 failed checkouts, for six seconds each time. The report job is the cause.

`span_attributes` is a [`JSON2`](/user-guide/logs/json2.md) column, and its keys are read as sub-columns.
The backticks quote a key that contains dots in the MySQL protocol. With a PostgreSQL client, use double quotes.

## Fix and Verify

Give the reports their own connections, so that they cannot block checkouts.
In `shop.py`, add a second pool after the first one:

```python
pool = Pool(POOL_SIZE)
report_pool = Pool(POOL_SIZE)
```

Then use it in `daily_report`:

```python
    report_pool.query("SELECT * FROM orders ORDER BY created_at", 6)
```

Restart `run-shop.sh`, and run the load again:

```bash
bash checkouts.sh 40 &
sleep 8
bash reports.sh
wait
```

Run the query from [Join the Three Signals by Time](#join-the-three-signals-by-time) again. The new rows show the same report job without its side effect:

```text
+---------------------+-----------+--------+------------+---------------+------------+
| time                | checkouts | p95_ms | conns_used | conns_pending | error_logs |
+---------------------+-----------+--------+------------+---------------+------------+
| 2026-12-27 19:47:20 |        77 |     45 |          0 |             0 |          0 |
| 2026-12-27 19:47:30 |        92 |     46 |          1 |             0 |          0 |
| 2026-12-27 19:47:40 |        91 |     44 |          1 |             0 |          0 |
| 2026-12-27 19:47:50 |        86 |     46 |          0 |             0 |          0 |
| 2026-12-27 19:48:00 |         9 |     47 |          0 |             0 |          0 |
+---------------------+-----------+--------+------------+---------------+------------+
```

## Use the Schema in Production

The automatically created tables have the types and indexes that these queries need:

- `timestamp` in the trace and log tables is `TIMESTAMP(9)`, and `duration_nano` is a `BIGINT` in nanoseconds.
- `trace_id` has a skipping index in both tables, which makes the lookup of a single trace fast. `body` has a full-text index.
- Both tables are append-only and use `service_name` as a tag.

Set a [TTL](/reference/sql/alter.md#alter-table-options) for each signal to control retention.
The metric tables store their data in `greptime_physical_table`, so one statement covers all of them:

```sql
ALTER TABLE opentelemetry_traces SET 'ttl' = '7d';
ALTER TABLE opentelemetry_logs SET 'ttl' = '30d';
ALTER TABLE greptime_physical_table SET 'ttl' = '90d';
```

## Clean Up

Stop the service and the Collector with `Ctrl+C`, and drop the tables:

```sql
DROP TABLE opentelemetry_traces, opentelemetry_traces_services, opentelemetry_traces_operations;
DROP TABLE opentelemetry_logs;
DROP TABLE shop_db_pool_used, shop_db_pool_pending, http_server_active_requests;
DROP TABLE http_server_request_duration_seconds_bucket;
DROP TABLE http_server_request_duration_seconds_count;
DROP TABLE http_server_request_duration_seconds_sum;
```

`greptime_physical_table` stays in place. All metrics written to this database share it. If you set its TTL in this tutorial, remove the setting:

```sql
ALTER TABLE greptime_physical_table UNSET 'ttl';
```

Delete the `otel-tutorial` directory.

## Next Steps

- Run the [OpenTelemetry playground](https://github.com/GreptimeTeam/demo-scene/tree/main/opentelemetry-playground), which sends the OpenTelemetry Astronomy Shop to GreptimeDB and includes Grafana dashboards and a payment failure to investigate.
- View the traces in Grafana with the [Jaeger data source](/user-guide/query-data/jaeger.md).
- Learn how [OTLP data maps to tables](/user-guide/ingest-data/for-observability/opentelemetry.md), and see the [OTel Collector](/user-guide/ingest-data/for-observability/otel-collector.md) options for authentication.
