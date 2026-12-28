---
keywords: [Nginx, access logs, Vector, pipeline, Flow, status codes, slow requests, log analysis, GreptimeDB]
description: Tail Nginx access logs with Vector, parse them with a GreptimeDB pipeline, find failing and slow requests with SQL, and keep a per-minute summary with Flow.
---

# Analyze Nginx Access Logs with GreptimeDB

A page alerts that customers are getting errors.
The access log has the answer: which minute it started, which paths fail, and whether Nginx or the backend is at fault.
This tutorial loads Nginx access logs into a GreptimeDB table with typed columns, answers those questions with SQL,
and creates a Flow that keeps a per-minute summary for dashboards and long-term trends.

## Architecture Overview

```mermaid
flowchart LR
  nginx[Nginx<br/>access.log] --> vector[Vector]
  vector -- HTTP --> pipeline[GreptimeDB pipeline<br/>nginx_access]
  pipeline --> raw[(nginx_access)]
  raw --> flow[Flow] --> summary[(nginx_access_1m)]
```

- **Vector** tails the log file and sends each line to GreptimeDB.
- **The pipeline** splits the line into columns, converts the types, and creates the indexes.
- **The Flow** aggregates the raw rows into one row per minute and status code.

## Prerequisites

- A new GreptimeDB instance with an empty data directory, running in [standalone mode](/getting-started/installation/greptimedb-standalone.md) on the default ports. The tutorial changes and drops tables in the `public` database. If GreptimeDB already runs on this machine, stop it and start the new instance from another directory, so that it has its own `greptimedb_data`
- [Nginx](https://nginx.org/en/docs/install.html) 1.19.5 or later
- [Vector](https://vector.dev/docs/setup/installation/)
- Python 3, `curl`, and a MySQL client

Tested on macOS with the following versions:

| Component | Version |
| --- | --- |
| GreptimeDB | v1.4.0-beta.2 and v1.4.0-nightly-20261223 |
| Nginx | 1.30.9 |
| Vector | 0.64.0 |
| Python | 3.11 |

Create a working directory. Run every command in this tutorial from it:

```bash
mkdir -p nginx-tutorial/{logs,temp,vector-data}
cd nginx-tutorial
```

## Create the Pipeline

The predefined `combined` log format of Nginx has no timing information.
This tutorial appends three fields to it:

- `$request_time`: seconds between reading the first bytes from the client and writing the log entry
- `$upstream_response_time`: seconds spent waiting for the backend. When a request goes to several backends, for example after a retry, Nginx writes one value for each, such as `0.001, 0.034`
- `$request_id`: a unique ID for the request

A log line looks like this:

```text
127.0.0.1 - - [28/Dec/2026:03:40:41 +0800] "GET /api/orders?id=1 HTTP/1.1" 200 3 "-" "curl/8.7.1" 0.033 "0.034" 1d14b08575502a3d778345d253826bc5
```

Create `nginx_access.yaml`:

```yaml
version: 2
processors:
  - dissect:
      fields:
        - message
      patterns:
        - '%{client_ip} - %{remote_user} [%{time}] "%{request}" %{status_code} %{body_bytes} "%{referer}" "%{user_agent}" %{request_time} "%{upstream_time}" %{request_id}'
  - date:
      fields:
        - time
      formats:
        - '%d/%b/%Y:%H:%M:%S %z'
  - vrl:
      source: |
        parts = split(string!(.request), " ")
        .method = parts[0]
        uri = split(string(parts[1]) ?? "", "?", limit: 2)
        .path = uri[0]
        .query = uri[1]
        times = split(string!(.upstream_time), r'[,:\s]+')
        .upstream_time = null
        for_each(times) -> |_, value| {
          seconds, err = to_float(value)
          if err == null { .upstream_time = to_float(.upstream_time) + seconds }
        }
        .greptime_ttl = "30d"
        .
  - select:
      type: include
      fields:
        - time
        - client_ip
        - method
        - path
        - query
        - status_code
        - body_bytes
        - referer
        - user_agent
        - request_time
        - upstream_time
        - request_id
        - greptime_ttl

transform:
  - field: time
    type: time
    index: timestamp
  - field: status_code
    type: int32
    tag: true
  - field: path
    type: string
    index: skipping
  - field: request_id
    type: string
    index: skipping
  - fields:
      - client_ip
      - method
      - query
      - referer
      - user_agent
    type: string
  - field: body_bytes
    type: int64
  - fields:
      - request_time
      - upstream_time
    type: float64
```

The pipeline works as follows:

- The `dissect` processor splits the line, and the `date` processor parses the local time with its UTC offset.
- The `vrl` processor splits the request into `method`, `path`, and `query`, so that requests with different query strings are grouped under one path. It also adds up the backend times of a request, writes `NULL` for requests without a backend, where Nginx logs `-`, and sets the table's TTL to 30 days.
- The `select` processor keeps only the listed fields and drops the original line.
- `status_code` is a tag. It has few distinct values, and most queries filter on it.
- `path` and `request_id` have [skipping indexes](/user-guide/manage-data/data-index.md#skipping-index), which suit columns with many distinct values.
- `request_time` and `upstream_time` are `DOUBLE` columns, and `body_bytes` is a `BIGINT` column, so SQL can aggregate them without casts.

Upload the pipeline:

```bash
curl -X POST "http://127.0.0.1:4000/v1/pipelines/nginx_access" \
  -F "file=@nginx_access.yaml"
```

```json
{"pipelines":[{"name":"nginx_access","version":"2026-12-27 19:40:39.122059"}],"execution_time_ms":9}
```

## Start Nginx and a Backend

Create `nginx.conf`. It serves `/` directly and forwards `/api/` to a backend on port `8081`:

```nginx
worker_processes 1;
pid nginx.pid;

events {
    worker_connections 256;
}

http {
    client_body_temp_path temp/client_body;
    proxy_temp_path temp/proxy;
    fastcgi_temp_path temp/fastcgi;
    uwsgi_temp_path temp/uwsgi;
    scgi_temp_path temp/scgi;

    log_format combined_timed '$remote_addr - $remote_user [$time_local] '
                              '"$request" $status $body_bytes_sent '
                              '"$http_referer" "$http_user_agent" '
                              '$request_time "$upstream_response_time" $request_id';

    server {
        listen 127.0.0.1:8080;
        access_log logs/access.log combined_timed;

        location = / {
            default_type text/plain;
            return 200 "ok\n";
        }

        location /api/ {
            proxy_pass http://127.0.0.1:8081;
        }
    }
}
```

Create `backend.py`. `/api/orders` responds within 30 ms, and `/api/reports` takes 0.8 to 1.6 seconds:

```python
import random
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/orders":
            time.sleep(random.uniform(0.005, 0.03))
            status = 200
        elif path == "/api/reports":
            time.sleep(random.uniform(0.8, 1.6))
            status = 200
        else:
            status = 404
        body = b"{}\n"
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", 8081), Handler).serve_forever()
```

Start the backend in a second terminal:

```bash
python3 backend.py
```

Start Nginx in the first terminal. It runs in the background:

```bash
nginx -p "$PWD" -e logs/error.log -c nginx.conf
```

To use an existing Nginx server, add the `log_format` and `access_log` directives to its configuration and reload it.

## Send the Logs with Vector

Create `vector.toml`:

```toml
data_dir = "./vector-data"

[sources.nginx]
type = "file"
include = ["logs/access.log"]

[sinks.greptimedb]
type = "greptimedb_logs"
inputs = ["nginx"]
endpoint = "http://127.0.0.1:4000"
dbname = "public"
table = "nginx_access"
pipeline_name = "nginx_access"
compression = "gzip"

[sinks.greptimedb.extra_params]
skip_error = "true"
```

- `pipeline_name` selects the pipeline, and `table` names the destination table. GreptimeDB creates the table from the pipeline when the first line arrives.
- `skip_error = "true"` skips a line that does not match the log format and writes the rest of the batch. Without it, one such line rejects the whole batch.
- `data_dir` stores the read position. After a restart, Vector continues from the last position.

Start Vector in a third terminal:

```bash
vector --config vector.toml
```

## Generate Traffic

Create `traffic.sh`:

```bash
#!/usr/bin/env bash
# Usage: ./traffic.sh SECONDS
end=$((SECONDS + ${1:-180}))
i=0
while [ $SECONDS -lt $end ]; do
  i=$((i + 1))
  curl -s -o /dev/null "http://127.0.0.1:8080/api/orders?id=$i" &
  [ $((i % 4)) -eq 0 ] && curl -s -o /dev/null "http://127.0.0.1:8080/" &
  [ $((i % 10)) -eq 0 ] && curl -s -o /dev/null "http://127.0.0.1:8080/api/reports" &
  [ $((i % 20)) -eq 0 ] && curl -s -o /dev/null "http://127.0.0.1:8080/api/missing" &
  sleep 0.1
done
wait
```

Run it in a fourth terminal for four minutes:

```bash
bash traffic.sh 240
```

Connect to GreptimeDB in the first terminal:

```bash
mysql -h 127.0.0.1 -P 4002 public
```

Check the table that the pipeline created:

```sql
SHOW CREATE TABLE nginx_access;
```

```sql only=http,mysql
CREATE TABLE IF NOT EXISTS `nginx_access` (
  `time` TIMESTAMP(9) NOT NULL,
  `status_code` INT NULL,
  `path` STRING NULL SKIPPING INDEX WITH(false_positive_rate = '0.01', granularity = '10240', type = 'BLOOM'),
  `request_id` STRING NULL SKIPPING INDEX WITH(false_positive_rate = '0.01', granularity = '10240', type = 'BLOOM'),
  `client_ip` STRING NULL,
  `method` STRING NULL,
  `query` STRING NULL,
  `referer` STRING NULL,
  `user_agent` STRING NULL,
  `body_bytes` BIGINT NULL,
  `request_time` DOUBLE NULL,
  `upstream_time` DOUBLE NULL,
  TIME INDEX (`time`),
  PRIMARY KEY (`status_code`)
)

ENGINE=mito
WITH(
  'comment' = 'Created on insertion',
  append_mode = 'true',
  ttl = '30days'
)
```

`append_mode = 'true'` keeps every request as its own row, including requests with the same timestamp.

## Keep a Per-Minute Summary with Flow

Create the summary table and the Flow while traffic is running:

```sql
CREATE TABLE nginx_access_1m (
  status_code INT,
  requests BIGINT,
  slow_requests BIGINT,
  bytes_sent BIGINT,
  request_time_state BINARY,
  time_window TIMESTAMP(9) TIME INDEX,
  update_at TIMESTAMP,
  PRIMARY KEY (status_code)
) WITH (
  ttl = '365d'
);

CREATE FLOW nginx_access_1m_flow
SINK TO nginx_access_1m
EXPIRE AFTER '1 hour'::INTERVAL
AS
SELECT
  status_code,
  count(*) AS requests,
  sum(CASE WHEN request_time > 0.5 THEN 1 ELSE 0 END) AS slow_requests,
  sum(body_bytes) AS bytes_sent,
  uddsketch_state(128, 0.01, request_time) AS request_time_state,
  date_bin('1 minute'::INTERVAL, time) AS time_window
FROM nginx_access
GROUP BY status_code, time_window;
```

- `slow_requests` counts requests that took more than 0.5 seconds.
- `request_time_state` stores a [UDDSketch state](/reference/sql/functions/approximate.md) of the response times. States can be merged, so the same table answers p95 per minute, per hour, or per day.
- `EXPIRE AFTER` limits recomputation to rows from the last hour. Older summary rows stay unchanged.
- The summary is kept for 365 days and the raw rows for 30 days.

The Flow processes the time windows that receive rows after it is created.
To fill the summary for logs that are already in the table, run the aggregation once with `INSERT INTO ... SELECT`:

```sql
INSERT INTO nginx_access_1m
SELECT
  status_code,
  count(*) AS requests,
  sum(CASE WHEN request_time > 0.5 THEN 1 ELSE 0 END) AS slow_requests,
  sum(body_bytes) AS bytes_sent,
  uddsketch_state(128, 0.01, request_time) AS request_time_state,
  date_bin('1 minute'::INTERVAL, time) AS time_window,
  now() AS update_at
FROM nginx_access
WHERE time < now()
GROUP BY status_code, time_window;
```

## Cause an Incident

After traffic has run for about 100 seconds, press `Ctrl+C` in the terminal that runs `backend.py`.
Wait 20 seconds, and start the backend again.

When `traffic.sh` finishes, investigate the incident as if you had not caused it.
The following outputs are from one run. Your timestamps and counts differ.

## Find When the Errors Started

Count requests and errors per minute:

```sql
SELECT date_bin('1 minute'::INTERVAL, time) AS minute,
  count(*) AS requests,
  sum(CASE WHEN status_code BETWEEN 400 AND 499 THEN 1 ELSE 0 END) AS errors_4xx,
  sum(CASE WHEN status_code >= 500 THEN 1 ELSE 0 END) AS errors_5xx,
  round(100.0 * sum(CASE WHEN status_code >= 500 THEN 1 ELSE 0 END) / count(*), 1) AS pct_5xx
FROM nginx_access
GROUP BY minute
ORDER BY minute;
```

```text
+---------------------+----------+------------+------------+---------+
| minute              | requests | errors_4xx | errors_5xx | pct_5xx |
+---------------------+----------+------------+------------+---------+
| 2026-12-27 19:40:00 |      180 |          6 |          0 |       0 |
| 2026-12-27 19:41:00 |      750 |         26 |          0 |       0 |
| 2026-12-27 19:42:00 |      756 |         18 |        208 |    27.5 |
| 2026-12-27 19:43:00 |      731 |         26 |          0 |       0 |
| 2026-12-27 19:44:00 |      280 |         10 |          0 |       0 |
+---------------------+----------+------------+------------+---------+
```

Errors are limited to 19:42, when 27.5% of the requests returned a 5xx status.
The 4xx count does not rise, so the clients are not the cause.

Break the 5xx responses down by path:

```sql
SELECT status_code, path,
  count(*) AS requests,
  min(time) AS first_seen,
  max(time) AS last_seen,
  round(avg(request_time), 3) AS avg_time
FROM nginx_access
WHERE status_code >= 500
GROUP BY status_code, path
ORDER BY requests DESC;
```

```text
+-------------+--------------+----------+---------------------+---------------------+----------+
| status_code | path         | requests | first_seen          | last_seen           | avg_time |
+-------------+--------------+----------+---------------------+---------------------+----------+
|         502 | /api/orders  |      180 | 2026-12-27 19:42:33 | 2026-12-27 19:42:53 |        0 |
|         502 | /api/reports |       19 | 2026-12-27 19:42:33 | 2026-12-27 19:42:52 |    0.056 |
|         502 | /api/missing |        9 | 2026-12-27 19:42:33 | 2026-12-27 19:42:51 |        0 |
+-------------+--------------+----------+---------------------+---------------------+----------+
```

Every path under `/api/` failed for the same 20 seconds, and `/` is not in the list: the whole backend was down.
The average time of the 502 responses is close to zero because the connection to the backend was refused immediately.
The Nginx error log confirms it:

```text
connect() failed (61: Connection refused) while connecting to upstream
```

## Find Slow Requests

Compare the response times of each path:

```sql
SELECT path,
  count(*) AS requests,
  round(approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY request_time), 3) AS p95,
  max(request_time) AS slowest
FROM nginx_access
WHERE status_code < 500
GROUP BY path
ORDER BY p95 DESC;
```

```text
+--------------+----------+-------+---------+
| path         | requests | p95   | slowest |
+--------------+----------+-------+---------+
| /api/reports |      173 | 1.567 |   1.608 |
| /api/orders  |     1749 | 0.038 |   0.168 |
| /api/missing |       86 | 0.002 |   0.025 |
| /            |      481 |     0 |       0 |
+--------------+----------+-------+---------+
```

`/api/reports` is the slow path: its p95 is about 40 times that of `/api/orders`.
List its slowest requests:

```sql
SELECT time, path, request_time, upstream_time, request_id
FROM nginx_access
WHERE request_time > 0.5
ORDER BY request_time DESC
LIMIT 5;
```

```text
+---------------------+--------------+--------------+---------------+----------------------------------+
| time                | path         | request_time | upstream_time | request_id                       |
+---------------------+--------------+--------------+---------------+----------------------------------+
| 2026-12-27 19:43:58 | /api/reports |        1.608 |         1.609 | 2554fb4130c4c42e5c85d7ee2447b463 |
| 2026-12-27 19:44:22 | /api/reports |        1.603 |         1.603 | 1a831464138d46eb6ac23cff379fb766 |
| 2026-12-27 19:42:02 | /api/reports |        1.594 |         1.594 | 1cb815cc41295b413649f2db4fc4757a |
| 2026-12-27 19:41:00 | /api/reports |        1.587 |         1.587 | 4fb781eb15c305c13db38a1652a0e869 |
| 2026-12-27 19:44:12 | /api/reports |        1.586 |         1.586 | 37e9c4d56e3b2ba3566662e07ab6b8a6 |
+---------------------+--------------+--------------+---------------+----------------------------------+
```

`upstream_time` accounts for the whole `request_time`, so the time is spent in the backend.
When `request_time` is much larger than `upstream_time`, look at the client connection or the response size instead.

With a `request_id` from a user report or a backend log, you can fetch that request directly:

```sql
SELECT time, status_code, path, client_ip
FROM nginx_access
WHERE request_id = '2554fb4130c4c42e5c85d7ee2447b463';
```

## Query the Summary

The Flow updates the summary about once a minute. Run it immediately to include the latest rows:

```sql
ADMIN FLUSH_FLOW('nginx_access_1m_flow');
```

```sql
SELECT time_window, status_code, requests, slow_requests, bytes_sent,
  round(uddsketch_calc(0.95, request_time_state), 3) AS p95
FROM nginx_access_1m
ORDER BY time_window, status_code;
```

```text
+---------------------+-------------+----------+---------------+------------+-------+
| time_window         | status_code | requests | slow_requests | bytes_sent | p95   |
+---------------------+-------------+----------+---------------+------------+-------+
| 2026-12-27 19:40:00 |         200 |      174 |            11 |        522 | 0.951 |
| 2026-12-27 19:40:00 |         404 |        6 |             0 |         18 | 0.001 |
| 2026-12-27 19:41:00 |         200 |      724 |            54 |       2172 | 1.072 |
| 2026-12-27 19:41:00 |         404 |       26 |             0 |         78 | 0.001 |
| 2026-12-27 19:42:00 |         200 |      530 |            35 |       1590 |  0.99 |
| 2026-12-27 19:42:00 |         404 |       18 |             0 |         54 | 0.001 |
| 2026-12-27 19:42:00 |         502 |      208 |             1 |      32656 | 0.001 |
| 2026-12-27 19:43:00 |         200 |      705 |            53 |       2115 | 1.051 |
| 2026-12-27 19:43:00 |         404 |       26 |             0 |         78 | 0.007 |
| 2026-12-27 19:44:00 |         200 |      270 |            20 |        810 | 1.072 |
| 2026-12-27 19:44:00 |         404 |       10 |             0 |         30 | 0.006 |
+---------------------+-------------+----------+---------------+------------+-------+
```

The incident is visible in the summary as well: 208 responses with status 502 at 19:42, the same number as in the raw table.
A dashboard that reads this table scans a few rows per minute, whatever the request rate.

Merge the per-minute states to get the p95 of each hour:

```sql
SELECT date_bin('1 hour'::INTERVAL, time_window) AS hour,
  sum(requests) AS requests,
  round(uddsketch_calc(0.95, uddsketch_merge(128, 0.01, request_time_state)), 3) AS p95
FROM nginx_access_1m
GROUP BY hour
ORDER BY hour;
```

```text
+---------------------+----------+------+
| hour                | requests | p95  |
+---------------------+----------+------+
| 2026-12-27 19:00:00 |     2697 | 0.99 |
+---------------------+----------+------+
```

## Clean Up

Stop `traffic.sh`, Vector, and `backend.py` with `Ctrl+C`, and stop Nginx:

```bash
nginx -p "$PWD" -e logs/error.log -c nginx.conf -s quit
```

Remove the Flow and the tables:

```sql
DROP FLOW nginx_access_1m_flow;
DROP TABLE nginx_access_1m;
DROP TABLE nginx_access;
```

Delete the `nginx-tutorial` directory. To delete the pipeline, see [Delete a Pipeline](/user-guide/logs/manage-pipelines.md#delete-a-pipeline).

## Next Steps

- Run the [Nginx demo](https://github.com/GreptimeTeam/demo-scene/tree/main/nginx-log-metrics), which adds Nginx metrics and Grafana dashboards, with Docker Compose.
- Adapt the pipeline to your log format with [Pipeline Configuration](/reference/pipeline/pipeline-config.md).
- Learn more about [managing Flows](/user-guide/flow-computation/manage-flow.md) and the [Vector integration](/user-guide/ingest-data/for-observability/vector.md).
