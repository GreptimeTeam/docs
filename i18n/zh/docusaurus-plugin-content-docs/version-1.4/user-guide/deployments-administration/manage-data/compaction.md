---
keywords: [compaction 策略, 时间窗口 compaction, 严格窗口 compaction, SST 文件, 手动 compaction]
description: 介绍 GreptimeDB 中的 compaction 策略，包括时间窗口 compaction 策略（TWCS）和严格窗口 compaction 策略（SWCS），以及它们的概念、参数和使用示例。
---

# Compaction

对于基于 LSM 树的数据库，compaction 是极其关键的。它将重叠的碎片化 SST 文件合并成一个有序的文件，丢弃已删除的数据，同时显著提高查询性能。

从 v0.9.1 版本开始，GreptimeDB 提供了控制 SST 文件如何合并的策略：时间窗口 compaction 策略（TWCS）和严格窗口 compaction 策略（SWCS）。

## 概念

以下是 GreptimeDB 中与 compaction 有关的核心概念。

### SST 文件

当内存表刷新到持久存储（如磁盘和对象存储）时，会生成排序的 SST 文件。

在 GreptimeDB 中，SST 文件中的数据行按[tag 列](/user-guide/concepts/data-model.md)和时间戳组织，如下所示。每个 SST 文件覆盖特定的时间范围。当查询指定一个时间范围时，GreptimeDB 只检索可能包含该范围内数据的相关 SST 文件，而不是加载所有已持久化的文件。

| `host` (Tag) | `ts` | 其他列 |
| --- | --- | --- |
| host-1 | 10:00 | … |
| host-1 | 10:01 | … |
| host-1 | 10:02 | … |
| host-2 | 10:00 | … |
| host-2 | 10:01 | … |

通常，在实时写入负载中，SST 文件的时间范围不会重叠。然而，由于数据删除和乱序写入等因素，SST 文件可能会有重叠的时间范围，这会影响查询性能。

### 时间窗口

时间序列负载呈现出显著的“窗口”特征，即最近插入的行更有可能被读取。因此，GreptimeDB 将时间轴逻辑上划分为不同的时间窗口，主要合并落在同一时间窗口内的 SST 文件。

特定表的时间窗口参数通常是从最新 flush 到存储的 SST 文件推断出来的，或者如果选择了 TWCS，你可以在建表时手动指定时间窗口。

GreptimeDB 预设了一组窗口大小，它们是：
- 1 小时
- 2 小时
- 12 小时
- 1 天
- 1 周

如果未指定时间窗口大小，GreptimeDB 将使用 1 小时作为初始时间窗口并在第一次 compaction 时通过文件的时间分布推断窗口，通过从上述集合中选择**能够覆盖所有待合并文件的整个时间跨度的**，**最小的**时间窗口作为时间窗口大小。

例如，在第一次 compaction 期间，所有输入 SST 文件的时间跨度为 4 小时，那么 GreptimeDB 将选择 12 小时作为该表的时间窗口，并将此参数持久化供后续 compaction 使用。

### 有序组
有序组（sorted runs）是一个包含已排序且时间范围不重叠的 SST 文件的集合。

例如，一个表包含 5 个 SST，时间范围如下（全部包括在内）：`[0, 10]`, `[12, 23]`, `[22, 25]`,`[24, 30]`,`[26,33]`，我们可以找到 2 个有序组：

![第一个 sorted run 包含文件 [0,10]、[12,23] 和 [24,30]，第二个包含 [22,25] 和 [26,33]。](/compaction-sorted-runs.zh.svg)


有序组的数量往往能够反映 SST 文件的有序性。更多的有序组通常会导致查询性能变差，因为特定时间范围的查询往往会命中多个重叠的文件。compaction 的主要目标是减少有序组的数量。

### 层级

基于 LSM 树的数据库常常有多个层级，数据的键（key）会逐层进行合并。GreptimeDB 只有两个层级，分别是 0（尚未经过 compaction）和 1（已经过 compaction）。

<AnchorAlias id="压缩策略" />

## Compaction 策略

GreptimeDB 提供了上述两种 compaction 策略，但在创建表时只能选择时间窗口 compaction 策略（TWCS）。严格窗口（SWCS）仅在执行手动 compaction 时可用。

<AnchorAlias id="时间窗口压缩策略twcs" />

## 时间窗口 compaction 策略（TWCS）

TWCS 主要旨在减少 compaction 过程中的读 / 写放大。

TWCS 将待合并的文件分配到不同的时间窗口。对于每个窗口，TWCS 会识别有序组。如当前出现了多于一个有序组，TWCS 会基于合并开销来计算一个文件合并策略，从而将有序组的数量减少到 1。如果有序组的数量没有超过 1（也就是任意两个文件的时间范围都不重叠），TWCS 会检查是否存在过多的文件碎片，并在必要时合并这些碎片文件，因为 SST 文件数量也会影响查询性能。

对于窗口分配，SST 文件可能跨越多个时间窗口。为了确保不受陈旧数据影响，TWCS 根据 SST 的最大时间戳来进行分配。在时间序列负载中，无序写入很少发生，即使发生了，最近数据的查询性能也比陈旧数据更为重要。

TWCS 对活跃窗口和非活跃窗口分别设置 compaction 触发条件。活跃窗口是包含最近一次刷盘数据的窗口，其余窗口均为非活跃窗口。只有更新的数据刷盘到其他窗口时，活跃窗口才会改变；写入停止后，活跃窗口也保持不变。

常用的 TWCS 表级参数包括：
- `active_window.trigger_file_num`: 活跃窗口中触发 compaction 的 L0 文件数量（默认为 4）。`trigger_file_num` 是该参数的别名。
- `active_window.l1_merge_trigger`: 活跃窗口中触发 L1 文件合并的 L1 文件数量（默认为 16），取值不能小于 2。
- `inactive_window.trigger_file_num`: 非活跃窗口中触发 compaction 的文件数量（默认为 2）。
- `inactive_window.l1_merge_trigger`: 非活跃窗口中触发 compaction 的 L1 文件数量（默认为 8），取值不能小于 2。
- `time_window`: TWCS compaction 的时间窗口大小
- `max_output_file_size`: compaction 产生文件的最大大小（默认 512MB）

同时指定 `trigger_file_num` 和 `active_window.trigger_file_num` 且取值不同时，语句会报错。`SHOW CREATE TABLE` 和 `SHOW CREATE DATABASE` 将活跃窗口的触发文件数显示为 `compaction.twcs.trigger_file_num`。

### 指定 TWCS 参数

TWCS 参数可以在两个级别指定：

1. **表级别**：在创建或修改表时明确设置
2. **数据库级别**：为数据库中的所有表设置默认值

有效的 compaction 设置在 compaction 调度时动态解析，优先级如下：
- 表级别设置（如果指定）
- 数据库级别设置（如果指定且没有表级别覆盖）
- 内置默认值

<AnchorAlias id="表级别压缩设置" />

#### 表级别 compaction 设置

用户可以在创建表时指定 TWCS 参数：

```sql
CREATE TABLE monitor (
  host STRING,
  ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP() TIME INDEX,
  cpu FLOAT64 DEFAULT 0,
  memory FLOAT64,
  PRIMARY KEY(host))
WITH (
    'compaction.type'='twcs', 
    'compaction.twcs.trigger_file_num'='8', 
    'compaction.twcs.time_window'='1h',
    'compaction.twcs.max_output_file_size'='500MB'
    );
```

<AnchorAlias id="数据库级别压缩设置" />

#### 数据库级别 compaction 设置

你也可以为数据库中的所有表设置默认 compaction 参数。这些设置将被没有明确设置 compaction 选项的表继承。参见 [ALTER DATABASE](/reference/sql/alter.md#修改数据库的-compaction-选项) 获取示例。

:::note
与存储在表元数据中的表级别设置不同，数据库级别的 compaction 设置在运行时动态解析。更改数据库级别的 compaction 选项会立即影响数据库中所有没有明确设置 compaction 选项的表。此行为类似于[数据库级别的 TTL](/reference/sql/create.md#create-database) 的工作方式。
:::

<AnchorAlias id="严格窗口压缩策略swcs和手动压缩" />

## 严格窗口 compaction 策略（SWCS）和手动 compaction

TWCS 根据每个 SST 文件的最大时间戳，将该文件分配到一个时间窗口。严格窗口策略（SWCS）则将该文件分配到**所有与其时间范围重叠**的窗口。因此，一个 SST 文件可能会包含在多个 compaction 输出中。由于其在 compaction 期间的高读取放大率，SWCS 并不是默认的 compaction 策略。然而，当用户需要手动触发 compaction 以重新组织 SST 文件布局时，它是有用的，特别是当单个 SST 文件跨越较大的时间范围而显著减慢查询速度时。GreptimeDB 提供了一个简单的 SQL 函数来触发手动 compaction：

```sql
ADMIN COMPACT_TABLE(
    <table_name>, 
    <strategy_name>, 
    [<strategy_parameters>]
);
```

`<strategy_name>` 参数可以是 `regular`（或 `twcs`）来指定常规 TWCS compaction，也可以是 `swcs`（或 `strict_window`）来指定严格窗口 compaction 策略。该值大小写不敏感。
对于 `swcs` 策略， `<strategy_parameters>` 可以指定：
- 用于拆分 SST 文件的窗口大小（以秒为单位）
- `parallelism` 参数用于控制 compaction 的并行度（默认为 1）

例如，触发使用 1 小时窗口的 compaction：

```sql
ADMIN COMPACT_TABLE(
    'monitor',
    'swcs',
    '3600'
);

+------------------------------------------------+
| ADMIN COMPACT_TABLE('monitor', 'swcs', '3600') |
+------------------------------------------------+
|                                              0 |
+------------------------------------------------+
1 row in set (0.01 sec)
```

执行此语句时，GreptimeDB 按 1 小时（3600 秒）的窗口重新组织 SST 文件。

SWCS 使用 `compaction.twcs.max_output_file_size` 作为输出文件大小阈值，默认值为 `512MB`；设为 `0` 时不限制大小。文件在时间序列边界处拆分，同一序列的数据可能使单个文件超过阈值。

表级 compaction 配置会覆盖数据库的整组配置，不会按单个键合并。未设置表级配置时，使用数据库配置；数据库未配置时使用内置默认值。在数据库级别设置 `compaction.twcs.max_output_file_size` 时，还须设置 `compaction.type = 'twcs'`。

你还可以指定 `parallelism` 参数来通过并发处理多个文件以加速 compaction。以下语句使用默认时间窗口：

```sql
ADMIN COMPACT_TABLE('monitor', 'swcs', 'parallelism=2');
```

同时设置时间窗口和并行度：

```sql
ADMIN COMPACT_TABLE('monitor', 'swcs', 'window=1800,parallelism=2');
```

`parallelism` 参数同样适用于常规 compaction：

```sql
ADMIN COMPACT_TABLE('monitor', 'regular', 'parallelism=2');
```

<AnchorAlias id="限定手动压缩的时间范围" />

### 限定手动 compaction 的时间范围

常规 compaction 和 SWCS 手动 compaction 都可以通过在选项字符串中设置 `start_time` 和 `end_time` 来限定时间范围：

常规 compaction：

```sql
ADMIN COMPACT_TABLE(
    'monitor',
    'regular',
    'parallelism=2,start_time=2026-01-01T00:00:00Z,end_time=2026-02-01T00:00:00Z'
);
```

SWCS compaction：

```sql
ADMIN COMPACT_TABLE(
    'monitor',
    'strict_window',
    'window=3600,start_time=2026-01-01T00:00:00Z,end_time=2026-02-01T00:00:00Z'
);
```

时间范围遵循以下规则和行为：

- `start_time` 和 `end_time` 必须同时指定，并且 `start_time` 必须早于 `end_time`。
- 时间范围是左闭右开的 `[start_time, end_time)`。它用于选择与该范围重叠的 compaction 窗口，而不是过滤单独的数据行。
- 带有明确时区或 UTC 偏移量的时间戳使用指定的时区；未指定时区的时间戳使用当前查询会话的时区。
- 常规 compaction 保留已有的 TWCS 触发规则，并且只考虑与该范围重叠的候选窗口。指定时间范围不会强制对不满足触发条件的窗口执行 compaction。
- SWCS 仍会强制执行 compaction。如果选中窗口中的 SST 文件还跨越其他窗口，GreptimeDB 会递归包含这些依赖窗口。因此，实际参与 compaction 的窗口可能超出请求的时间范围；这可以确保共享输入 SST 文件中的所有数据行都被保留。

下图展示了一次 SWCS compaction 的过程：

在图 A 中，有 3 个重叠的 SST 文件，分别是 `[0, 3]`（也就是包含 0、1、2、3 的时间戳）、`[3, 8]` 和 `[8, 10]`。
严格窗口 compaction 策略会将覆盖了窗口 0、4、8 的文件 `[3, 8]` 分别分配给 3 个窗口，从而分别和 `[0, 3]` 以及 `[8, 10]` 合并。
图 B 给出了最终的 compaction 结果，分别有 3 个文件： `[0, 3]`、`[4, 7]` 和 `[8, 10]`，它们彼此互相不重叠。

![合并前，文件 [3,8] 跨越窗口 0、4 和 8；合并后，文件 [0,3]、[4,7] 和 [8,10] 各自位于一个窗口内。](/compaction-swcs.zh.svg)

<AnchorAlias id="查看和取消压缩任务" />

## 查看和取消 compaction 任务

查询 [`information_schema.compaction_tasks`](/reference/sql/information-schema/compaction-tasks.md) 可以查看当前 compaction 任务的状态、阶段和参数。使用查询结果中的 `region_id` 和 `task_id`，可通过 `ADMIN CANCEL_REGION_COMPACTION(region_id, task_id)` 请求取消指定任务。取消条件和返回值请参阅该系统表的参考文档。

查询 [`information_schema.compaction_progress`](/reference/sql/information-schema/compaction-progress.md) 可以查看每个时间窗口内有多少数据已合并到 level 1。
