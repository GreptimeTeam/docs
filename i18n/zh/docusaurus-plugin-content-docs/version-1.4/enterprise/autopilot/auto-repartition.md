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

Auto Repartition 可以通过 KLL sketch 索引或 SQL 采样选择拆分点。如果 `repartition.column.hint` 指定的列建有 KLL 索引，推荐使用索引。

如需使用索引，请在 [Metasrv 配置](#配置)中设置 `distribution_source = "sketch"`。该设置对整个集群生效。默认值 `"sampling"` 使用 SQL 采样，不需要建立索引。

切换到 sketch 模式前，请检查依赖自动拆分的表。每张表都要设置列 hint，并在该列上建立 KLL 索引，否则在 sketch 模式下不会拆分。如果有的表无法设置列 hint（见[限制](#限制)），请继续使用 SQL 采样。

KLL 索引在 compaction 和支持该索引的批量写入过程中生成，`ADMIN BUILD_INDEX` 不会为已有的数据文件补建。新表需要先积累一段时间的索引数据才能拆分：使用默认的 5 分钟索引窗口时，至少需要 20 分钟；使用 1 分钟窗口时，至少需要 8 分钟。

Region 的写入负载足够高且保持稳定时才会拆分。如需调整触发条件，请参考[核心配置项](#核心配置项)和[高级配置项](#高级配置项)。

## 未分区表的 Auto Repartition

当指定了重分区列 hint 时，Auto Repartition 也可以作用于未分区表。对于未分区表，GreptimeDB Enterprise 不会自动推断分区列。例如，以下语句在 `host` 列上建立 KLL 索引，并指定按该列拆分。示例使用 1 分钟 sketch 窗口：

```sql
CREATE TABLE sensor_readings (
    host STRING KLL INDEX,
    cpu DOUBLE,
    ts TIMESTAMP TIME INDEX,
    PRIMARY KEY(host)
)
WITH (
  'repartition.column.hint'='host',
  'index.sketch.time_window'='1m'
);
```

对于已有的未分区表，可以分别设置窗口、索引和重分区 hint：

```sql
ALTER TABLE sensor_readings SET 'index.sketch.time_window'='1m';
ALTER TABLE sensor_readings MODIFY COLUMN host SET KLL INDEX;
ALTER TABLE sensor_readings SET 'repartition.column.hint'='host';
```

默认情况下，每个 Region 的目标负载取决于活跃 Datanode 的数量。如需按指定的分区数计算目标负载，请设置 `repartition.partition.num.hint`，取值为 `u32` 范围内的正整数。该值越大，目标负载越低，Region 越早拆分。实际分区数可以超过该值。取消任意 hint：

```sql
ALTER TABLE sensor_readings UNSET 'repartition.column.hint';
ALTER TABLE sensor_readings UNSET 'repartition.partition.num.hint';
```

设置 hint 不会立即触发重分区。表满足触发条件后，GreptimeDB Enterprise 会按 hint 指定的列拆分。

使用 Auto Repartition 时，请只指定一列。SQL 允许用逗号分隔多个不重复的列名，但 Auto Repartition 不会拆分指定了多列 hint 的未分区表。

设置重分区列 hint 时有以下限制：

- 每个列名都必须存在于表中，且不能是时间索引列。
- 只能在尚无分区元数据的表上设置 hint。
- 使用 `ALTER TABLE` 时，可以同时设置或取消多个重分区 hint，但不能和其他 table options 一起修改。

## 限制

如需对 Metric Engine 物理表使用 Auto Repartition，请在建表时设置 [`metric_table_partitions = '1'`](/reference/sql/create.md#创建-metric-engine-的物理表)。这类表默认有 16 个哈希分区，Auto Repartition 不会拆分哈希分区。

通过 `PARTITION ON COLUMNS` 创建的表可以使用 SQL 采样。使用 sketch 需要指定列 hint，而该 hint 只能在表具有分区元数据前设置。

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

[plugins.auto_repartition.sketch]
history_windows = 2
min_window_age = "5m"
max_lookback = "24h"
max_read_bytes = "64MiB"
```

其中：

- `plugins.autopilot` 控制 Autopilot 的调度周期；
- `plugins.cluster_stat` 控制 Datanode 和 Region 写入统计信息的采样与平滑；
- `plugins.auto_repartition` 控制大 Region 拆分的触发条件、拆分规模和提交数量。

共享配置项的详细说明请参考 [Autopilot 配置](./overview.md#配置)。

## 核心配置项

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `distribution_source` | `"sampling"` | 选择拆分点的数据来源。当 `repartition.column.hint` 指定的列建有 KLL 索引时，推荐使用 `"sketch"`。 |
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
| `sketch.max_lookback` | `"24h"` | 验证窗口可覆盖的最长历史时段，即历史窗口数乘以每个窗口的宽度不能超过此值。 |
| `sketch.max_read_bytes` | `"64MiB"` | 每个 Region 在每个窗口内最多读取的 sketch 数据量。 |
| `sampling_budget` | `"10MB"` | 使用 SQL 采样为单个 Region 计算拆分点时最多采样的数据量。较大的采样量可能提升拆分点质量，但也会增加规划成本。 |
| `split_segment_min_ratio` | `0.7` | 校验拆分建议时，允许的最小分段大小比例。 |
| `split_segment_max_ratio` | `1.3` | 校验拆分建议时，允许的最大分段大小比例。 |
| `min_samples` | `3` | 判断 Region 写入稳定性所需的最少历史样本数。 |
| `max_region_history_cv` | `0.2` | Region 写入历史的最大变异系数。超过该值的 Region 会被视为写入不稳定。 |
