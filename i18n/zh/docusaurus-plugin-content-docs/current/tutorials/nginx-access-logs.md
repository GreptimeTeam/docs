---
keywords: [Nginx, 访问日志, Vector, Pipeline, Flow, 状态码, 慢请求, 日志分析, GreptimeDB]
description: 使用 Vector 采集 Nginx 访问日志，由 GreptimeDB Pipeline 解析，用 SQL 定位出错和变慢的请求，并用 Flow 维护每分钟汇总。
---

# 使用 GreptimeDB 分析 Nginx 访问日志

告警响起，用户反馈页面报错。
答案在访问日志里：从哪一分钟开始出错，哪些路径受影响，问题出在 Nginx 还是后端。
本教程将 Nginx 访问日志解析成带类型的列写入 GreptimeDB，用 SQL 回答这些问题，
并创建一个 Flow 维护每分钟汇总，供仪表盘和长期趋势查询使用。

## 架构概览

```mermaid
flowchart LR
  nginx[Nginx<br/>access.log] --> vector[Vector]
  vector -- HTTP --> pipeline[GreptimeDB Pipeline<br/>nginx_access]
  pipeline --> raw[(nginx_access)]
  raw --> flow[Flow] --> summary[(nginx_access_1m)]
```

- **Vector** 持续读取日志文件，将每一行发送给 GreptimeDB。
- **Pipeline** 将日志行拆分为列，转换类型并建立索引。
- **Flow** 按分钟和状态码聚合原始日志，每个组合保存一行。

## 前提条件

- 一个新的 GreptimeDB 实例，数据目录为空，以[单机模式](/getting-started/installation/greptimedb-standalone.md)运行，使用默认端口。本教程会修改和删除 `public` 数据库中的表。如果本机已在运行 GreptimeDB，先停止它，再从另一个目录启动新实例，使用独立的 `greptimedb_data`
- [Nginx](https://nginx.org/en/docs/install.html) 1.19.5 或更高版本
- [Vector](https://vector.dev/docs/setup/installation/)
- Python 3、`curl` 和 MySQL 客户端

本教程在 macOS 上使用以下版本测试通过：

| 组件 | 版本 |
| --- | --- |
| GreptimeDB | v1.4.0-beta.2 和 v1.4.0-nightly-20261223 |
| Nginx | 1.30.9 |
| Vector | 0.64.0 |
| Python | 3.11 |

创建工作目录，后续命令都在该目录下执行：

```bash
mkdir -p nginx-tutorial/{logs,temp,vector-data}
cd nginx-tutorial
```

## 创建 Pipeline

Nginx 预定义的 `combined` 日志格式不包含耗时。
本教程在它后面追加三个字段：

- `$request_time`：从读取客户端的第一个字节到写入日志的秒数
- `$upstream_response_time`：等待后端响应的秒数。如果一个请求发往多个后端，例如重试时，Nginx 会依次写入每个后端的值，如 `0.001, 0.034`
- `$request_id`：请求的唯一 ID

日志行如下：

```text
127.0.0.1 - - [28/Dec/2026:03:40:41 +0800] "GET /api/orders?id=1 HTTP/1.1" 200 3 "-" "curl/8.7.1" 0.033 "0.034" 1d14b08575502a3d778345d253826bc5
```

创建 `nginx_access.yaml`：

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

该 Pipeline 的处理逻辑如下：

- `dissect` 处理器拆分日志行，`date` 处理器解析带时区偏移的本地时间。
- `vrl` 处理器将请求拆分为 `method`、`path` 和 `query`，查询参数不同的请求因此归入同一路径。它还会把同一请求在各后端上的耗时相加。没有经过后端的请求，Nginx 写入 `-`，对应的值为 `NULL`。表的 TTL 也在这里设为 30 天。
- `select` 处理器只保留列出的字段，丢弃原始日志行。
- `status_code` 是 tag 列。它的取值少，大多数查询都会按它过滤。
- `path` 和 `request_id` 使用[跳数索引](/user-guide/manage-data/data-index.md#skipping-index)，适合取值很多的列。
- `request_time` 和 `upstream_time` 是 `DOUBLE` 列，`body_bytes` 是 `BIGINT` 列，SQL 可以直接聚合，无需转换类型。

上传 Pipeline：

```bash
curl -X POST "http://127.0.0.1:4000/v1/pipelines/nginx_access" \
  -F "file=@nginx_access.yaml"
```

```json
{"pipelines":[{"name":"nginx_access","version":"2026-12-27 19:40:39.122059"}],"execution_time_ms":9}
```

## 启动 Nginx 和后端

创建 `nginx.conf`。Nginx 直接响应 `/`，并将 `/api/` 转发到 `8081` 端口的后端：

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

创建 `backend.py`。`/api/orders` 在 30 毫秒内返回，`/api/reports` 需要 0.8 到 1.6 秒：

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

在第二个终端启动后端：

```bash
python3 backend.py
```

在第一个终端启动 Nginx，它会在后台运行：

```bash
nginx -p "$PWD" -e logs/error.log -c nginx.conf
```

如果要使用已有的 Nginx，将 `log_format` 和 `access_log` 指令加入其配置并重新加载。

## 使用 Vector 发送日志

创建 `vector.toml`：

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

- `pipeline_name` 指定 Pipeline，`table` 指定目标表。第一行日志到达时，GreptimeDB 根据 Pipeline 自动建表。
- `skip_error = "true"` 会跳过与日志格式不匹配的行，并写入同一批次的其他行。不设置时，一行不匹配会导致整批日志被拒绝。
- `data_dir` 保存读取位置，Vector 重启后从上次的位置继续读取。

在第三个终端启动 Vector：

```bash
vector --config vector.toml
```

## 生成流量

创建 `traffic.sh`：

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

在第四个终端运行四分钟：

```bash
bash traffic.sh 240
```

在第一个终端连接 GreptimeDB：

```bash
mysql -h 127.0.0.1 -P 4002 public
```

查看 Pipeline 创建的表：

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

`append_mode = 'true'` 使每个请求都保存为单独的一行，时间戳相同的请求也不会互相覆盖。

## 使用 Flow 维护每分钟汇总

在流量运行期间创建汇总表和 Flow：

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

- `slow_requests` 统计耗时超过 0.5 秒的请求。
- `request_time_state` 保存响应时间的 [UDDSketch 状态](/reference/sql/functions/approximate.md)。状态可以合并，因此同一张表能给出每分钟、每小时或每天的 p95。
- `EXPIRE AFTER` 将重新计算的范围限定在最近一小时的数据，更早的汇总结果保持不变。
- 汇总数据保留 365 天，原始日志保留 30 天。

Flow 处理创建之后有数据写入的时间窗口。
如果要为表中已有的日志补上汇总，用 `INSERT INTO ... SELECT` 执行一次聚合：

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

## 制造一次故障

流量运行约 100 秒后，在运行 `backend.py` 的终端按 `Ctrl+C`。
等待 20 秒，再重新启动后端。

`traffic.sh` 结束后，假设事先不知道原因，开始排查。
以下输出来自一次实际运行，时间戳和数量会与你的结果不同。

## 确定出错时间

统计每分钟的请求数和错误数：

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

错误集中在 19:42，这一分钟有 27.5% 的请求返回 5xx。
4xx 数量没有上升，可以排除客户端的原因。

按路径拆分 5xx 响应：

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

`/api/` 下的所有路径在同样的 20 秒内失败，而 `/` 不在列表中，说明整个后端不可用。
502 响应的平均耗时接近 0，因为到后端的连接被立即拒绝。
Nginx 错误日志印证了这一点：

```text
connect() failed (61: Connection refused) while connecting to upstream
```

## 查找慢请求

比较各路径的响应时间：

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

变慢的是 `/api/reports`，它的 p95 约为 `/api/orders` 的 40 倍。
列出最慢的请求：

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

`upstream_time` 几乎等于 `request_time`，时间花在后端。
如果 `request_time` 远大于 `upstream_time`，应检查客户端连接或响应大小。

从用户反馈或后端日志中拿到 `request_id` 后，可以直接查到对应的请求：

```sql
SELECT time, status_code, path, client_ip
FROM nginx_access
WHERE request_id = '2554fb4130c4c42e5c85d7ee2447b463';
```

## 查询汇总表

Flow 大约每分钟更新一次汇总。立即执行一次，将最新的数据计算在内：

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

汇总表同样反映出这次故障：19:42 有 208 个 502 响应，与原始表的统计一致。
无论请求量多大，读取这张表的仪表盘每分钟只需扫描几行数据。

合并每分钟的状态，得到每小时的 p95：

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

## 清理

用 `Ctrl+C` 停止 `traffic.sh`、Vector 和 `backend.py`，然后停止 Nginx：

```bash
nginx -p "$PWD" -e logs/error.log -c nginx.conf -s quit
```

删除 Flow 和表：

```sql
DROP FLOW nginx_access_1m_flow;
DROP TABLE nginx_access_1m;
DROP TABLE nginx_access;
```

最后删除 `nginx-tutorial` 目录。如需删除 Pipeline，请参考[删除 Pipeline](/user-guide/logs/manage-pipelines.md#删除-pipeline)。

## 下一步

- 使用 Docker Compose 运行 [Nginx 演示项目](https://github.com/GreptimeTeam/demo-scene/tree/main/nginx-log-metrics)，其中还包括 Nginx 指标和 Grafana 仪表盘。
- 参考 [Pipeline 配置](/reference/pipeline/pipeline-config.md)，让 Pipeline 适配自己的日志格式。
- 了解 [Flow 管理](/user-guide/flow-computation/manage-flow.md)和 [Vector 集成](/user-guide/ingest-data/for-observability/vector.md)。
