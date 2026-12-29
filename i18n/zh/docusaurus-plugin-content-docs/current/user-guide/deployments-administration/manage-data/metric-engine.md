---
keywords: [GreptimeDB, Metric Engine, 物理表, 逻辑表, Prometheus, Narthex]
description: 介绍如何在 GreptimeDB 中创建和查询指标表、选择存储格式以及为共享的物理表分区。
---

# Metric Engine

使用 Metric Engine 时，多个指标可以共用一张**物理表**，每个指标都有自己的**逻辑表**。例如，CPU 使用率和内存使用量可以存储在同一张物理表中，查询时仍然可以分别使用各自的指标名。

[Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md#通过使用-metric-engine-提高效率) 默认使用 Metric Engine。写入数据时，GreptimeDB 会自动创建物理表 `greptime_physical_table`，并为每个新指标创建一张逻辑表。只有需要自定义存储格式、分区规则等表选项时，才需要提前创建物理表。

写入 [OTLP 指标](/user-guide/ingest-data/for-observability/opentelemetry.md#metrics)时，如需指定名为 `metrics_ns` 的物理表，请使用请求头 `x-greptime-hints: physical_table=metrics_ns`。

## 使用 SQL 创建和查询指标表

首先，创建名为 `metrics` 的物理表。将表引擎设为 `ENGINE = metric`，并指定 `physical_metric_table` 选项。

```sql
CREATE TABLE metrics (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    val DOUBLE
) ENGINE = metric
WITH (physical_metric_table = 'true');
```

接下来，分别为 CPU 使用率和内存使用量创建逻辑表，并将两张表的 `on_physical_table` 都设为 `'metrics'`。逻辑表可以新增标签列，但值列必须与物理表中已有的值列同名且类型相同。因此，`cpu_usage` 和 `memory_usage` 都使用 `val DOUBLE`。

```sql
CREATE TABLE cpu_usage (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    val DOUBLE
) ENGINE = metric
WITH (on_physical_table = 'metrics');

CREATE TABLE memory_usage (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    val DOUBLE
) ENGINE = metric
WITH (on_physical_table = 'metrics');
```

向两张逻辑表写入数据，然后查询 `cpu_usage`，结果只包含 CPU 使用率。

```sql
INSERT INTO cpu_usage (ts, host, val) VALUES (1000, 'a', 1.5), (2000, 'b', 2.5);
INSERT INTO memory_usage (ts, host, val) VALUES (1000, 'a', 4096);

SELECT host, val FROM cpu_usage ORDER BY host;
```

```text
+------+-----+
| host | val |
+------+-----+
| a    | 1.5 |
| b    | 2.5 |
+------+-----+
```

直接查询物理表会同时读到两个指标的数据。例如，执行 `SELECT host, val FROM metrics WHERE host = 'a' ORDER BY val;` 会返回主机 `a` 的两个值 `1.5` 和 `4096`。

逻辑表在创建时就与物理表绑定。修改 Remote Write URL 中的 `physical_table` 参数不会将已有指标迁移到另一张物理表。

## 选择存储格式

GreptimeDB 默认使用 Parquet 格式。如果需要在同一张物理表中存储浮点样本和原生直方图，或者按 Prometheus 标签分区，请使用 Parquet 格式。

如需试用实验性的 Narthex 格式，创建物理表时请在 `WITH` 子句中添加 `sst_format = 'narthex'`。Narthex 物理表只能有一个值列，且该列必须允许空值，类型为 `DOUBLE` 或原生直方图。上例中的 `val` 列就符合这一要求。

:::warning
不同版本的 Narthex 格式可能不兼容。你可能需要导出旧版本写入的数据，再重新写入。
:::

## 为物理表分区

在集群中，分区可以将物理表的写入负载分散到多个 Datanode。共用这张物理表的所有逻辑表都遵循相同的分区规则。

创建物理表时，GreptimeDB 默认按逻辑表 ID 划分 16 个哈希分区，同一指标的所有时间序列都写入同一个分区。自动创建的物理表也使用该默认值。

如需使用其他分区方式，请在写入数据前创建物理表：

- 如需调整哈希分区数，请设置 [`metric_table_partitions`](/reference/sql/create.md#创建-metric-engine-的物理表)。
- 如需由 GreptimeDB Enterprise 自动拆分热点 Region，请设置 `metric_table_partitions = '1'` 创建未分区表，再配置 [Auto Repartition](/enterprise/autopilot/auto-repartition.md)。Auto Repartition 无法拆分哈希分区。
- 如需自定义分区范围，可以[按标签为 Parquet 物理表分区](/user-guide/ingest-data/for-observability/prometheus.md#在-greptimedb-集群上使用-metric-engine)。[Narthex 物理表](/user-guide/deployments-administration/manage-data/table-sharding.md#为-narthex-物理表分区)支持按逻辑表 ID 分区，GreptimeDB Enterprise 还支持按逻辑表 ID 和时间序列 ID 的组合分区。

如果集群使用共享存储，并且计划增加 Datanode，手动分区时可以将初始分区数设为当前 Datanode 数量的 2 到 3 倍。扩容时，可以将部分 [Region 迁移](/user-guide/deployments-administration/manage-data/region-migration.md)到新增的 Datanode。
