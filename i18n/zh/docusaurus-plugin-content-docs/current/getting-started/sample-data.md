---
keywords: [样例数据, 示例数据集, 日志, 指标, 链路追踪, 演示]
description: 将一小时的样例日志、指标和链路追踪数据写入 GreptimeDB，并关联查询。
---

# 样例数据

样例数据是一个小型网上商店一小时内的日志、指标和链路追踪数据，商店运行在 Kubernetes 的 `shop` 命名空间中。UTC 时间 2026 年 12 月 1 日 00:20 到 00:30，支付渠道超时，部分订单支付失败。其他指南中的示例也使用这份数据。

| 表 | 内容 |
| --- | --- |
| `logs` | `frontend`、`checkout`、`payment`、`inventory` 四个服务的 10 万行 JSON 格式应用日志 |
| `http_requests_total`、`http_request_duration_seconds_*` | 请求计数器和延迟直方图，表结构与 Prometheus Remote Write 自动创建的相同 |
| `container_cpu_usage_seconds_total`、`container_memory_working_set_bytes`、`kube_pod_container_status_restarts_total` | 各 Pod 的 CPU、内存和重启次数，指标名称与 cAdvisor 和 kube-state-metrics 相同 |
| `opentelemetry_traces` | 1,250 条 trace，包含全部失败请求和一部分正常请求 |

日志的格式如下。属于某条 trace 的日志还带有 `trace_id` 字段：

```json
{"ts":1796083200240,"namespace":"shop","pod":"frontend-7d9c5b6f8d-t8wvn","service":"frontend","level":"INFO","message":"POST /checkout status=200 order_id=717950","status":200,"duration_ms":136}
```

## 加载数据

[安装并启动 GreptimeDB](./installation/overview.md) 后执行以下命令。命令会创建 `sample` 数据库，并写入三个压缩文件，合计约 1.1 MB。表由 GreptimeDB 自动创建。

```shell
curl http://localhost:4000/v1/sql -d 'sql=CREATE DATABASE sample'

# 日志
curl -fsSL https://docs.greptime.cn/sample-data/logs.ndjson.gz |
  curl "http://localhost:4000/v1/ingest?db=sample&table=logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
    -H "Content-Type: application/x-ndjson" -H "Content-Encoding: gzip" --data-binary @-

# 指标
curl -fsSL https://docs.greptime.cn/sample-data/metrics.pb.gz |
  curl "http://localhost:4000/v1/otlp/v1/metrics" -H "X-Greptime-DB-Name: sample" \
    -H "Content-Type: application/x-protobuf" -H "Content-Encoding: gzip" --data-binary @-

# 链路追踪
curl -fsSL https://docs.greptime.cn/sample-data/traces.pb.gz |
  curl "http://localhost:4000/v1/otlp/v1/traces" -H "X-Greptime-DB-Name: sample" \
    -H "X-Greptime-Pipeline-Name: greptime_trace_v2" \
    -H "Content-Type: application/x-protobuf" -H "Content-Encoding: gzip" --data-binary @-
```

用 MySQL 客户端连接 `sample` 数据库：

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

也可以在[控制台](./installation/greptimedb-dashboard.md) `http://localhost:4000/dashboard` 中执行查询。选择 `sample` 数据库，并将时间范围设为 UTC 时间 2026 年 12 月 1 日 00:00 到 01:00。

每个文件只需写入一次。日志表和 trace 表是 append-only 表，重复写入会产生重复的行。

## 查找支付失败的原因

先用指标确定 `payment` 服务何时返回 `504`。下面的查询在 SQL 中执行 PromQL：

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

`increase` 会[外推](https://prometheus.io/docs/prometheus/latest/querying/functions/#increase)到窗口边界，因此结果接近实际的失败请求数 333，但不完全相等。

再检查 `payment` 的 Pod。CPU 用量在故障前后没有变化，也没有重启，可以排除资源问题：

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

日志中有具体错误：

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

最后关联日志和 trace，查看一次失败请求经过的服务：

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

这次请求共 3,158 毫秒，其中 3,091 毫秒在等待支付渠道。

## 删除数据

```sql no-run
DROP DATABASE sample;
```

## 下一步

- [用自己的数据评估](./evaluate-with-your-own-data.md)：测量压缩后的大小，再换成自己的日志。
- [全文搜索](/user-guide/logs/fulltext-search.md)、[PromQL](/user-guide/query-data/promql.md)和[链路追踪](/user-guide/traces/read-write.md)：在这份数据上执行更多查询。
- [存储 MQTT 设备读数并降采样](/tutorials/iot-mqtt-downsampling.md)：使用设备数据的 IoT 示例。
