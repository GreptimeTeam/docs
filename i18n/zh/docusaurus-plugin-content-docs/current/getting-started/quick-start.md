---
title: "快速开始"
keywords: [快速开始, SQL, PromQL, 建表, 写入数据, 查询数据, metrics, logs, traces, 关联查询, GreptimeDB Dashboard]
description: 用 SQL 向 GreptimeDB 写入指标、日志和链路追踪数据，用一条查询关联三种信号，并在同一份数据上执行 PromQL。
---

# 快速开始

开始之前，请确保已[安装 GreptimeDB](./installation/overview.md)。

本指南用 SQL 建表，写入指标、日志和链路追踪数据，并用一条查询关联三种信号。SQL 同时也是 GreptimeDB 的管理入口，用于建表、设置 TTL 策略、配置索引等。

:::tip 已经在用 Prometheus、OpenTelemetry、Loki 或 Elasticsearch？
可以直接用现有工具写入数据，不需要手动建表（GreptimeDB 会[自动建表](/user-guide/ingest-data/overview.md#自动生成表结构)）：
- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md)
- [OpenTelemetry (OTLP)](/user-guide/ingest-data/for-observability/opentelemetry.md)
- [Loki 协议](/user-guide/ingest-data/for-observability/loki.md)
- [Elasticsearch](/user-guide/ingest-data/for-observability/elasticsearch/)

继续阅读本指南，了解数据进来之后能做什么。
:::

**本指南包括：**
- 用 SQL 写入指标，比较各个 Pod 的 p95 延迟
- 用全文索引按关键词搜索日志
- **用一条 SQL 关联指标、日志和链路追踪**
- 通过 HTTP 和 SQL 执行 PromQL

示例数据来自一个网上商店：支付服务 `payment` 运行在两个 Pod 中，`payment-1` 从 `2026-12-01 10:00:10` 开始变慢。时间均为 UTC。

## 连接 GreptimeDB

打开内置 Dashboard `http://127.0.0.1:4000/dashboard`，逐条执行本指南中的 SQL。也可以使用 MySQL 或 PostgreSQL 客户端：

```shell
mysql -h 127.0.0.1 -P 4002
```

```shell
psql -h 127.0.0.1 -p 4003 -d public
```

默认未开启[认证](/user-guide/deployments-administration/authentication/overview.md)，连接时不需要用户名和密码。其他连接方式参见[协议](/user-guide/protocols/overview.md)。

<AnchorAlias id="建表" />
<AnchorAlias id="正常阶段200010-之前" />
<AnchorAlias id="异常阶段200010-之后" />
<AnchorAlias id="metrics-表" />
<AnchorAlias id="写入数据" />
<AnchorAlias id="查询数据" />

## 写入和查询指标

创建一张表，保存 gRPC 调用的延迟，单位为毫秒：

```sql
CREATE TABLE grpc_latencies (
  ts TIMESTAMP TIME INDEX,
  pod STRING,
  method_name STRING,
  latency DOUBLE,
  PRIMARY KEY (pod, method_name)
);
```

- `ts` 是[时间索引](/user-guide/concepts/data-model.md)。
- `pod` 和 `method_name` 是 [Tag](/user-guide/concepts/data-model.md) 列，标识一条时间线。
- `latency` 是 [Field](/user-guide/concepts/data-model.md) 列，保存测量值。

本指南用 SQL 建表。通过 OpenTelemetry、Prometheus Remote Write、InfluxDB Line Protocol 等协议写入时，GreptimeDB 会[自动建表](/user-guide/ingest-data/overview.md#自动生成表结构)。

写入两个 Pod 在 15 秒内的数据：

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

比较两个 Pod 从 `10:00:10` 开始的延迟：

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

`payment-1` 的 p95 延迟为 4165 ms，`payment-2` 为 115 ms。

### 按 Tag 和时间过滤

查询 `payment-1` 最近的延迟：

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

### Range Query

用 [Range Query](/reference/sql/range.md) 按 5 秒窗口计算 p95 延迟，`ts` 是窗口的起始时间：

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

<AnchorAlias id="logs-表" />
<AnchorAlias id="异常期间的错误日志" />
<AnchorAlias id="全文搜索日志" />

## 写入和搜索日志

创建一张表，保存应用日志：

```sql
CREATE TABLE app_logs (
  ts TIMESTAMP TIME INDEX,
  pod STRING,
  log_level STRING,
  log_msg STRING FULLTEXT INDEX WITH('case_sensitive' = 'false'),
  PRIMARY KEY (pod, log_level)
) WITH ('append_mode'='true');
```

- `log_msg` 列的[全文索引](/user-guide/manage-data/data-index.md#全文索引)用于加速关键词搜索。
- [`append_mode`](/user-guide/deployments-administration/performance-tuning/design-table.md#何时使用-append-only-表) 保留每一行，不做去重，适合日志。

写入两个 Pod 的日志：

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

用 `@@` 操作符搜索关键词，更多搜索方式参见[全文搜索](/user-guide/logs/fulltext-search.md)：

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

<AnchorAlias id="traces-表" />
<AnchorAlias id="异常期间的-trace-span" />

## 写入链路追踪

创建一张表，保存请求的 span。`trace_id` 列的[跳数索引](/user-guide/manage-data/data-index.md#跳数索引)用于加速按 trace 查询：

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

每个请求包含两个 span：`checkout` 服务的 `PlaceOrder` 和 `payment` 服务的 `Charge`：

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

## 关联 Metrics、Logs 和 Traces

三种信号保存在同一个数据库中，可以用一条 SQL 关联。下面的查询按 Pod 和 5 秒窗口，返回 p95 延迟、错误日志数和慢 span：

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

**从 `10:00:10` 开始，`payment-1` 的 p95 延迟升到 4200 ms，同时出现超时错误和慢 `Charge` span，`payment-2` 不受影响。** 一条查询就能对照指标、日志和链路追踪，不需要在多个系统之间切换。

[样例数据](./sample-data.md)提供 10 万行日志、Kubernetes 指标和 trace，可以继续用它排查一次完整的故障。

## 用 PromQL 查询

GreptimeDB 原生支持 [PromQL](/user-guide/query-data/promql.md)。通过 Prometheus 兼容的 HTTP API 查询同一张表：

```bash
curl -X POST \
  --data-urlencode 'query=round(quantile_over_time(0.95, grpc_latencies[5s]))' \
  --data-urlencode 'start=2026-12-01T10:00:15Z' \
  --data-urlencode 'end=2026-12-01T10:00:15Z' \
  --data-urlencode 'step=5s' \
  'http://localhost:4000/v1/prometheus/api/v1/query_range'
```

<details>
<summary>返回结果</summary>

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

### SQL + PromQL 混合查询

用 [TQL](/reference/sql/tql.md) 在 SQL 客户端中执行 PromQL：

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

PromQL 的 `[5s]` 统计每个时间点之前的 5 秒，而 SQL Range Query 的窗口从 `ts` 开始。需要在相同窗口内关联 PromQL 结果和日志时，参见[用一条 SQL 汇总多种信号](./sample-data.md#用一条-sql-汇总多种信号)。

## GreptimeDB Dashboard

内置[控制台](./installation/greptimedb-dashboard.md)的地址为 `http://localhost:4000/dashboard`。**Table Query** 支持 SQL 和 PromQL，**Metrics Query**、**Logs Query** 和 **Traces Query** 提供各类信号的专用视图。

## 下一步

**接入现有栈：**
- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md) — 把 Prometheus 指向 GreptimeDB
- [OpenTelemetry](/user-guide/ingest-data/for-observability/opentelemetry.md) — 配置 OTel Collector 发送 metrics、logs、traces
- [Jaeger](/user-guide/query-data/jaeger.md) — 用 GreptimeDB 作为 Jaeger 的存储后端
- [Loki](/user-guide/ingest-data/for-observability/loki.md) — 用 Loki 协议发送日志
- [Elasticsearch](/user-guide/ingest-data/for-observability/elasticsearch/) — 用 Elasticsearch `_bulk` API 发送日志、traces 和事件
- 查看[所有写入方式](/user-guide/ingest-data/overview/#推荐的数据写入方法)

**可视化和监控：**
- [Grafana 集成](/user-guide/integrations/grafana.md) — 用 SQL 或 PromQL 数据源连接 Grafana
- [内置 Dashboard](/getting-started/installation/greptimedb-dashboard.md) — `http://localhost:4000/dashboard`

**深入了解：**
- [为什么选择 GreptimeDB](/user-guide/concepts/why-greptimedb.md) — 架构、成本对比、竞品比较
- [Observability 2.0 与宽事件](/user-guide/concepts/observability-2.md) — 宽事件的适用场景和成本
- [Demo 场景](https://github.com/GreptimeTeam/demo-scene/) — 更多动手示例
- [用户指南](/user-guide/overview.md) — 完整参考
