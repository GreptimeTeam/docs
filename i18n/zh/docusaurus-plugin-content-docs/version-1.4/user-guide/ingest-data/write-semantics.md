---
keywords: [写入语义, 重试, 幂等写入, 去重, append-only, 部分失败, 持久性, WAL]
description: 介绍 GreptimeDB 写入成功的含义、哪些请求可以安全重发、各协议如何返回部分失败，以及 WAL 模式对持久性的影响。
---

# 写入语义

GreptimeDB 确认写入时，数据已经写入 WAL（Write-Ahead Log）和内存，随后发起的查询即可读到。
默认情况下，主键和时间索引都相同的数据在表中只保留一行，因此客户端可以在超时后重发请求，不会产生重复数据。为日志和链路追踪创建的表是 append-only 表，会保留收到的每一行。

## 能否安全重试

超时或连接中断后，用相同的时间戳重发同一个请求。结果取决于目标表的类型：

| 写入方式 | 首次写入时自动创建的表 | 重发同一请求的结果 |
| --- | --- | --- |
| Prometheus Remote Write | 去重表 | 不产生重复数据 |
| OTLP 指标 | 去重表 | 不产生重复数据 |
| InfluxDB 行协议 | 去重表（`merge_mode = 'last_non_null'`） | 每行都带时间戳时，不产生重复数据 |
| OpenTSDB | 去重表 | 不产生重复数据 |
| gRPC Unary 和 Stream | 去重表 | 不产生重复数据 |
| gRPC Bulk | 需要先建表 | 取决于表的类型 |
| SQL `INSERT` | 需要先建表 | 取决于表的类型 |
| OTLP 链路追踪 | Append-only 表 | 数据会再存一份 |
| OTLP 日志 | Append-only 表 | 数据会再存一份 |
| Loki push、Elasticsearch `_bulk`、Splunk HEC、使用 Pipeline 的 `/v1/ingest` | Append-only 表 | 数据会再存一份 |

用 `SHOW CREATE TABLE` 查看已有的表，如果输出中包含 `append_mode = 'true'`，则为 append-only 表。

### 去重表

重发的行与已存储的行主键和时间索引相同，查询时只返回一行。
字段值如何合并由[合并模式](/user-guide/deployments-administration/performance-tuning/design-table.md#数据更新和合并)决定。

时间戳要由客户端设置。如果语句或数据行中没有时间戳，GreptimeDB 会填入数据到达的时间，重发后就会多出一行。

### Append-only 表

Append-only 表不做去重，扫描时没有合并开销，时间戳相同的两个事件也都会保留。
如果重发后不能留下多余的行，选择以下一种做法：

- **查询时去重。** `trace_id` 和 `span_id` 可以唯一确定一个 span：

  ```sql
  SELECT DISTINCT ON (trace_id, span_id) *
  FROM opentelemetry_traces
  WHERE trace_id = '<trace_id>';
  ```

- **由表去重。** 如果每条记录都有唯一 ID，在首次写入前建表，不设置 `append_mode`，并把 ID 加入主键。通过 Pipeline 写入的数据遵循已有表的设置，带 `pipeline_name` 的 Elasticsearch `_bulk` 请求也是如此。Pipeline 需要保留 ID 字段，并将它设为 Tag。使用 `_bulk` 时，ID 必须写在文档正文中，因为操作元数据中的 `_id` 不会保存，参见[按 ID 更新文档](/user-guide/migrate-to-greptimedb/migrate-from-elasticsearch.md#按-id-更新文档)：

  ```sql only=http,mysql
  CREATE TABLE audit_events (
    ts TIMESTAMP(9) TIME INDEX,
    event_id STRING,
    `message` STRING,
    PRIMARY KEY (event_id)
  );
  ```

- **分批导入。** 回填历史数据时，先把每个时间范围导入空的暂存表，核对行数后用 `INSERT INTO <table> (<columns>) SELECT <columns> FROM <staging_table>` 复制到目标表。请写出列名：`SELECT *` 按位置对应各列，而自动增加列的两张表，列顺序可能不同。如果写入暂存表失败，对它执行 `TRUNCATE TABLE`，再重新导入这个范围。如果最后的复制失败或结果未知，保留暂存表，确认原来的 `INSERT` 已经结束，再复制缺少的行，写法见[从 Loki 迁移](/user-guide/migrate-to-greptimedb/migrate-from-loki.md#迁移历史日志)。

### 自动重试

有些组件会自动重试，不需要应用处理：

- Prometheus 等 Remote Write 发送端会重试返回 `5xx` 的请求。Remote Write 请求超时后，GreptimeDB 返回 `504`，发送端重发样本，表中只保留一份。
- [Go SDK](/user-guide/ingest-data/for-iot/grpc-sdks/go.md) 的 Unary 写入默认最多尝试三次，可以用 `WithRetry` 配置。Stream 和 Bulk 写入不会自动重试。
- 在集群中，Frontend 会重试写入 Datanode 失败的请求，可以用 [`write_retry`](/user-guide/deployments-administration/configuration.md#仅限于-frontend-的配置) 配置。

## 写入成功的含义

GreptimeDB 将数据追加到 WAL 并写入内存后返回响应。GreptimeDB 没有刷新间隔（refresh interval），收到响应后发起的查询就能读到这些行。

| 写入方式 | 成功响应 | 覆盖范围 |
| --- | --- | --- |
| 通过 HTTP、MySQL 或 PostgreSQL 执行 SQL | HTTP `200` 或影响行数 | 语句中的所有行 |
| gRPC Unary | 影响行数 | 请求中的所有表 |
| gRPC Stream | 关闭流时返回的响应 | 流中发送的所有消息。关闭流后才能收到确认。 |
| gRPC Bulk | 该批次的影响行数 | 批次中的所有行 |
| Prometheus Remote Write | HTTP `204` | 所有样本。Remote Write 2.0 还会在 `X-Prometheus-Remote-Write-*-Written` 响应头中返回写入数量。 |
| OTLP 指标和链路追踪 | HTTP `200`，且没有 `partial_success` | 所有数据点或 span |
| OTLP 日志 | HTTP `200` | 所有日志记录 |
| InfluxDB 行协议 | HTTP `204` | 所有数据行 |
| Loki push 和 `/v1/ingest` | HTTP `200` | `affectedrows` 中返回的行数 |
| Elasticsearch `_bulk` | HTTP `200`，且 `"errors": false` | 请求已解析并处理。请核对入库行数与发送的文档数。 |

[服务端攒批](/user-guide/deployments-administration/performance-tuning/write-batching.md)同样遵循这一保证：GreptimeDB 在整批数据写入后才返回响应。`PENDING_ROWS_BATCH_SYNC` 保持默认值即可；设为 `false` 时，GreptimeDB 在批次写入前返回响应，客户端收不到之后发生的存储错误。

## 部分失败

返回错误不一定表示没有写入任何数据。写入开始前发现的无效数据会被拒绝，但请求也可能在部分表或批次写入之后失败：

| 写入方式 | 部分数据无效时，哪些数据会存储 | 处理方法 |
| --- | --- | --- |
| SQL `INSERT ... VALUES` | 包含无效行的语句不写入任何数据。同一请求中，在它之前的语句已经生效。 | 修正数据，从失败的语句开始重发。 |
| SQL `INSERT ... SELECT` | 数据分批写入，出错之前的批次已经写入。 | 写入 append-only 表时，先确认已有哪些行，只写入缺少的行。写入去重表时，修正查询后重新执行。 |
| gRPC Unary | 包含无效数据的表不写入，请求中的其他表可能已经写入。 | 写入 append-only 表时，每个请求只包含一张表。写入去重表时，修正数据后重发请求。 |
| gRPC Stream | 失败消息之前的消息已经写入，其后的消息不写入。如果失败的消息包含多张表，其中一部分表可能已经写入。 | 写入 append-only 表时，每条消息只包含一张表，并从失败的消息开始重发。 |
| gRPC Bulk | 包含类型错误的值时，整个批次不写入。 | 修正数据后重发该批次。 |
| Prometheus Remote Write | 如果有序列缺少指标名，整个请求不写入。如果某个指标的表结构不兼容，GreptimeDB 返回 `400`，其他指标的样本可能已经写入。 | 修正表结构。Prometheus 不会重发返回 `400` 的请求。 |
| OTLP 指标 | 有效的数据点会写入，返回 `200` 和 `partial_success.rejected_data_points`；如果所有数据点都被拒绝，返回 `400`。 | 在 Collector 或 SDK 中对被拒绝的数据点设置告警。 |
| OTLP 链路追踪 | 有效的 span 会写入，返回 `200` 和 `partial_success.rejected_spans`；如果所有 span 都被拒绝，返回 `400`。 | 在 Collector 或 SDK 中对被拒绝的 span 设置告警。 |
| InfluxDB 行协议 | 如果有数据行缺少字段，整个请求不写入。如果字段类型与已有的表冲突，这张表不写入，请求中的其他表可能已经写入。 | 修正数据行后重发请求。写入 append-only 表时，只重发没有写入的表。 |
| Loki push | 有效的日志会写入，时间戳无效的日志会跳过。 | 比较 `affectedrows` 与发送的日志条数。 |
| 使用 Pipeline 的 `/v1/ingest` | 如果有记录在 Pipeline 中处理失败，整个请求不写入。设置 `skip_error=true` 时，有效记录会写入，失败的记录会跳过。 | 修正记录后重发请求。设置 `skip_error=true` 时，比较 `affectedrows` 与发送的记录数。 |
| Elasticsearch `_bulk` | 如果请求包含无效的 JSON，或者包含 `create` 和 `index` 以外的操作，整个请求不写入。字段类型与表冲突的文档会跳过。 | 使用 [Pipeline](/user-guide/logs/use-custom-pipelines.md) 把每个字段转换成固定类型。这样，无法转换的值会使请求返回错误。写入后核对入库行数与发送的文档数。 |

在[分区表](/user-guide/deployments-administration/manage-data/table-sharding.md)中，各个 Region 独立提交数据。如果某个 Region 写入失败，重发整个请求即可；其他 Region 已经写入的行，在去重表中只保留一份。

写入 append-only 表出错后，重发之前先确认每张表已有哪些行。写入去重表时，用相同的主键和时间戳重发即可。

## 超时

客户端停止等待后，GreptimeDB 仍可能完成写入。收到 `408`、`504` 或 gRPC 超时错误后，按照[能否安全重试](#能否安全重试)处理。

默认情况下，服务端不限制 HTTP 请求的执行时间（`http.timeout = "0s"`）。要为单个请求设置超时，使用 [`X-Greptime-Timeout`](/user-guide/protocols/http.md#请求超时设置) 请求头。

## 确认写入时的持久性

客户端收到成功响应时，数据保存在哪里取决于 WAL 模式：

| WAL 模式 | 确认时的状态 | 进程崩溃后 | 节点突然故障后 |
| --- | --- | --- | --- |
| [本地 WAL](/user-guide/deployments-administration/wal/local-wal.md)（默认） | 已写入 WAL 文件，每隔 `sync_period`（`5s`）执行一次 fsync | 保留 | 保留到最近一次 fsync |
| 本地 WAL，`sync_write = true` | 已 fsync 到 WAL 文件 | 保留 | 保留在存储卷上 |
| [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md)（Kafka） | 已由 Kafka topic 的所有同步副本确认 | 保留 | 保留在 Kafka 中 |
| [对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md)，`ack_mode = "durable"`（默认） | 已写入对象存储 | 保留 | 保留 |
| 对象存储 WAL，`ack_mode = "enqueued"` | 已进入上传队列 | 保留到最近一次上传 | 保留到最近一次上传 |
| [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md)，或用 `skip_wal` 禁用 WAL | 在内存中 | 保留到最近一次 flush | 保留到最近一次 flush |

已经 flush 到 SST 文件的数据，在任何模式下都会保留。

根据已确认的写入需要承受哪种故障来选择：

- **进程崩溃和重启**：使用默认的本地 WAL。
- **节点突然故障**：在持久卷上使用本地 WAL，并设置 `sync_write = true`；或者使用 Remote WAL。使用 Remote WAL 时，在 Metasrv 上将 `replication_factor` 设为 `3`，在 Kafka topic 上将 `min.insync.replicas` 设为 `2`，每次确认的写入至少保存在两个 broker 上。
- **可以从数据源重新写入的数据**：为[表](/reference/sql/create.md#创建禁用-wal-的表)或[单个请求](/user-guide/protocols/http.md#为单个写入请求禁用-wal)禁用 WAL，省去 WAL 的开销。
