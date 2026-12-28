---
keywords: [数据模型, 统一可观测数据模型, 时间索引, Tag, Timestamp, Field, Metrics, Logs, Traces]
description: 介绍 GreptimeDB 的统一可观测数据模型，包括关系表、时间索引以及 Tag、Timestamp、Field 列语义。
---

# 数据模型

## 模型

GreptimeDB 的统一可观测数据模型以关系表为基础，并增加时间索引以及 `Tag`、`Timestamp`、`Field` 三类列语义。Metrics、logs、traces 和事件数据共用这套模型，并分别存放在各自的表中。

![指标、日志和 trace 使用各自的表，都由 Tag、Timestamp 和 Field 三类列组成，共用一个查询引擎。](/unified-observability-model.zh.svg)

每张表都有表名和唯一的时间索引。各类列的含义如下：

- `Tag` 列参与主键，用来组织相关的数据行。在 metrics 表中，Tag 通常对应标识时间序列的 labels。Tag 不是必选项，append-only 日志表和事件表可以没有主键列。
- `Timestamp` 列通过 `TIME INDEX` 声明为时间索引，用来记录事件或采样时间。GreptimeDB 据此按时间组织数据，并优化时间范围查询。
- `Field` 列保存测量值、日志内容、trace 属性或其他数据，可以使用数值、字符串、JSON、时间戳等 GreptimeDB 支持的数据类型。

数据按主键和时间戳排序存储。主键和时间戳都相同时，表默认只保留最后写入的一行；[append-only 表](/reference/sql/create.md#创建-append-only-表)保留所有行。文件布局参见[存储引擎](/contributor-guide/datanode/storage-engine.md#sst-文件中的数据布局)。

通过大多数协议写入时，GreptimeDB 会按这套模型[自动建表](/user-guide/ingest-data/overview.md#自动生成表结构)。需要自行选择主键和索引时，参见[表设计指南](/user-guide/deployments-administration/performance-tuning/design-table.md)。

### Metrics

Prometheus Remote Write 为每个指标创建一张表。例如，Prometheus 采集到以下样本：

```text
http_requests_total{job="payment", instance="10.244.1.14:8080", namespace="shop", pod="payment-6c8d9f7b54-2vnfx", method="POST", code="200"} 2331
http_requests_total{job="payment", instance="10.244.1.14:8080", namespace="shop", pod="payment-6c8d9f7b54-2vnfx", method="POST", code="504"} 169
```

样本写入时，GreptimeDB 自动创建 `http_requests_total` 表：

```sql
DESC TABLE http_requests_total;
```

```text
+--------------------+----------------------+------+------+---------+---------------+
| Column             | Type                 | Key  | Null | Default | Semantic Type |
+--------------------+----------------------+------+------+---------+---------------+
| code               | String               | PRI  | YES  |         | TAG           |
| greptime_timestamp | TimestampMillisecond | PRI  | NO   |         | TIMESTAMP     |
| greptime_value     | Float64              |      | YES  |         | FIELD         |
| instance           | String               | PRI  | YES  |         | TAG           |
| job                | String               | PRI  | YES  |         | TAG           |
| method             | String               | PRI  | YES  |         | TAG           |
| namespace          | String               | PRI  | YES  |         | TAG           |
| pod                | String               | PRI  | YES  |         | TAG           |
+--------------------+----------------------+------+------+---------+---------------+
```

- 每个 label 是一个 Tag 列，一组 label 值标识一条时间序列。
- `greptime_timestamp` 是 Timestamp 列，也是时间索引。
- `greptime_value` 是 Field 列，保存样本值。

每个样本对应一行。这张表包含在[样例数据](/getting-started/sample-data.md)中，可以用 PromQL 或 SQL 查询。映射规则参见 [Prometheus 数据模型](/user-guide/ingest-data/for-observability/prometheus.md#数据模型)。

[InfluxDB 行协议](/user-guide/protocols/influxdb-line-protocol.md)等协议可以在一行中写入多个测量值，每个测量值对应一个 Field 列。

### Logs

Web Server 访问日志通常适合使用 append-only 表：

```sql
CREATE TABLE access_logs (
  access_time TIMESTAMP TIME INDEX,
  remote_addr STRING,
  http_status STRING,
  http_method STRING,
  http_refer STRING,
  user_agent STRING,
  request STRING
) WITH ('append_mode' = 'true');
```

- `access_time` 是 Timestamp 列。
- 表没有 Tag 列或主键。
- 其余列都是 Field。
- [`append_mode`](/reference/sql/create.md#创建-append-only-表)会关闭去重和删除，适合不可变的日志记录，不适合需要更新或删除数据行的场景。
- 没有主键时，持久化数据按 `access_time` 排序。

列语义和表选项的语法参见[建表](/user-guide/deployments-administration/manage-data/basic-table-operations.md#创建表)和 [CREATE TABLE 参考](/reference/sql/create.md)。

### Traces

GreptimeDB 通过 OTLP/HTTP 接收 OpenTelemetry traces，并将 spans 映射到包含时间索引、trace 标识、span 标识、属性和耗时字段的表中。详见 [OTLP Trace 数据模型](/user-guide/ingest-data/for-observability/opentelemetry.md#数据模型-2)。

Trace 写入、存储和 SQL 查询都是一等能力。GreptimeDB 还提供 Jaeger 兼容查询接口。

## 设计考虑

采用表模型有几个直接收益：

- schema 向存储和查询引擎提供类型与列语义；
- SQL 可以跨表过滤、聚合和关联数据；
- 一行可以包含多个 Field，避免单值模型把同一采样拆成多行；
- 每张表可以独立选择主键、merge mode、append-only 模式、索引、TTL 和存储后端；
- 支持的写入协议可以通过自动建表创建表和列；
- metrics、logs、traces 和宽事件采用共同的 Tag、Timestamp、Field 概念，但不要求写入同一张表。

GreptimeDB 使用 SQL 管理表 schema，详见[表管理](/user-guide/deployments-administration/manage-data/basic-table-operations.md)和[自动生成表结构](/user-guide/ingest-data/overview.md#自动生成表结构)。

表还可以携带可选的[表语义层](./semantic-layer.md)，供 agent 和其他工具识别信号类型和写入元数据。[Observability 2.0 与宽事件](./observability-2.md)介绍了在这套模型中保留更多上下文的一种可选做法。
