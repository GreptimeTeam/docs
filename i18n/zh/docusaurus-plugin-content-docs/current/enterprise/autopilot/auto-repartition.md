---
keywords: [Auto Repartition, Autopilot, Repartition, Region, 重分区, 大 Region, 对象存储, GC]
description: 介绍 GreptimeDB Enterprise 的 Auto Repartition 功能，以及如何配置 Auto Repartition 自动拆分大 Region。
---

# Auto Repartition

Auto Repartition 是 Autopilot 的一个调度策略，用于自动将大 Region 拆分为多个小 Region。当某个表中存在可能成为性能瓶颈的大 Region 时，Auto Repartition 会根据分区列的值分布选择新的分区边界，并提交 Repartition 操作。

拆分后的 Region 可以被调度到不同 Datanode 上，从而打散潜在的负载瓶颈。Auto Repartition 可以减少手动发现大 Region 和手动执行重分区的运维成本。关于手动重分区的说明，请参考[重分区](/user-guide/deployments-administration/manage-data/repartition.md)。

## 前置条件

:::warning 警告
Auto Repartition 依赖 GreptimeDB 的重分区能力，仅支持分布式集群，并且需要：

- 使用[共享对象存储](/user-guide/deployments-administration/configuration.md#storage-options)，例如 AWS S3；
- 在 Metasrv 和所有 Datanode 上启用 [GC](/user-guide/deployments-administration/manage-data/gc.md)。

否则无法执行重分区。

Auto Repartition 对整个集群生效。不要在使用[对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md#预览阶段的限制)的生产集群中配置 `plugins.auto_repartition`，否则已确认的写入可能丢失，或被旧值覆盖。
:::

对象存储用于保存 Region 文件，GC 负责在引用释放后再回收旧文件，避免重分区过程中误删仍在使用的数据。

## 什么时候使用 Auto Repartition

Auto Repartition 适合以下场景：

- 某些大 Region 可能成为性能瓶颈；
- 表的原有分区规则已经不能匹配当前数据分布；
- 希望将大 Region 拆分为多个小 Region，并通过后续调度打散潜在的负载瓶颈；
- 希望减少手动分析大 Region 和手动执行 Repartition 的运维成本。

## 使用 KLL sketch 索引选择拆分点

如果可以在重分区列上建立 KLL sketch 索引，推荐使用该索引选择拆分点。Metasrv 读取一个已结束的事件时间窗口的索引，计算候选拆分点，再用之前的窗口检查同一组拆分点能否均匀划分行数。如果缺少所需窗口的索引，或按该拆分点划分后行数不均，Metasrv 会在本轮调度中跳过该候选 Region。

在 Metasrv 配置中设置 `distribution_source = "sketch"`，完整示例见下文。此配置对整个集群生效。默认值 `"sampling"` 使用 SQL 采样，无需建立 sketch 索引。选择 sketch 后，没有可用 KLL 索引的表不会自动回退到 SQL 采样。

例如，要按逻辑表 ID 拆分 Metric Engine 的未分区物理表，可以在物理表上执行以下语句。请将 `greptime_physical` 替换为实际物理表名：

```sql
ALTER TABLE greptime_physical MODIFY COLUMN __table_id SET KLL INDEX;
ALTER TABLE greptime_physical SET
  'repartition.column.hint' = '__table_id',
  'repartition.partition.num.hint' = '2';
```

每张逻辑表对应一个 `__table_id`。按此列拆分可以将不同逻辑表分到不同的 Region，同一张逻辑表的行仍在同一个 Region 中。

sketch 窗口默认为 5 分钟。如果希望使用 1 分钟窗口，可以在写入用于拆分规划的数据前设置以下表选项：

```sql
ALTER TABLE greptime_physical SET 'index.sketch.time_window' = '1m';
```

默认使用一个窗口计算候选拆分点，再用它之前连续的两个窗口验证。用于计算拆分点的窗口还须已结束至少 5 分钟。以从窗口边界开始写入的新表为例，使用 5 分钟窗口时需要经过 20 分钟，改为 1 分钟窗口后需要 8 分钟。实际触发拆分还要求 SST 文件中已有相应索引，且 Region 满足写负载和稳定性条件。窗口越短，覆盖的写入时段越短，短时分布变化也更容易影响拆分决策。

## 未分区表的 Auto Repartition

当指定了重分区列 hint 时，Auto Repartition 也可以作用于未分区表。对于未分区表，GreptimeDB Enterprise 不会自动推断分区列。你可以在创建表时指定后续 Auto Repartition 规划使用的候选列和目标分区数：

```sql
CREATE TABLE sensor_readings (
    host STRING,
    cpu DOUBLE,
    ts TIMESTAMP TIME INDEX,
    PRIMARY KEY(host)
)
WITH (
  'repartition.column.hint'='host',
  'repartition.partition.num.hint'=10
);
```

你也可以后续通过 `ALTER TABLE` 设置或更新该 hint：

```sql
ALTER TABLE sensor_readings SET 'repartition.column.hint'='host';
```

目标分区数必须是 `u32` 范围内的正整数。取消任意 hint：

```sql
ALTER TABLE sensor_readings UNSET 'repartition.column.hint';
ALTER TABLE sensor_readings UNSET 'repartition.partition.num.hint';
```

这些 hint 只会记录供后续 Auto Repartition 规划使用的元信息，不会立即触发重分区。当表满足 Auto Repartition 的触发条件后，GreptimeDB Enterprise 可以使用该 hint 指定的列生成分区边界，并提交 Repartition 操作。

重分区列 hint 有以下限制：

- 只能指定一个列。
- 指定的列必须存在于表中。
- 指定的列不能是 time index 列。
- 只能在没有 partition metadata 的表上设置。
- 使用 `ALTER TABLE` 时，可以同时设置或取消多个重分区 hint，但不能和其他 table options 一起修改。

## 限制

Auto Repartition 支持已分区表，以及设置了 `repartition.column.hint` 的未分区表。对于未分区表，GreptimeDB Enterprise 不会自动推断分区列。

关于表分区和重分区的说明，请参考[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md)和[重分区](/user-guide/deployments-administration/manage-data/repartition.md)。

## 配置

Auto Repartition 依赖 Autopilot 运行时和集群统计信息。下面的示例同时包含共享配置和 Auto Repartition 配置：

```toml
[[plugins]]
[plugins.autopilot]
tick_interval = "45s"

[[plugins]]
[plugins.cluster_stat]
sampling_window = "45s"
max_history_windows = 5
ewma_alpha = 0.2

[[plugins]]
[plugins.auto_repartition]
distribution_source = "sketch"
split_trigger_ratio = 1.8
max_split_parts = 3
table_repartition_cooldown_period = "60s"
max_actions_per_tick = 4
max_actions_per_table_per_tick = 2
```

其中：

- `plugins.autopilot` 控制 Autopilot 的调度周期；
- `plugins.cluster_stat` 控制 Datanode 和 Region 写入统计信息的采样与平滑；
- `plugins.auto_repartition` 控制大 Region 拆分的触发条件、拆分规模和提交数量。

共享配置项的详细说明请参考 [Autopilot 配置](./overview.md#配置)。

## 核心配置项

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `distribution_source` | `"sampling"` | 选择拆分点的数据来源。推荐在重分区列上建立 KLL 索引并设置为 `"sketch"`。 |
| `split_trigger_ratio` | `1.8` | Region 写负载达到目标单 Region 写负载多少倍后，才会考虑拆分。例如默认值 `1.8` 表示当某个 Region 的写负载达到目标值的 1.8 倍以上时，才会进入拆分规划。 |
| `max_split_parts` | `3` | 单个 Region 最多拆分成多少个子 Region。 |
| `table_repartition_cooldown_period` | `"60s"` | 表级重分区冷却时间。一次重分区请求提交成功后，同一张表在冷却时间内不会再次提交重分区请求。 |
| `max_actions_per_tick` | `4` | 每个调度周期最多提交的重分区动作数。 |
| `max_actions_per_table_per_tick` | `2` | 每张表在每个调度周期内最多提交的重分区动作数。 |

## 高级配置项

以下配置通常不需要调整，建议仅在明确了解表的数据分布和拆分点选择行为后修改。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `sketch.history_windows` | `2` | 用于验证拆分点的连续历史窗口数。设为 0 可跳过历史验证。 |
| `sketch.min_window_age` | `"5m"` | 从窗口结束到可以用它计算候选拆分点的最短时间。 |
| `sampling_budget` | `"10MB"` | 使用 SQL 采样为单个 Region 计算拆分点时最多采样的数据量。较大的采样量可能提升拆分点质量，但也会增加规划成本。 |
| `split_segment_min_ratio` | `0.7` | 校验拆分建议时，允许的最小分段大小比例。 |
| `split_segment_max_ratio` | `1.3` | 校验拆分建议时，允许的最大分段大小比例。 |
| `min_samples` | `3` | 判断 Region 写入稳定性所需的最少历史样本数。 |
| `max_region_history_cv` | `0.2` | Region 写入历史的最大变异系数。超过该值的 Region 会被视为写入不稳定。 |

## 验证拆分结果

在 Grafana 集群仪表盘中，使用 **Auto Repartition Actions** 查看已提交的动作，使用 **Auto Repartition Gate Stops** 查看跳过拆分的原因。要检查 sketch 读取，可在自监控数据源中运行以下 PromQL。

```promql
sum by (query, result) (greptime_auto_repartition_sketch_reads_total)
```

`quantiles` 表示读取用于计算拆分点的窗口，`ranks` 表示读取历史窗口以验证拆分点。如果出现 `history_unavailable`，请检查之前的窗口是否有可用索引。要确认某张表实际使用的分区边界，可在业务集群查询：

```sql
SELECT greptime_partition_id, partition_description
FROM information_schema.partitions
WHERE table_schema = 'public' AND table_name = 'greptime_physical'
ORDER BY partition_ordinal_position;
```
