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
    cpu DOUBLE
) ENGINE = metric
WITH (physical_metric_table = 'true');
```

接下来，为 CPU 使用率创建逻辑表。将 `on_physical_table` 设为上一步创建的物理表名。

```sql
CREATE TABLE cpu_usage (
    ts TIMESTAMP TIME INDEX,
    host STRING PRIMARY KEY,
    cpu DOUBLE
) ENGINE = metric
WITH (on_physical_table = 'metrics');
```

使用逻辑表名写入和查询数据。

```sql
INSERT INTO cpu_usage (ts, host, cpu) VALUES (1000, 'a', 1.5), (2000, 'b', 2.5);

SELECT host, cpu FROM cpu_usage ORDER BY host;
```

```text
+------+-----+
| host | cpu |
+------+-----+
| a    | 1.5 |
| b    | 2.5 |
+------+-----+
```

也可以直接查询物理表。例如，执行 `SELECT host, cpu FROM metrics WHERE host = 'a';` 可以查询共用 `metrics` 的各张逻辑表中符合条件的记录。

如果要将其他指标存储在同一张物理表中，创建逻辑表时同样指定 `on_physical_table = 'metrics'` 即可。逻辑表在创建时就与物理表绑定。修改 Remote Write URL 中的 `physical_table` 参数不会将已有指标迁移到另一张物理表。

## 选择存储格式

GreptimeDB 默认使用 Parquet 格式。如果需要在同一张物理表中存储浮点样本和原生直方图，或者按 Prometheus 标签分区，请使用 Parquet 格式。

如需试用实验性的 Narthex 格式，创建物理表时请在 `WITH` 子句中添加 `sst_format = 'narthex'`。Narthex 物理表只能有一个值列，且该列必须允许空值，类型为 `DOUBLE` 或原生直方图。上例中的 `cpu` 列就符合这一要求。

:::warning
不同版本的 Narthex 格式可能不兼容。你可能需要导出旧版本写入的数据，再重新写入。
:::

## 为物理表分区

在集群中，可以通过为物理表分区，将写入负载分散到多个 Datanode。共用这张物理表的所有逻辑表都遵循相同的分区规则。

- 如果指标数量多，希望在建表时指定初始分区数，可以设置 [`metric_table_partitions`](/reference/sql/create.md#创建-metric-engine-的物理表)。同一指标的所有时间序列最初都会写入同一个分区。
- 如果希望 GreptimeDB Enterprise 自动拆分热点 Region，请先创建未分区表，再配置 [Auto Repartition](/enterprise/autopilot/auto-repartition.md)。Auto Repartition 无法拆分通过 `metric_table_partitions` 创建的哈希分区。
- 如果需要自定义分区范围，可以[按标签为 Parquet 物理表分区](/user-guide/ingest-data/for-observability/prometheus.md#在-greptimedb-集群上使用-metric-engine)。[Narthex 物理表](/user-guide/deployments-administration/manage-data/table-sharding.md#为-narthex-物理表分区)支持按逻辑表 ID 分区，也支持按逻辑表 ID 和时间序列 ID 的组合分区。
