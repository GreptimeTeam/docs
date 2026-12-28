---
keywords: [OpenTelemetry, OTel Collector, 指标, 日志, 链路追踪, 根因分析, SQL JOIN, 可观测性, GreptimeDB]
description: 将 Python 服务的指标、日志和链路追踪经 OpenTelemetry Collector 写入 GreptimeDB，用 SQL 关联三类数据，找到故障原因。
---

# 关联指标、日志和链路追踪定位故障原因

一家网店的下单请求开始失败。下单的代码没有改过，它自己的查询也很快。
失败的请求只是受害者，真正的原因是另一个请求，而它不会出现在这些失败请求的 trace 里。

GreptimeDB 将指标、日志和链路追踪存储在同一个数据库中，一条 SQL 就能关联三类数据。
本教程将一个小型 Python 服务的三类数据经 OpenTelemetry Collector 写入 GreptimeDB，
制造上述故障，再用 SQL 找出引发故障的请求。

## 架构概览

```mermaid
flowchart LR
  shop[shop<br/>Python 服务] -- OTLP --> otel[OpenTelemetry Collector]
  otel -- 链路追踪 --> t[(opentelemetry_traces)]
  otel -- 日志 --> l[(opentelemetry_logs)]
  otel -- 指标 --> m[(每个指标一张表)]
```

## 前提条件

- 一个新的 GreptimeDB 实例，数据目录为空，以[单机模式](/getting-started/installation/greptimedb-standalone.md)运行，使用默认端口。本教程会修改和删除 `public` 数据库中的表。如果本机已在运行 GreptimeDB，先停止它，再从另一个目录启动新实例，使用独立的 `greptimedb_data`
- `otelcol-contrib` 二进制文件，从 [OpenTelemetry Collector 发布页](https://github.com/open-telemetry/opentelemetry-collector-releases/releases)下载
- Python 3、`curl` 和 MySQL 客户端

本教程在 macOS 上使用以下版本测试通过：

| 组件 | 版本 |
| --- | --- |
| GreptimeDB | v1.4.0-beta.2 和 v1.4.0-nightly-20261223 |
| OpenTelemetry Collector Contrib | 0.167.0 |
| OpenTelemetry Python | SDK 1.46.2，instrumentation 0.67b2 |
| Python | 3.11 |

创建工作目录并安装 Python 包：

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

后续命令都在该目录下执行。每打开一个新终端，先激活虚拟环境。

## 启动 Collector

创建 `otelcol.yaml`：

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

不同类型的数据需要不同的 header，因此各自使用一个 exporter。
`x-greptime-pipeline-name: greptime_trace_v2` 选择将 span 属性存入 `JSON2` 列的 [Trace 数据模型](/user-guide/traces/data-model.md#greptime_trace_v2)。

启动 Collector：

```bash
otelcol-contrib --config otelcol.yaml
```

## 启动服务

创建 `shop.py`：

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

该服务有两个接口，共用一个大小为 5 的数据库连接池：

- `POST /checkout` 占用连接 10 到 40 毫秒。如果两秒内拿不到连接，返回 `503`。
- `GET /reports/daily` 占用连接 6 秒。

连接池是模拟的，本教程不需要真实的数据库。

OpenTelemetry 的 Flask instrumentation 会为每个请求创建 span 并记录耗时指标。
`shop.py` 为等待连接和执行查询各加了一个 span，并用两个 gauge 记录连接池的状态。
每条日志都带有产生它的请求的 trace ID 和 span ID。

创建 `run-shop.sh`，配置 OpenTelemetry SDK 并启动服务：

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

`OTEL_METRIC_EXPORT_INTERVAL` 的单位是毫秒。本教程每 5 秒导出一次指标，使短暂的故障也能覆盖多个数据点。

在第二个终端启动服务：

```bash
bash run-shop.sh
```

## 制造故障

创建 `checkouts.sh`，每秒发送约 9 个下单请求：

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

创建 `reports.sh`，模拟导出报表的定时任务，每轮同时导出 5 份：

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

在第三个终端开始下单，40 秒后运行报表任务：

```bash
bash checkouts.sh 95 &
sleep 40
bash reports.sh
wait
```

脚本结束后等待约 10 秒，让 SDK 导出剩余的数据，
然后连接 GreptimeDB：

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

这些表在第一批数据到达时由 GreptimeDB 自动创建。
OTLP 指标名会转换为 Prometheus 风格：
以秒为单位的 `http.server.request.duration` 对应 `http_server_request_duration_seconds_bucket`、`_count` 和 `_sum` 三张表，`shop.db.pool.used` 对应 `shop_db_pool_used`。

以下各节的输出来自一次实际运行，时间戳和数量会与你的结果不同。

## 从指标看到症状

错误率告警读取的就是请求指标。
`http_server_request_duration_seconds_count` 是累计计数器，减去上一个采样值即可得到每个间隔内的请求数：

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

下单请求从 19:46:10 到 19:46:40 出现失败。指标给出了故障的时间和规模，但没有给出原因。

## 按时间关联三类数据

以 10 秒为窗口，对每类数据分别聚合，再按窗口关联：

- 链路追踪：下单请求数和 p95 延迟
- 指标：已占用的连接数和正在等待连接的请求数
- 日志：错误数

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

三类数据的变化对得上。
连接池用满 5 个连接后，最多有 19 个请求在等待，p95 延迟从约 50 毫秒升到两秒的超时上限。
各窗口的下单请求数没有变化，说明耗尽连接池的不是下单流量。

## 跟踪一个失败的请求

取最近一条错误日志，用它的 trace ID 列出该请求的所有 span。
同时按 span ID 关联，日志就会显示在产生它的 span 旁边：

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

这次下单的两秒都花在 `db.acquire` 上，并且没有 `db.query` span，说明它始终没有拿到连接。
这条 trace 到此为止。接下来要查的是：那 5 个连接被谁占用了？

## 找出占用连接的请求

占用者在别的 trace 里：它的 `db.query` span 与失败请求的等待时间有重叠。
再做一次关联：

- `failed` 从错误日志出发，找到每个失败请求的 `db.acquire` span。
- `held` 列出所有 `db.query` span 及其所属的请求。
- 最后的 JOIN 将每次等待与等待期间正在执行的查询对应起来。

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

148 个失败的下单请求在等待期间，都有 `GET /reports/daily` 占用着连接，每次占用 6 秒。故障原因就是报表任务。

`span_attributes` 是 [`JSON2`](/user-guide/logs/json2.md) 列，其中的键可以像子列一样读取。
键名包含点号时，在 MySQL 协议中用反引号引用。使用 PostgreSQL 客户端时改用双引号。

## 修复并验证

为报表分配单独的连接池，使它不再影响下单。
在 `shop.py` 中，在原有连接池之后新增一个：

```python
pool = Pool(POOL_SIZE)
report_pool = Pool(POOL_SIZE)
```

在 `daily_report` 中使用它：

```python
    report_pool.query("SELECT * FROM orders ORDER BY created_at", 6)
```

重启 `run-shop.sh`，再次运行负载：

```bash
bash checkouts.sh 40 &
sleep 8
bash reports.sh
wait
```

再次执行[按时间关联三类数据](#按时间关联三类数据)中的查询。从新增的行可以看到，报表任务照常运行，下单不再受影响：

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

## 用于生产的表结构

自动创建的表已经具备这些查询所需的类型和索引：

- 链路追踪表和日志表的 `timestamp` 是 `TIMESTAMP(9)`，`duration_nano` 是以纳秒为单位的 `BIGINT`。
- 两张表的 `trace_id` 都有跳数索引，可以快速查找单条 trace。`body` 有全文索引。
- 两张表都是 append-only 表，`service_name` 是 tag 列。

为每类数据设置 [TTL](/reference/sql/alter.md#alter-table-options) 以控制保留时间。
各指标表的数据都存储在 `greptime_physical_table` 中，一条语句即可覆盖所有指标：

```sql
ALTER TABLE opentelemetry_traces SET 'ttl' = '7d';
ALTER TABLE opentelemetry_logs SET 'ttl' = '30d';
ALTER TABLE greptime_physical_table SET 'ttl' = '90d';
```

## 清理

用 `Ctrl+C` 停止服务和 Collector，然后删除表：

```sql
DROP TABLE opentelemetry_traces, opentelemetry_traces_services, opentelemetry_traces_operations;
DROP TABLE opentelemetry_logs;
DROP TABLE shop_db_pool_used, shop_db_pool_pending, http_server_active_requests;
DROP TABLE http_server_request_duration_seconds_bucket;
DROP TABLE http_server_request_duration_seconds_count;
DROP TABLE http_server_request_duration_seconds_sum;
```

`greptime_physical_table` 由写入该数据库的所有指标共用，予以保留。如果按本教程设置过它的 TTL，执行以下语句取消：

```sql
ALTER TABLE greptime_physical_table UNSET 'ttl';
```

最后删除 `otel-tutorial` 目录。

## 下一步

- 运行 [OpenTelemetry Playground](https://github.com/GreptimeTeam/demo-scene/tree/main/opentelemetry-playground)，它将 OpenTelemetry Astronomy Shop 的数据写入 GreptimeDB，附带 Grafana 仪表盘和一个可供排查的支付故障。
- 使用 [Jaeger 数据源](/user-guide/query-data/jaeger.md)在 Grafana 中查看链路追踪。
- 了解 [OTLP 数据与表的映射关系](/user-guide/ingest-data/for-observability/opentelemetry.md)，以及 [OTel Collector](/user-guide/ingest-data/for-observability/otel-collector.md) 的鉴权配置。
