---
keywords: [Auto Repartition, Autopilot, Repartition, Region, 重分区, 大 Region, 对象存储, GC]
description: 介绍 GreptimeDB Enterprise 的 Auto Repartition 功能，以及如何配置 Auto Repartition 自动拆分大 Region。
---

# Auto Repartition

## 什么时候使用 Auto Repartition

如果写入集中在少数 Region，可以使用 Auto Repartition，让 GreptimeDB Enterprise 根据写入负载的变化自动拆分这些 Region。如需手动指定分区边界，请参考[重分区](/user-guide/deployments-administration/manage-data/repartition.md)。

新建表时，推荐使用 sketch 模式。该模式通过 KLL 索引了解列值分布并选择拆分点。例如，多台主机向同一张表写入数据时，可以按 `host` 拆分。

## 前置条件

:::warning 警告
Auto Repartition 依赖 GreptimeDB 的重分区能力，仅支持分布式集群，并且需要：

- 使用[共享对象存储](/user-guide/deployments-administration/configuration.md#storage-options)，例如 AWS S3；
- 在 Metasrv 和所有 Datanode 上启用 [GC](/user-guide/deployments-administration/manage-data/gc.md)。

Auto Repartition 对整个集群生效。不要在使用[对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md#预览阶段的限制)的生产集群中配置 `plugins.auto_repartition`，否则已确认的写入可能丢失，或被旧值覆盖。
:::

## 快速开始

### 启用 sketch 模式

在 Metasrv 配置中添加以下配置项。如果已启用 Autopilot，请修改已有配置。`distribution_source` 对整个集群生效。已有集群在切换到 sketch 模式之前，请先查看[限制](#限制)。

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
```

### 使用 KLL sketch 索引选择拆分点

在 `public` 数据库中执行以下语句。列 hint 指定按 `host` 拆分，KLL 索引记录主机名的分布。

此示例假设集群中至少有两个活跃的 Datanode。如果分布式测试集群中只有一个活跃的 Datanode，请在 `WITH` 子句中添加 `'repartition.partition.num.hint'='2'`。否则，初始 Region 的写入负载始终等于目标负载，无法达到默认的 1.8 倍拆分阈值。

```sql
CREATE TABLE sensor_readings (
    host STRING KLL INDEX,
    cpu DOUBLE,
    ts TIMESTAMP TIME INDEX,
    PRIMARY KEY(host)
)
WITH (
  'repartition.column.hint'='host'
);
```

### 验证拆分结果

向表中写入多台主机的数据。设置 hint 不会立即触发拆分。Auto Repartition 需要持续的写入负载和足够的 KLL 数据，才能选出让写入分布较为均衡的拆分点。

在写入前后分别执行以下查询，对比[分区规则](/reference/sql/information-schema/partitions.md)：

```sql
SELECT partition_ordinal_position, partition_expression, partition_description
FROM information_schema.partitions
WHERE table_schema = 'public' AND table_name = 'sensor_readings'
ORDER BY partition_ordinal_position;
```

拆分成功后，分区数会增加。查看 `partition_description` 列，确认按 `host` 划分的新边界。如需确认拆分由谁发起，请查看最近一小时的 [Region 事件](/user-guide/deployments-administration/monitoring/events/region-events.md)。如果提交事件中 `reason` 为 `auto_repartition`，说明请求由 Auto Repartition 发起。提交请求并不代表拆分已完成。

GreptimeDB 首次写入事件时才会创建 `greptime_private.events` 表。如果集群刚启动时提示表不存在，请等首次事件写入后再试。

```sql
SELECT timestamp, procedure_id, json_get_string(event_context, 'reason') AS reason
FROM greptime_private.events
WHERE type = 'repartition'
  AND schema_name = 'public' AND table_name = 'sensor_readings'
  AND timestamp >= now() - INTERVAL '1' hour
  AND json_path_match(procedure_trigger, '$.type == "Submitted"')
ORDER BY timestamp DESC;
```

## 配置表

### 未分区表的 Auto Repartition

对于已有的未分区表，选择一个不同取值较多的主键列。如果该列还没有 KLL 索引，请先添加索引，再单独设置列 hint。快速开始中的示例表和 Narthex 物理表可跳过这一步。

```sql
ALTER TABLE sensor_readings MODIFY COLUMN host SET KLL INDEX;
ALTER TABLE sensor_readings SET 'repartition.column.hint'='host';
```

如需缩短 sketch 窗口，请单独设置 `index.sketch.time_window`，例如 `ALTER TABLE sensor_readings SET 'index.sketch.time_window'='1m';`。默认窗口为 5 分钟。

### Metric Engine 表

请在多个指标共用的物理表上配置 Auto Repartition。物理表默认有 16 个哈希分区，而 Auto Repartition 无法拆分哈希分区。如需使用 Auto Repartition，请在创建物理表时设置 `metric_table_partitions = '1'`。

对于未分区的 Parquet 物理表，可按上面的步骤操作。Parquet 物理表的内部列默认没有 KLL 索引。

#### Narthex 物理表的 Auto Repartition

Narthex 是 Metric Engine 物理表的一种实验性存储格式。使用默认配置时，新建的 Narthex 物理表无需指定列 hint，也无需手动创建索引。

使用 `metric_table_partitions = '1'` 创建 Narthex 物理表后，可以保持未分区，也可以[按 `__table_id` 的取值范围分区](/user-guide/deployments-administration/manage-data/table-sharding.md#为-narthex-物理表分区)。

GreptimeDB Enterprise 先按逻辑表 ID（`__table_id`）拆分 Narthex 物理表。当分区规则将某个 Region 限定在一张逻辑表内，且分区列包含时间序列 ID（`__tsid`）时，Auto Repartition 可以继续按 `__tsid` 拆分该 Region。Narthex 物理表不支持设置 `repartition.column.hint`。升级前已设置的列 hint 会被忽略。仍可使用 `repartition.partition.num.hint` 调整每个 Region 的目标负载。

GreptimeDB Enterprise 默认会为这两个内部列建立 KLL 索引。如需关闭这一默认行为，请在启动前为所有 Metasrv 实例设置 `GREPTIME_DISABLE_METRIC_INTERNAL_KLL=true`。该设置仅对新建的 Narthex 物理表生效，不影响已有表和索引。

对于已有的 Narthex 物理表，使用 sketch 模式前请确认两个内部列都已建立 KLL 索引。

### 按多列拆分

按拆分顺序指定多个不重复的主键列。在 sketch 模式下，请在每一列上建立 KLL 索引。

假设未分区表 `metrics` 的主键为 `(host, instance)`，可以按以下顺序指定重分区列：

```sql
ALTER TABLE metrics SET 'repartition.column.hint'='host,instance';
```

Auto Repartition 先按 `host` 拆分。假设某个 Region 的分区规则为 `host >= 'a' AND host < 'b'`。如果数据分布表明拆分后的两个分区都有数据，且满足均衡要求，Auto Repartition 可以将该 Region 拆分为以下两个分区：

- `host = 'a'`
- `host > 'a' AND host < 'b'`

后续拆分第一个分区时，可以继续按 `instance` 拆分，例如拆分为 `host = 'a' AND instance < 'm'` 和 `host = 'a' AND instance >= 'm'`。如果原 Region 中所有样本的 `host` 都是 `'a'`，Auto Repartition 会跳过本次拆分，避免产生空分区。

### 调整目标写入负载

默认情况下，Metasrv 将表的写负载除以活跃 Datanode 数，得到每个 Region 的目标负载。设置 `repartition.partition.num.hint` 后，Metasrv 改用该值作为除数。该值必须是 `u32` 范围内的正整数，实际分区数可以超过它。

## 限制

- Auto Repartition 无法拆分哈希分区，包括通过 `metric_table_partitions` 创建的分区。
- 除 Narthex 物理表外，使用 sketch 模式需要指定列 hint。表已有分区元数据后，无法再添加列 hint。
- 如果已有表直接按列值范围分区且没有列 hint，可以改用 SQL 采样。在 Metasrv 上设置 `distribution_source = "sampling"` 会让整个集群使用 SQL 采样。sketch 模式不会自动回退到 SQL 采样。

## 故障排查

如果 Region 一直没有拆分，请先核对上面的表配置，再依次检查以下条件。下文使用默认配置值。

1. **写入负载是否足够高且稳定？** 表中每个 Region 至少需要 3 个写入负载样本，且变异系数不超过 0.2。某个 Region 的写入负载达到目标负载的 1.8 倍时，才会成为拆分候选。
2. **KLL 数据是否完整？** sketch 模式需要一个已结束至少 5 分钟的窗口，以及之前连续的两个窗口。如果任一窗口的 KLL 数据不完整，本轮调度会跳过该 Region。
3. **拆分后能否分散写入？** 如果所有行的分区键都相同，就无法划分出两个都有数据的分区。
4. **是否刚提交过重分区请求？** 请求提交成功后，Auto Repartition 至少等待 60 秒才会再次为同一张表提交请求。

## 配置

以下配置项位于 Metasrv 的 `[plugins.auto_repartition]` 下。共享配置请参考 [Autopilot 配置](./overview.md#配置)。

### 核心配置项

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `distribution_source` | `"sampling"` | 选择拆分点的数据来源。新建表推荐使用 `"sketch"`，需显式配置。默认使用 SQL 采样。 |
| `split_trigger_ratio` | `1.8` | Region 写负载达到目标单 Region 写负载多少倍后，才会考虑拆分。例如默认值 `1.8` 表示当某个 Region 的写负载达到目标值的 1.8 倍以上时，才会进入拆分规划。 |
| `max_split_parts` | `3` | 单个 Region 最多拆分成多少个子 Region。 |
| `table_repartition_cooldown_period` | `"60s"` | 表级重分区冷却时间。一次重分区请求提交成功后，同一张表在冷却时间内不会再次提交重分区请求。 |
| `max_actions_per_tick` | `4` | 每个调度周期最多提交的重分区动作数。 |
| `max_actions_per_table_per_tick` | `2` | 每张表在每个调度周期内最多提交的重分区动作数。 |

### 高级配置项

以下配置通常不需要调整，建议仅在明确了解表的数据分布和拆分点选择行为后修改。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `sketch.history_windows` | `2` | 用于验证拆分点的连续历史窗口数。设为 0 可跳过历史验证。 |
| `sketch.min_window_age` | `"5m"` | 从窗口结束到可以用它计算候选拆分点的最短时间。 |
| `sketch.max_lookback` | `"24h"` | 验证窗口可覆盖的最长历史时段，即历史窗口数乘以每个窗口的宽度不能超过此值。 |
| `sketch.search_progress_ttl` | `"0s"` | 在多个列上查找拆分点时，搜索暂停后保留进度的时长。设为 `"0s"` 时，进度会一直保留到被缓存淘汰。 |
| `sketch.search_timeout` | Datanode RPC 超时时间 | 每轮 Autopilot 在单张表的多个列上查找拆分点的最长时间。如需设置，时长必须大于零。 |
| `sampling_budget` | `"10MB"` | 使用 SQL 采样为单个 Region 计算拆分点时最多采样的数据量。较大的采样量可能提升拆分点质量，但也会增加规划成本。 |
| `split_segment_min_ratio` | `0.7` | 校验拆分建议时，允许的最小分段大小比例。 |
| `split_segment_max_ratio` | `1.3` | 校验拆分建议时，允许的最大分段大小比例。 |
| `min_samples` | `3` | 判断 Region 写入稳定性所需的最少历史样本数。 |
| `max_region_history_cv` | `0.2` | Region 写入历史的最大变异系数。超过该值的 Region 会被视为写入不稳定。 |
