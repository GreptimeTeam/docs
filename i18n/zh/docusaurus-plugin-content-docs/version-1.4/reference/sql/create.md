---
keywords: [创建数据库, 创建表, CREATE 语句, SQL 创建, 数据库选项, 表选项]
description: CREATE 用于创建新的数据库或表，支持指定列、主键、时间索引、存储引擎和其他选项。
---

# CREATE

`CREATE` 用于创建新的数据库或者表。

## CREATE DATABASE

### Syntax

创建新数据库：

```sql no-run
CREATE DATABASE [IF NOT EXISTS] db_name [WITH <options>]
```

如果 `db_name` 数据库已经存在，`CREATE` 语句的行为如下：

- 不会创建新的数据库。
- 当 `IF NOT EXISTS` 子句被指定时，不会返回错误。
- 否则，返回错误。

数据库也可以通过使用 `WITH` 关键字配置与 `CREATE TABLE` 语句类似的选项。数据库支持以下选项：

- `ttl` - 数据库中所有表的数据存活时间（不能设置为 `instant`）
- `memtable.type` - memtable 类型（`bulk`、`time_series`）
- `append_mode` - 数据库中的表是否为仅追加模式（`true`/`false`）
- `merge_mode` - 合并重复行的策略（`last_row`、`last_non_null`）
- `skip_wal` - 是否为数据库中的表禁用预写日志（`'true'`/`'false'`）
- `sst_format` - 数据库中表的 SST（Sorted String Table）文件格式（`flat`、`primary_key`）
- `storage` - 数据库中表使用的存储引擎提供商名称，参见[存储引擎提供商](/user-guide/deployments-administration/configuration/storage.md#存储引擎提供商)
- `compaction.*` - compaction 相关设置（如 `compaction.type`、`compaction.twcs.time_window`）

阅读更多关于[表选项](#表选项)的信息。

:::note 重要的行为差异
数据库选项的行为有所不同：

- **TTL 和 Compaction 选项**（`ttl`、`compaction.*`）：这些选项具有**持续影响**。没有指定这些值的表会持续继承数据库级别的值。更改数据库 TTL 或 compaction 选项会立即影响所有没有明确自行设置这些选项的表。

- **其他选项**（`memtable.type`、`append_mode`、`merge_mode`、`skip_wal`、`sst_format`、`storage`）：这些选项是新建表的默认值，修改后不影响已有的表。
:::

创建表时，如果未指定对应的表选项，则会继承数据库中支持表级配置的选项。

### 示例

创建名为 `test` 的数据库：

```sql
CREATE DATABASE test;
```

```text
Query OK, 1 row affected (0.05 sec)
```

使用 `IF NOT EXISTS` 再次创建：

```sql
CREATE DATABASE IF NOT EXISTS test;
```

创建一个具有 7 天 `TTL`（数据存活时间）的数据库，也就是该数据库中的所有表如果没有单独设置 TTL 选项，都将继承此选项值。

```sql
CREATE DATABASE test WITH (ttl='7d');
```

创建一个带有多个选项的数据库，包括仅追加模式和自定义内存表类型：

```sql
CREATE DATABASE test WITH (
  ttl='30d',
  'memtable.type'='bulk',
  'append_mode'='true'
);
```

创建一个禁用预写日志并设置自定义合并模式的数据库：

```sql
CREATE DATABASE test WITH (
  'skip_wal'='true',
  'merge_mode'='last_non_null'
);
```

创建一个指定 SST 文件格式的数据库：

```sql
CREATE DATABASE test WITH ('sst_format'='flat');
```

### 设置写入限流

:::info 企业版功能
该选项仅在 GreptimeDB Enterprise 中可用。详细说明请参考[写入限流](/enterprise/ingestion-rate-limit.md)。
:::

通过 `ingest_rows_rate_limit` 设置数据库的目标写入速率，单位为行/秒。
同一数据库中的所有表共享限流额度，该选项不会作为表选项被继承。
未设置或设置为 `0` 时，写入速率不受限制。

```sql
CREATE DATABASE logs WITH ('ingest_rows_rate_limit' = '10000');
```

后续可以通过 [`ALTER DATABASE`](/reference/sql/alter.md#设置写入限流)
修改或移除限流配置。

## CREATE TABLE

### Syntax

在 `db` 或当前数据库中创建新表：

```sql no-run
CREATE TABLE [IF NOT EXISTS] [db.]table_name
(
    column1 type1 [NULL | NOT NULL] [DEFAULT expr1] [TIME INDEX] [PRIMARY KEY] [indexes] [COMPRESSION WITH (options)] [COMMENT comment1],
    column2 type2 [NULL | NOT NULL] [DEFAULT expr2] [TIME INDEX] [PRIMARY KEY] [indexes] [COMPRESSION WITH (options)] [COMMENT comment2],
    ...
    [TIME INDEX (column)],
    [PRIMARY KEY(column1, column2, ...)],
)
[
  PARTITION ON COLUMNS(column1, column2, ...) (
    <PARTITION EXPR>,
    ...
  )
]
ENGINE = engine WITH([TTL | storage | ...] = expr, ...)
```

表 schema 由 `ENGINE` 之前的括号指定，表 schema 是列的定义和表的约束。
列定义包括列名称和数据类型，以及可选的 `NULL`、`NOT NULL`、`DEFAULT` 等。

关于 `engine` 选项和表引擎的选择，请阅读[表引擎](/reference/about-greptimedb-engines.md)介绍。

### 表约束

表约束包括以下内容：

- `TIME INDEX` 指定时间索引列，每个表只能有一个时间索引列。它表示 GreptimeDB 的 [数据模型](/user-guide/concepts/data-model.md) 中的 `Timestamp` 类型。
- `PRIMARY KEY` 指定表的主键列，它表示 GreptimeDB 的 [数据模型](/user-guide/concepts/data-model.md) 中的 `Tag` 类型。它不能包含时间索引列，但是它总是隐式地将时间索引列添加到键的末尾。
- 其他列是 GreptimeDB 的 [数据模型](/user-guide/concepts/data-model.md) 中的 `Field` 类型。

:::tip 注意
`PRIMARY KEY` 列和 `TIME INDEX` 共同组成用于排序与合并数据行的存储键。与关系数据库的主键不同，该存储键不强制唯一性。[`merge_mode`](#创建带有-merge-模式的表)和 [`append_mode`](#创建-append-only-表)决定 GreptimeDB 如何处理存储键相同的数据行。
:::

对于去重表（包括默认配置的 Mito 表和 Metric Engine 表），`PARTITION ON COLUMNS` 中的每一列都必须是 `PRIMARY KEY` 列或 `TIME INDEX` 列。未显式指定主键时，只有时间索引列符合要求。追加写入表（`append_mode = 'true'`）和 File Engine 表不受此限制。

如果表已经存在且创建表时指定了 `IF NOT EXISTS`，`CREATE` 语句不会返回错误；否则返回错误。

使用 SQL 关键字作为列名时，需要加双引号，例如 `"id"`、`"name"` 或 `"region"`。使用 MySQL 协议时加反引号。

#### 索引


GreptimeDB 提供了丰富的索引实现来加速查询，请在[索引](/user-guide/manage-data/data-index.md)章节查看更多信息。

<AnchorAlias id="table-options" />

### 表选项

用户可以使用 `WITH` 添加表选项。有效的选项包括以下内容：

| 选项                                        | 描述                                     | 值                                                                                                                                                                       |
| ------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ttl`                                       | 表数据的存储时间                         | 一个时间范围字符串，例如 `'60m'`, `'1h'` 代表 1 小时， `'14d'` 代表 14 天等。支持的时间单位有：`s` / `m` / `h` / `d`                                                     |
| `storage`                                   | 自定义表的存储引擎，存储引擎提供商的名字 | 字符串，类似 `S3`、`Gcs` 等。必须在 `[[storage.providers]]` 列表里配置，参考 [configuration](/user-guide/deployments-administration/configuration/storage.md#存储引擎提供商)。                 |
| `compaction.type`                           | Compaction 策略                          | 字符串值。只支持 `twcs`。你可以阅读这篇[文章](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/twcs.html)来了解 `twcs` compaction 策略    |
| `compaction.experimental_output_parallelism` | Compaction 生成每个输出文件时，输入解码和 SST 列编码的并行度。两个阶段分别受此并行度限制。 | 正整数，例如 `'4'`。覆盖 `region_engine.mito.experimental_compaction_output_parallelism`（默认 `1`）。 |
| `compaction.twcs.active_window.trigger_file_num` | 活跃时间窗口内触发 compaction 的最小 L0 文件数量 | 字符串值，如 '8'，默认为 '4'。只在 `compaction.type` 为 `twcs` 时可用。活跃窗口和非活跃窗口的说明见 [Compaction](/user-guide/deployments-administration/manage-data/compaction.md#时间窗口-compaction-策略twcs)。 |
| `compaction.twcs.trigger_file_num`   | `compaction.twcs.active_window.trigger_file_num` 的别名 | 字符串值，如 '8'。同时指定这两个选项且取值不同时会报错。`SHOW CREATE TABLE` 使用该键显示活跃窗口的触发文件数。 |
| `compaction.twcs.active_window.l1_merge_trigger` | 活跃时间窗口内触发 L1 文件合并的最小 L1 文件数量 | 字符串值，如 '16'，默认为 '16'，取值不能小于 2。只在 `compaction.type` 为 `twcs` 时可用 |
| `compaction.twcs.inactive_window.trigger_file_num` | 非活跃时间窗口内触发 compaction 的最小文件数量 | 字符串值，如 '2'，默认为 '2'。只在 `compaction.type` 为 `twcs` 时可用 |
| `compaction.twcs.inactive_window.l1_merge_trigger` | 非活跃时间窗口内触发 compaction 的最小 L1 文件数量 | 字符串值，如 '8'，默认为 '8'，取值不能小于 2。只在 `compaction.type` 为 `twcs` 时可用 |
| `compaction.twcs.time_window`               | Compaction 时间窗口                      | 字符串值，如 '1d' 表示 1 天。该表会根据时间戳将数据分区到不同的时间窗口中。只在 `compaction.type` 为 `twcs` 时可用                                                       |
| `compaction.twcs.max_output_file_size`      | TWCS compaction 的最大输出文件大小          | 字符串值，如 '1GB'、'512MB'。设置 TWCS compaction 产生的文件的最大大小。只在 `compaction.type` 为 `twcs` 时可用                                                        |
| `compaction.twcs.experimental_max_groups_per_window` | 实验性选项。一轮 compaction 中，单个时间窗口最多合并的独立文件组数 | 正整数，如 '2'。默认为 '1'。调大后，符合条件的时间窗口可以利用空闲的 compaction 容量合并更多文件组，每轮 compaction 的总预算不变。启用远程 compaction 时，每个文件组作为独立任务执行。对 `merge_mode` 为 `last_non_null` 的表和严格窗口 compaction（SWCS）不生效。只在 `compaction.type` 为 `twcs` 时可用。 |
| `memtable.type`                             | memtable 类型                            | 字符串值：`bulk` 或 `time_series`。未设置时，Mito 根据 SST format 选择实现；默认的 flat format 使用 `bulk`。设置 `bulk` 会强制使用 `sst_format=flat`；使用 flat SST 时，即使设置了 `time_series`，Mito 也会选择 bulk 实现。旧值 `partition_tree` 仅为兼容保留，并映射到 bulk 和 flat 路径。 |
| `append_mode`                               | 该表是否时 append-only 的                | 字符串值。默认值为 'false'，根据 'merge_mode' 按主键和时间戳删除重复行。设置为 'true' 可以开启 append 模式和创建 append-only 表，保留所有重复的行                        |
| `merge_mode`                                | 合并重复行的策略                         | 字符串值。只有当 `append_mode` 为 'false' 时可用。默认值为 `last_row`，保留相同主键和时间戳的最后一行。设置为 `last_non_null` 则保留相同主键和时间戳的每个 Field 列的最后一个非空值。 |
| `sst_format`                                | SST 文件的格式                            | 字符串值，支持 `primary_key`，`flat`。默认为 `flat`。`flat` 格式建议用于具有高基数主键的表。   |
| `experimental_sst_float_field_encoding` | 实验性浮点字段 SST 编码 | 字符串值，支持 `default` 和 `byte_stream_split`，默认值为 `default`。`byte_stream_split` 对表中所有 `FLOAT` 和 `DOUBLE` 字段列应用 Parquet 的 byte-stream-split 编码，并关闭这些列的字典编码；标签列、时间索引列以及其他类型的列不受影响。 |
| `comment`                                   | 表级注释                                 | 字符串值。                                                                                                                                                               |
| `index.type`                                | Index 类型                               | **仅用于 metric engine**  字符串值，支持 `inverted`、`skipping`。未设置时不创建索引。                                                                                    |
| `index.granularity` | 跳数索引中每个索引块覆盖的行数 | **仅用于 metric engine** 字符串值，如 `'1024'`，默认为 `'102400'`。只在 `index.type` 为 `skipping` 时可用。 |
| `index.false_positive_rate` | 跳数索引的误判率 | **仅用于 metric engine** 字符串值，如 `'0.05'`，默认为 `'0.01'`。只在 `index.type` 为 `skipping` 时可用。 |
| `physical_metric_table` | 创建 Metric Engine 的物理表 | **仅用于 metric engine** 字符串值。设置该选项即表示创建物理表，值可以为空。参见[创建 metric engine 的物理表](#创建-metric-engine-的物理表)。 |
| `on_physical_table` | 创建 Metric Engine 的逻辑表 | **仅用于 metric engine** 存储数据的物理表名称。参见 [Metric Engine](/user-guide/deployments-administration/manage-data/metric-engine.md#使用-sql-创建和查询指标表)。 |
| `skip_wal`                                | 是否关闭表的预写日志                               | 字符串类型。当设置为 `'true'` 时表的写入数据将不会持久化到预写日志，可以避免存储磨损同时提升写入吞吐。但是当进程重启时，尚未 flush 的数据会丢失。请仅在数据源本身可以确保可靠性的情况下使用此功能。 |
| `write_buffer_size`                       | 该表的单 region 写缓冲区阻塞阈值                   | 字符串类型，例如 `'512MB'` 或 `'1GB'`。设置为正值后，mutable memtable 内存用量达到该值的一半时，GreptimeDB 会调度 flush；达到该值时会阻塞写入，达到该值的 2 倍时会拒绝写入。该表选项会覆盖 `region_engine.mito.default_region_write_buffer_size`。即使引擎默认值非零，显式设置为 `'0'` 也会禁用单 region 限制。取消设置会移除表级覆盖，并回退到引擎默认值。 |
| `auto_flush_interval`                     | 该表的 region 最长多久没有 flush 就触发一次 flush | 字符串类型，是一个时间范围字符串，例如 `'5m'` 或 `'1h'`，必须大于 0。该表选项会覆盖引擎级的 `region_engine.mito.auto_flush_interval`。用 `ALTER TABLE` 将其设为 `NULL` 可以移除表级覆盖、回退到引擎级配置。 |
| `max_row_group_row_count`                 | Parquet row group 的最大行数                       | 字符串类型，表示 `1` 到 `10485760`（`10 * 1024 * 1024`）之间的整数。未设置该选项时，默认值为 `102400`（`100 * 1024`）。 |

#### 创建使用 byte-stream-split 浮点编码的表

`byte_stream_split` 会在 Parquet 写入器压缩之前，按字节位置重新排列每个浮点值的字节，从而提升 `FLOAT` 和 `DOUBLE` 字段列的压缩率。当浮点字段在 SST 数据中占比较大时可以尝试启用，例如 metrics 和 telemetry 场景：更小的 SST 文件可以降低存储占用，读取这些列的查询也可能减少所需的 I/O。

该选项作用于表中的所有浮点字段列，而不只是某一个取值列。例如在 metric engine 的物理表中，它同时覆盖 `greptime_value` 以及其他所有 `FLOAT`/`DOUBLE` 字段列；标签列（`PRIMARY KEY`）、`TIME INDEX` 列以及其他类型的列保持原有编码。这是 Mito 的表选项，任何存储浮点字段的表都可以使用，并非 metric engine 专用。

```sql
CREATE TABLE float_metrics (
  ts TIMESTAMP TIME INDEX,
  host STRING PRIMARY KEY,
  val DOUBLE
) ENGINE=mito
WITH ('experimental_sst_float_field_encoding' = 'byte_stream_split');
```

该选项是实验性功能，用于设置 SST 文件中浮点值的编码方式。存储的值和查询结果不变，两种编码写出的 SST 文件都可以读取。默认值 `default` 使用标准的 Parquet 写入编码。设置为 `byte_stream_split` 时，对应的浮点字段列不使用字典编码。

byte-stream-split 适合取值分散的浮点列。重复值较多的列请保留 `default`，使用字典编码。metric engine 物理表的配置示例请参考 [Prometheus Remote Write 的 byte-stream-split 编码](/user-guide/ingest-data/for-observability/prometheus.md#byte-stream-split-encoding-for-float-fields)。该选项需要在建表时设置，`ALTER TABLE` 不支持修改。

#### 创建自定义 row group 大小的表

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10
) WITH ('max_row_group_row_count' = '1024');
```

建议大多数用户使用默认的 row group 大小。在高级使用场景中，可以针对具体工作负载对不同的值进行基准测试以提升性能；如果单个 row group 占用的内存过大，也可以调小该值。较小的 row group 可以降低内存用量并提供更细粒度的剪枝，但会产生更多 row group 并增加元数据开销。较大的 row group 则相反。

#### 创建指定 TTL 的表
例如，创建一个存储数据 TTL(Time-To-Live) 为七天的表：

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
) with(ttl='7d');
```
`ttl` 值是一个字符串，支持以下类型的值：

- [时间范围字符串](/reference/time-durations.md)，如 `1hour 12min 5s`。
- `forever`, `NULL`, `0s` （或任何长度为 0 的时间范围，如 `0d`）或空字符串 `''`，表示数据永远不会被删除。
- `instant` 表示数据在插入时立即删除。数据库级别的 TTL 不能设为 `instant`，设置了该值的表也不能作为 [Flow 源表](/user-guide/flow-computation/manage-flow.md#创建-source-表)。
- 未设置，可以使用 `ALTER TABLE <table-name> UNSET 'ttl'` 来取消表的 `ttl` 设置，这样表将继承数据库的 `ttl` 策略（如果有的话）。

如果一张表有自己的 TTL 策略，那么它将使用该 TTL 策略。否则，数据库的 TTL 策略将被应用到表上。

比如说，如果表的 TTL 设置为 `forever`，那么无论数据库的 TTL 是什么，数据都不会被删除。但是如果你取消表的 TTL 设置：
```sql no-run
ALTER TABLE <table-name> UNSET 'ttl';
```
那么数据库的 TTL 将会被应用到表上。

请注意表和数据库的默认 TTL 策略都是未设置，也就是没有设置 TTL，代表着数据永远不会删除。

#### 创建自定义存储的表
或者创建一个表单独将数据存储在 Google Cloud Storage 服务上：

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
) with(ttl='7d', storage='Gcs');
```

#### 创建自定义 compaction 参数的表
创建带自定义 twcs compaction 参数的表。这个表会尝试根据数据的时间戳将数据按 1 天的时间窗口分区，并会在最新时间窗口内的文件超过 8 个时合并该窗口的文件

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
)
with(
  'compaction.type'='twcs',
  'compaction.twcs.time_window'='1d',
  'compaction.twcs.trigger_file_num'='8',
  'compaction.twcs.max_output_file_size'='1GB'
);
```

<AnchorAlias id="create-an-append-only-table" />

#### 创建 Append-Only 表
创建一个 append-only 表来关闭去重
```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
) with('append_mode'='true');
```

<AnchorAlias id="create-a-table-with-merge-mode" />

#### 创建带有 merge 模式的表

创建一个带有 `last_row` merge 模式的表，这是默认的 merge 模式。

```sql
create table if not exists metrics(
  host string,
  ts timestamp,
  cpu double,
  memory double,
  TIME INDEX (ts),
  PRIMARY KEY(host)
)
with('merge_mode'='last_row');
```

在 `last_row` 模式下，表会通过保留最新的行来合并具有相同主键和时间戳的行。

```sql
INSERT INTO metrics VALUES ('host1', 0, 0, NULL), ('host2', 1, NULL, 1);
INSERT INTO metrics VALUES ('host1', 0, NULL, 10), ('host2', 1, 11, NULL);

SELECT * from metrics ORDER BY host, ts;
```

```text
+-------+-------------------------+------+--------+
| host  | ts                      | cpu  | memory |
+-------+-------------------------+------+--------+
| host1 | 1970-01-01T00:00:00     |      | 10.0   |
| host2 | 1970-01-01T00:00:00.001 | 11.0 |        |
+-------+-------------------------+------+--------+
```


创建带有 `last_non_null` merge 模式的表。

```sql
create table if not exists metrics(
  host string,
  ts timestamp,
  cpu double,
  memory double,
  TIME INDEX (ts),
  PRIMARY KEY(host)
)
with('merge_mode'='last_non_null');
```

在 `last_non_null` 模式下，表会通过保留每个 Field 列最新的非 NULL 值来合并具有相同主键和时间戳的行。

```sql
INSERT INTO metrics VALUES ('host1', 0, 0, NULL), ('host2', 1, NULL, 1);
INSERT INTO metrics VALUES ('host1', 0, NULL, 10), ('host2', 1, 11, NULL);

SELECT * from metrics ORDER BY host, ts;
```

```text
+-------+-------------------------+------+--------+
| host  | ts                      | cpu  | memory |
+-------+-------------------------+------+--------+
| host1 | 1970-01-01T00:00:00     | 0.0  | 10.0   |
| host2 | 1970-01-01T00:00:00.001 | 11.0 | 1.0    |
+-------+-------------------------+------+--------+
```

#### 创建禁用 WAL 的表

创建一个禁用 WAL 的表。请注意，当 WAL 被禁用时，进程重启后尚未 flush 的数据将会丢失。下面的示例在建表时设置 `skip_wal='true'`，因此使用 Noop WAL 提供者，后续不能启用 WAL。表级 `skip_wal` 的修改规则参见 [ALTER TABLE](/reference/sql/alter.md#修改表的参数)。

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10
) with('skip_wal'='true');
```

#### 创建 metric engine 的物理表

将表引擎设为 `ENGINE = metric`，并指定 `physical_metric_table` 选项来创建物理表。使用 `on_physical_table` 创建逻辑表的示例见 [Metric Engine](/user-guide/deployments-administration/manage-data/metric-engine.md#使用-sql-创建和查询指标表)。

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp),
) 
engine = metric
with (
    "physical_metric_table" = "",   
);
```

使用实验性的 Narthex 格式时，设置 `sst_format = 'narthex'`，建表时不要指定 `PARTITION ON COLUMNS` 或 `repartition.column.hint`。如需在建表后分区，请参考[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md#为-narthex-物理表分区)。

`metric_table_partitions` 选项指定物理表的哈希分区数，适用于 Narthex 和 Parquet 格式。GreptimeDB 根据逻辑表 ID（`__table_id`）为每张逻辑表分配分区，同一张逻辑表的所有时间序列都写入同一个分区。仅 GreptimeDB Enterprise 支持按时间序列 ID（`__tsid`）分区。

- 取值为 1 到 1024 之间的整数。设为 `1` 时创建未分区表。
- 默认值为 `16`，同样适用于 GreptimeDB 自动创建的物理表。如果建表语句包含 `PARTITION ON COLUMNS` 或 `repartition.column.hint`，默认值不生效。
- 该选项不能与 `PARTITION ON COLUMNS` 同时使用。

以下示例将分区数设为 32：

```sql
CREATE TABLE metrics_phy (
    ts TIMESTAMP TIME INDEX,
    val DOUBLE
) ENGINE = metric
WITH (
    physical_metric_table = 'true',
    sst_format = 'narthex',
    metric_table_partitions = '32'
);
```

只要分区规则仍与初始规则一致，`SHOW CREATE TABLE` 就会显示该选项。[Auto Repartition](/enterprise/autopilot/auto-repartition.md) 无法拆分哈希分区。如需使用该功能，请设置 `metric_table_partitions = '1'`。

#### 创建一个带有跳数索引的物理表

默认情况下，Metric Engine 不会为自动添加的标签列创建跳数索引。如需启用跳数索引，请将 `index.type` 设为 `skipping`。

创建一个带有跳数索引的物理表。所有自动添加的列都将应用跳数索引。

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp),
) 
engine = metric
with (
    'physical_metric_table' = '',
    'index.type' = 'skipping',
);
```

#### 创建指定 SST 格式的表

创建一个使用 `flat` SST 格式的表。

```sql
CREATE TABLE IF NOT EXISTS metrics(
    host string,
    ts timestamp,
    cpu double,
    memory double,
    TIME INDEX (ts),
    PRIMARY KEY(host)
)
with('sst_format'='flat');
```

`flat` 格式针对高基数主键进行了优化，是新建表的默认 SST 格式。


### 列选项

GreptimeDB 支持以下列选项：

| 选项              | 描述                                                     |
| ----------------- | -------------------------------------------------------- |
| NULL              | 列值可以为 `null`                                        |
| NOT NULL          | 列值不能为 `null`                                        |
| DEFAULT `expr`    | 该列的默认值是 `expr`，其类型必须是该列的类型            |
| COMMENT `comment` | 列注释，必须为字符串类型                                 |
| FULLTEXT INDEX    | 创建全文索引，可以加速全文搜索操作。仅适用于字符串类型列 |
| SKIPPING INDEX    | 创建跳数索引，可以加速查询稀疏数据。                     |
| INVERTED INDEX    | 创建倒排索引，可以加速查询稠密数据。                     |
| COMPRESSION WITH | 设置单列的 SST 压缩、数据页大小和编码，参见 [`COMPRESSION` 列选项](#compression-列选项)。 |

表约束 `TIME INDEX` 和 `PRIMARY KEY` 也可以通过列选项设置，但是它们只能在列定义中指定一次，在多个列选项中指定 `PRIMARY KEY` 会报错：

```sql expect-error
CREATE TABLE system_metrics (
    host STRING PRIMARY KEY,
    idc STRING PRIMARY KEY,
    cpu_util DOUBLE,
    memory_util DOUBLE,
    disk_util DOUBLE,
    ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
    TIME INDEX(ts)
);
```

会得到报错：

```text
 Illegal primary keys definition: not allowed to inline multiple primary keys in columns options
```

正确的做法是使用 `PRIMARY KEY()` 来指定多个列作为主键：

```sql
CREATE TABLE system_metrics (
    host STRING,
    idc STRING,
    cpu_util DOUBLE,
    memory_util DOUBLE,
    disk_util DOUBLE,
    ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP() TIME INDEX,
    PRIMARY KEY(host, idc),
);
```

```text
Query OK, 0 rows affected (0.01 sec)
```

<AnchorAlias id="index-column-option" />

#### `INDEX` 列选项

更多关于索引配置、性能对比和使用指南的信息，请参考[索引](/user-guide/manage-data/data-index.md)章节。

#### `COMPRESSION` 列选项

在 `CREATE TABLE` 中使用 `COMPRESSION WITH` 设置单列的 SST 压缩、数据页大小和编码：

```sql
CREATE TABLE spans (
    ts TIMESTAMP TIME INDEX,
    prompt STRING COMPRESSION WITH (type = 'zstd', level = 3, page_size = '8MiB'),
    span_id STRING COMPRESSION WITH (encoding = 'plain', page_size = '64KiB'),
    timestamp_end TIMESTAMP(9) COMPRESSION WITH (encoding = 'delta_binary_packed')
);

SHOW CREATE TABLE spans;
```

| 选项 | 说明 |
| --- | --- |
| `type` | 压缩算法，仅支持 `'zstd'`，默认值为 `'zstd'`。 |
| `level` | Zstd 压缩级别，整数 `1`–`22`。未指定时使用 SST 默认值 `1`。 |
| `page_size` | Parquet 数据页大小上限，必须大于 `0`，例如 `'64KiB'` 或 `'8MiB'`。默认值为 `1MiB`。 |
| `encoding` | `'plain'` 或 `'delta_binary_packed'`，两者均禁用该列的字典编码。`delta_binary_packed` 仅支持整数列和时间戳列。未指定时保留默认编码。 |

各选项可独立设置。`SHOW CREATE TABLE` 显示列的压缩配置。这些选项不改变列值或 SQL 数据类型。

限制：

- `JSON2` 列不支持 `COMPRESSION`。
- `JSON2` 列不能用作主键。
- Tag 列要求表使用 `sst_format='flat'` 和 `primary_key_encoding='dense'`。
- Metric Engine 的 `COMPRESSION` 选项必须在共享物理表上配置，不能在逻辑表上指定。物理表默认使用 sparse 主键编码，默认配置下不能为 Tag 列指定压缩选项；Field 列不受此限制。
- `ALTER TABLE` 不支持修改这些选项。已配置 `delta_binary_packed` 的列不能通过 `MODIFY COLUMN` 改为非整数、非时间戳类型。

### Region 分区规则

请参考 [分区](/user-guide/deployments-administration/manage-data/table-sharding.md#分区) 章节。

### CREATE TABLE LIKE

`CREATE TABLE ... LIKE` 创建一张空表，其列、主键、时间索引、分区规则和表选项都与已有的表相同：

```sql no-run
CREATE TABLE [IF NOT EXISTS] [db.]table_name LIKE [db.]source_table
```

例如：

```sql
CREATE TABLE temperatures_copy LIKE temperatures;
```

## CREATE EXTERNAL TABLE

查询本地或对象存储中的文件时，使用默认的文件引擎。查询 MySQL 表时，使用[关系型引擎](#mysql-外部表)。

创建或扫描远程文件外部表时会应用 [SQL 远程存储访问配置](/user-guide/deployments-administration/configuration.md#sql-访问远程存储)，凭据要求与 [COPY](/reference/sql/copy.md) 相同。如果已保存的凭据无效，请使用正确的连接选项重新创建外部表。文件引擎将这些选项保存在 Region manifest 中，不支持原地修改。如果是远程存储策略拒绝访问，请检查 Frontend 和 Datanode 上的主机和服务端凭据配置。单机部署时检查 Standalone 配置。

### Syntax

在 `db` 或当前数据库中创建新的文件外部表：

```sql no-run
CREATE EXTERNAL TABLE [IF NOT EXISTS] [db.]table_name
[
 (
    column1 type1 [NULL | NOT NULL] [DEFAULT expr1] [TIME INDEX] [PRIMARY KEY] [COMMENT comment1],
    column2 type2 [NULL | NOT NULL] [DEFAULT expr2] [TIME INDEX] [PRIMARY KEY] [COMMENT comment2],
    ...
    [TIME INDEX (column)],
    [PRIMARY KEY(column1, column2, ...)]
 )
] WITH (
  LOCATION = url,
  FORMAT =  { 'CSV' | 'JSON' | 'PARQUET' | 'ORC' }
  [,PATTERN = regex_pattern ]
  [,REGION = region ]
  [,ENDPOINT = uri ]
  [,ACCESS_KEY_ID = key_id ]
  [,SECRET_ACCESS_KEY = access_key ]
  [,ENABLE_VIRTUAL_HOST_STYLE = { TRUE | FALSE }]
  [,SESSION_TOKEN = token ]
  ...
)
```

### 表选项

| 选项       | 描述                                                               | 是否必需 |
| ---------- | ------------------------------------------------------------------ | -------- |
| `LOCATION` | 外部表的位置，例如 `s3://<bucket>[<path>]`、`[<path>/]<filename>`。单机部署可以使用本地文件，路径以 `storage.copy_root` 为基准，详情请参阅[迁移本地 SQL 文件访问](/user-guide/deployments-administration/migrate-local-sql-file-access.md)。 | **是**   |
| `FORMAT`   | 目标文件的格式，例如 JSON，CSV，Parquet, ORC                       | **是**   |
| `PATTERN`  | 按文件名筛选文件的正则表达式，例如 `.*_today\.parquet`                         | 可选     |

#### S3

| 选项                        | 描述                                                            | 是否必需 |
| --------------------------- | --------------------------------------------------------------- | -------- |
| `REGION`                    | AWS region 名称，例如 us-east-1                                 | **是**   |
| `ENDPOINT`                  | The bucket endpoint                                             | 可选     |
| `ACCESS_KEY_ID`             | 用于连接 AWS S3 兼容对象存储的访问密钥 ID                       | 可选     |
| `SECRET_ACCESS_KEY`         | 用于连接 AWS S3 兼容对象存储的秘密访问密钥                      | 可选     |
| `ENABLE_VIRTUAL_HOST_STYLE` | 如果使用 virtual hosting 访问 bucket，则设置为 `true`             | 可选     |
| `SESSION_TOKEN`             | 用于连接 AWS S3 服务的临时凭证                                  | 可选     |

### 时间索引列

显式声明文件外部表的列时，请指定 `TIME INDEX` 列。如果省略列定义，GreptimeDB 将按下文的规则推断时间索引。

### 示例

对于嵌套 JSON 对象，省略列定义可以将其推断为 `Struct` 列，并通过方括号访问内部字段。参见[查询嵌套 JSON 字段](/user-guide/query-data/query-external-data.md#查询嵌套-json-字段)。显式声明列时，文件中的额外字段不会自动添加到表定义中。

你可以在创建外部表时不带有列定义，列定义将会被自动推断：

```sql no-run
CREATE EXTERNAL TABLE IF NOT EXISTS city WITH (location='city.csv',format='csv');
```

在这个例子中，我们没有明确定义表的列，为满足外边表必须指定**时间索引列**的要求，`CREATE EXTERNAL TABLE` 语句会依据下述规则推断出时间索引列：

1. 如果可以从文件元数据中推断出时间索引列，那么就用该列作为时间索引列。
2. 如果存在名为 `greptime_timestamp` 的列（该列的类型必须为 `TIMESTAMP`，否则将抛出错误），那么就用该列作为时间索引列。
3. 否则，将自动创建名为 `greptime_timestamp` 的列作为时间索引列，并添加 `DEFAULT '1970-01-01 00:00:00+0000'` 约束。

或者带有列定义：

```sql no-run
CREATE EXTERNAL TABLE city (
            host string,
            ts timestamp,
            cpu float64 default 0,
            memory float64,
            TIME INDEX (ts),
            PRIMARY KEY(host)
) WITH (location='city.csv', format='csv');
```

在这个例子中，我们明确定义了 `ts` 列作为时间索引列。如果在文件中没有适合的时间索引列，你也可以创建一个占位符列，并添加 `DEFAULT expr` 约束。

### MySQL 外部表

使用 `ENGINE=relational` 可以创建映射到 MySQL 表的只读外部表。GreptimeDB 在建表时读取远端表结构，查询时从 MySQL 读取数据。

```sql no-run
CREATE EXTERNAL TABLE products_ext
ENGINE=relational
WITH (
  connection='mysql://<user>:<password>@<host>:3306/inventory',
  remote_table='products'
);
```

- `connection` 是 MySQL 连接 URL。建议使用对源表只有读取权限的专用账号。
- `remote_table` 可以填写 URL 中指定数据库下的表名，也可以使用 `数据库名.表名`。
- 省略列定义时，GreptimeDB 会推断所有列。只需部分列时，请指定与远端一致的列名以及对应的 GreptimeDB 类型。选中的列包含不支持的类型时，建表会失败。
- GreptimeDB 自动添加 `greptime_timestamp` 作为时间索引，其值为 Unix 纪元起点。请勿声明这个保留列名，也不能将远端列指定为 `TIME INDEX`。

只查询部分列的示例见[查询 MySQL 表](/user-guide/query-data/query-external-data.md#查询-mysql-表)。

## 创建 Flow

```sql no-run
CREATE [OR REPLACE] FLOW [ IF NOT EXISTS ] <flow-name>
SINK TO <sink-table-name>
[ EXPIRE AFTER <expr> ]
[ EVAL INTERVAL <interval> ]
[ EVAL OFFSET <interval> ]
[ COMMENT '<string>' ]
[ WITH (<flow-option> = <value> [, ...]) ]
AS
<SQL>;
```

`EVAL OFFSET` 设置 `EVAL INTERVAL` 调度的相位：Flow 在距 Unix epoch `offset + k * interval` 的时刻执行。`EVAL OFFSET` 必须与 `EVAL INTERVAL` 一起使用，取值必须是整秒，范围为 `[0, EVAL INTERVAL)`。

`WITH` 子句用于指定 flow 选项。
例如，实验性的 `experimental_enable_incremental_read` 选项可以为符合条件的 batching flow 启用增量 source 读取。

对于 `CREATE FLOW`，`AS` 后面的查询既可以是常规 Flow 查询，也可以是 TQL 查询。GreptimeDB 现在还支持一种严格受限的 TQL CTE 写法，用来让 Flow 定义更清晰：

```sql
CREATE FLOW calc_rate_cte
SINK TO rate_reqs
EVAL INTERVAL '1m' AS
WITH rate_data (ts, req_rate, host, job, instance) AS (
    TQL EVAL (now() - '1m'::interval, now(), '30s')
    rate(http_requests_total{job="my_service"}[1m])
    AS req_rate
)
SELECT * FROM rate_data;
```

在 `CREATE FLOW` 中使用 `WITH` 时，当前仅支持一种刻意保持简单的形式：

- 只能有一个 CTE，并且该 CTE 必须包含 `TQL EVAL`。
- 外层查询必须严格是 `SELECT * FROM <cte-name>`。
- 不支持额外的列投影、过滤、JOIN、排序，也不支持再混入其他 SQL CTE。
- 如果 CTE 名称使用了引号，那么外层 `SELECT` 里也要用相同的带引号名称引用它。

用于创建或更新 Flow 任务，请阅读[Flow 管理文档](/user-guide/flow-computation/manage-flow.md#创建-flow)。

## 创建 View

```sql no-run
CREATE [OR REPLACE] VIEW [ IF NOT EXISTS ] <view-name>
AS select_statement
```

用于创建或更新视图，请阅读[视图用户指南](/user-guide/query-data/view.md#view)。

## 创建 Trigger

请参考 [CREATE TRIGGER](/reference/sql/trigger-syntax.md#create-trigger) 文档。
