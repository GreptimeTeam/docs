---
keywords: [从 ClickHouse 迁移, ClickHouse, GreptimeDB, 写入数据, 导出数据, 导入数据, 数据迁移]
description: 分步指南，指导如何从 ClickHouse 迁移到 GreptimeDB，包括数据模型调整、表结构重建、数据导出与导入等操作。
---

# 从 ClickHouse 迁移

本指南详细介绍如何将业务平滑迁移自 ClickHouse 到 GreptimeDB，涵盖迁移前的准备、数据模型调整、表结构重构、双写保障以及数据导出与导入的具体方法，帮助实现系统的无缝切换。

## 迁移前须知

- **兼容性**
  虽然 GreptimeDB 支持 SQL 协议，但与 ClickHouse 在数据建模、索引设计和压缩机制等方面存在根本差异。请查阅 [SQL 兼容性](/reference/sql/compatibility.md) 文档以及官方[建模建议](/user-guide/deployments-administration/performance-tuning/design-table.md)，在迁移过程中重构表结构与数据流。

- **数据模型差异**
  ClickHouse 属于通用大数据分析引擎，GreptimeDB 则重点优化时序、指标及日志可观测场景。两者在数据模型、索引体系与压缩算法等方面均有差别，模型设计时需充分考虑业务场景及兼容性。

---

## 重新设计数据模型与表结构

### 时间索引
- ClickHouse 的表未必有 time index 字段，迁移时需明确选择业务主要的时间字段作为时间索引，并在 GreptimeDB 建表时指定，如日志记录时间/链路追踪时间等。
- 时间精度（秒、毫秒、微秒等）应按实际需求选定。建表后可以用 [`ALTER TABLE ... MODIFY COLUMN`](/reference/sql/alter.md#修改列类型) 改为更细的精度，不能改为更粗的精度。

### 主键与宽表建议
- 主键：类似 ClickHouse 的 `order by`，去掉时间戳列；log_id、user_id、UUID 等标识建议存为 field 列并建立跳数索引，过滤开销比放进主键更低。
- 宽表 vs 多表：同一个观测点采集多种指标时建议采用宽表，有助于提升批量写入效率和压缩比。

### 去重
MergeTree 会保留写入的每一行，包括 `ORDER BY` 列取值相同的行。GreptimeDB 默认对主键和时间索引都相同的数据只保留一行，后写入的覆盖先写入的。按表的用途选择：

- **指标**：使用默认行为，并把标识一条时间序列的列都放进主键。重复写入同一采样点不会增加行数。
- **日志、链路追踪和事件**：设置 `'append_mode' = 'true'`，创建 append-only 表。多行数据可能具有相同的主键和时间戳，append-only 表会全部保留。append-only 表不支持 `DELETE`，过期数据用 TTL 清理。

详见[去重和 Append-Only 表](/user-guide/deployments-administration/performance-tuning/design-table.md#去重和-append-only)。

### 索引规划
- 倒排索引：为低基数列建立索引，提高筛选效率。
- 跳数索引：按需使用，适用于稀疏值或大表中偶尔查询的特定值。
- 全文索引：用于按关键词检索的文本，例如日志正文。按 ID 精确查找时使用跳数索引。
- 更多信息详见[数据索引](/user-guide/manage-data/data-index.md)。

### 表分区
ClickHouse 通过 `PARTITION BY` 语法支持分区，GreptimeDB 提供类似能力，语法不同，请参阅[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md)文档。

### TTL
GreptimeDB 支持通过表选项 `ttl` 设置生命周期，详见[使用 TTL 策略管理数据存储](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)。TTL 要覆盖需要导入的历史数据，过期的数据会被删除。

### 表结构举例

ClickHouse 表：
```sql no-run
CREATE TABLE example (
 timestamp DateTime,
 host String,
 app String,
 metric String,
 value Float64
) ENGINE = MergeTree()
ORDER BY (timestamp, host, app, metric);
````

GreptimeDB 推荐表结构：

```sql only=http,mysql
CREATE TABLE example (
 `timestamp` TIMESTAMP NOT NULL,
 host STRING,
 app STRING INVERTED INDEX,
 `metric` STRING INVERTED INDEX,
 `value` DOUBLE,
 PRIMARY KEY (host, app, `metric`),
 TIME INDEX (`timestamp`)
);
```

`timestamp`、`metric`、`value`，以及下文表中的 `service`、`status` 是 GreptimeDB 的保留关键字，建表时需要加引号。HTTP 和 MySQL 协议使用反引号；PostgreSQL 协议使用双引号，例如 `"timestamp"`。

> 主键及时间索引的选型应结合业务数据量及查询场景慎重设计。该表的主键需要保留 `host`，否则不同主机上其余主键列和时间戳都相同的数据会互相覆盖。

### 典型日志表迁移

> GreptimeDB 已内置 otel 日志建模方案，操作详见[官方文档](/user-guide/ingest-data/for-observability/opentelemetry.md#logs)。

ClickHouse 日志表结构：

```sql no-run
CREATE TABLE logs
 (
 timestamp      DateTime,
 host           String,
 service        String,
 log_level      String,
 log_message    String,
 trace_id       String,
 span_id        String,
 INDEX inv_idx(log_message)  TYPE ngrambf_v1(4, 1024, 1, 0) GRANULARITY 1
 ) ENGINE = MergeTree
 ORDER BY (timestamp, host, service);
```

推荐的 GreptimeDB 表结构：

-   时间索引：`timestamp`（根据日志频率选定精度）
-   主键：`host`, `service`（常用过滤/聚合字段）
-   字段列：`log_message`, `trace_id`, `span_id`（高基数、唯一标识或原始内容）

```sql only=http,mysql
CREATE TABLE logs (
 `timestamp` TIMESTAMP NOT NULL,
 host STRING,
 `service` STRING,
 log_level STRING,
 log_message STRING FULLTEXT INDEX WITH (
        backend = 'bloom',
        analyzer = 'English',
        case_sensitive = 'false'
    ),
 trace_id STRING SKIPPING INDEX,
 span_id STRING SKIPPING INDEX,
 PRIMARY KEY (host, `service`),
 TIME INDEX (`timestamp`)
) WITH ('append_mode' = 'true');
```

**说明：**

-   `host` 和 `service` 作为常用过滤项列入主键，如主机数量非常多，可移出主键，改为跳数索引。
-   `log_message` 作为原始文本内容建立全文索引。**若要全文索引生效，查询时 SQL 语法也需调整，详见[日志检索文档](/user-guide/logs/fulltext-search.md)**。
-   `trace_id` 和 `span_id` 通常为高基数字段，建议仅做跳数索引。


### 典型链路表迁移

> GreptimeDB 已内置 otel 链路建模方案，详见[官方文档](/user-guide/ingest-data/for-observability/opentelemetry.md#traces)。

ClickHouse 链路表结构设计：

```sql no-run
CREATE TABLE traces (
 timestamp DateTime,
 trace_id String,
 span_id String,
 parent_span_id String,
 service String,
 operation String,
 duration UInt64,
 status String,
 tags Map(String, String)
) ENGINE = MergeTree()
ORDER BY (timestamp, trace_id, span_id);
```

GreptimeDB 推荐表结构：

-   时间索引：`timestamp`（采集/起始时间）
-   主键：`service`, `operation`（常用过滤/聚合属性）
-   字段列：`trace_id`, `span_id`, `parent_span_id`, `duration`, `tags`（高基数或 Map 字段）

```sql only=http,mysql
CREATE TABLE traces (
 `timestamp` TIMESTAMP NOT NULL,
 `service` STRING,
 operation STRING,
 `status` STRING,
 trace_id STRING SKIPPING INDEX,
 span_id STRING SKIPPING INDEX,
 parent_span_id STRING SKIPPING INDEX,
 duration DOUBLE,
 tags STRING,    -- 如为结构化 JSON 可原样存储，必要时用 Pipeline 展开字段
 PRIMARY KEY (`service`, operation),
 TIME INDEX (`timestamp`)
) WITH ('append_mode' = 'true');
```

**说明：**

-   `service` 与 `operation` 作为主键，便于按服务或操作过滤和聚合。
-   `trace_id`、`span_id`、`parent_span_id` 用跳数索引，不作为主键。
-   高基数字段仅作普通字段，便于写入效率；`tags` 推荐用字符串或 json，复杂属性可结合 [ETL Pipeline](/user-guide/logs/use-custom-pipelines.md) 展开。
-   若业务量极大可考虑多表分区（如多服务场景区分）。


双写保障迁移策略
--------

迁移期间，让应用同时写入 ClickHouse 和 GreptimeDB，两套系统并行运行，便于在切流前做对比。

双写并不是跨两个数据库的事务：同一次写入完全可能一边成功、一边失败，结果是数据缺口或重复，而不是两份一致的副本。因此需要：

-   记录每一次失败的写入及其上下文，以便之后逐个目标重试。重试前先确认这条数据确实没有落库：[append-only 表](/user-guide/manage-data/overview.md#通过创建带有-append_mode-选项的表来避免更新数据)保留重复行，不按主键和时间索引合并，原本已经写成功的请求重试一次就会多出一条。
-   确定一个 cutoff（时间戳或数据源位点），划清历史导出与双写各自覆盖的范围，避免两者重叠或留下空隙。
-   切流前核对两边数据：按时间窗口比较行数与聚合值，不要默认两边一致。

历史数据导出与导入
---------

1.  **先开启双写，再确定 cutoff** 让应用同时写入 ClickHouse 和 GreptimeDB，并记下双写生效的那一刻，**就以这一刻**作为 cutoff `C`。下面所有导出都以它为界：`timestamp < C` 由历史导出覆盖，`C` 及之后由双写覆盖。

    不要选晚于双写起点的 cutoff：这段时间写入的行既会被双写送达，也会被导出命中，除非目标表能按主键和时间索引去重，否则会写入两次。这种切分还有一个前提，即每行的时间戳不早于它被写入的时刻；迟到或回填的数据若带着更早的时间戳，仍会在两边各落一份。
    
2.  **从 ClickHouse 导出数据** 利用 ClickHouse 命令将数据导出为 CSV、TSV、Parquet 等格式样例：
    

```sh
clickhouse client --date_time_output_format=iso --query="SELECT * FROM example WHERE timestamp < toDateTime('2024-04-26 00:00:00', 'UTC') INTO OUTFILE 'example.csv' FORMAT CSVWithNames"
```

ISO 格式按 UTC 输出时间，不受 ClickHouse 列或服务器时区的影响。导出的 CSV 内容类似：

```csv
"timestamp","host","app","metric","value"
"2024-04-25T10:00:00Z","host01","nginx","cpu_usage",12.7
"2024-04-25T10:00:00Z","host02","redis","cpu_usage",8.4
...
```

3.  **导入数据到 GreptimeDB**

> 需先在 GreptimeDB 创建好目标表。

支持 SQL 命令批量导入，或用 [REST API](/user-guide/protocols/http.md#post-sql-语句) 分批导入大数据量。 可用 [`COPY FROM` 命令](/reference/sql/copy.md#copy-from)。

单机部署时，将文件放到 GreptimeDB 数据目录下的 `copy` 目录（`<data_home>/copy`），用相对路径引用：

```sql no-run
COPY example FROM 'example.csv' WITH (FORMAT = 'CSV');
```

集群部署时，先将文件上传到对象存储，再从对象存储导入：

```sql no-run
COPY example FROM 's3://<bucket>/example.csv' WITH (FORMAT = 'CSV')
CONNECTION (REGION = '<region>', ACCESS_KEY_ID = '<access-key-id>', SECRET_ACCESS_KEY = '<secret-access-key>');
```

append-only 表先导入中转表，导入失败时可以重来：

```sql no-run
CREATE TABLE logs_import LIKE logs;
COPY logs_import FROM 'logs.csv' WITH (FORMAT = 'CSV');
SELECT count(*) FROM logs_import;
```

与 ClickHouse 的行数核对。如果不一致，执行 `TRUNCATE TABLE logs_import` 后重新导入中转表。行数一致后，将数据复制到目标表：

```sql no-run
INSERT INTO logs SELECT * FROM logs_import;
```

`INSERT` 只执行一次，重复执行会再次写入所有行。如果执行失败或连接中断，保留中转表，确认该语句已不再运行，并检查 `logs` 中已有哪些行，只复制缺少的行。

如需读取其他本地目录中的文件，参阅[迁移本地 SQL 文件访问](/user-guide/deployments-administration/migrate-local-sql-file-access.md)。

或转换为标准 INSERT 语句分批导入。


验证与流量切换
-------

按小时对比两边的行数。在 ClickHouse 中执行：

```sql no-run
SELECT toStartOfHour(timestamp, 'UTC') AS h, count(), uniqExact((timestamp, host, app, metric))
FROM example
GROUP BY h
ORDER BY h;
```

在 GreptimeDB 中执行：

```sql no-run
SELECT date_trunc('hour', `timestamp`) AS h, count(*)
FROM example
GROUP BY h
ORDER BY h;
```

对于 append-only 表，将 `count(*)` 与 `count()` 对比；对于去重表，将 `count(*)` 与主键加时间索引列的 `uniqExact` 结果对比。

切换读流量期间保持双写。读流量全部切换到 GreptimeDB 后，再停止写入 ClickHouse。


常见问题与优化建议
---------

### SQL/类型不兼容怎么办？

迁移前需梳理所有查询 SQL 并按官方文档 ([SQL 查询](/user-guide/query-data/sql.md)、[日志检索](/user-guide/logs/fulltext-search.md)) 重写或翻译不兼容语法和类型。

### 如何高效批量导入大规模数据？

大表或历史全量数据建议分分区/分片导出导入，并密切监控速度和进度。

### 高基数字段如何处理？

存为 field 列，并建立[跳数索引](/user-guide/manage-data/data-index.md#跳数索引)用于点查。需要按该字段排序或去重时，再将其加入主键。

### 宽表如何规划？

每个监控对象（采集端）建议聚合到单表，如 `host_metrics` 专表存储服务器所有指标。


如需更详细的迁移方案或示例脚本，请在 [GreptimeDB 官方社区](https://github.com/orgs/GreptimeTeam/discussions)提供表结构和数据量信息，也可以在 [Greptime Slack](https://greptime.cn/slack) 中交流。
