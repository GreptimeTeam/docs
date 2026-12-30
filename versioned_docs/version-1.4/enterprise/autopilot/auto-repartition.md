---
keywords: [Auto Repartition, Autopilot, Repartition, Region, large Region, object storage, GC]
description: Introduces GreptimeDB Enterprise Auto Repartition and how to configure it to automatically split large Regions.
---

# Auto Repartition

Auto Repartition is an Autopilot strategy that automatically splits large Regions into smaller Regions. When a table has a large Region that may become a performance bottleneck, Auto Repartition uses the distribution of values in the partition column to select new boundaries and submits a Repartition action.

The split Regions can then be scheduled across multiple Datanodes to distribute potential bottlenecks. Auto Repartition reduces the operational cost of manually identifying large Regions and running Repartition. For manual Repartition, see [Repartition](/user-guide/deployments-administration/manage-data/repartition.md).

## Prerequisites

:::warning WARNING
Auto Repartition depends on GreptimeDB Repartition. It is only available in distributed clusters and requires:

- [Shared object storage](/user-guide/deployments-administration/configuration/storage.md), such as AWS S3.
- [GC](/user-guide/deployments-administration/manage-data/gc.md) enabled on Metasrv and all Datanodes.

Otherwise, Repartition cannot be executed.

Auto Repartition applies to the whole cluster. Do not configure `plugins.auto_repartition` on a production cluster that uses the [object store WAL](/enterprise/deployments-administration/object-store-wal.md#preview-limitations). Acknowledged writes can be lost or replaced by older values.
:::

Object storage stores Region files. GC reclaims old files after their references are released, which prevents files still in use from being deleted during Repartition.

## When to use Auto Repartition

Auto Repartition is useful in the following scenarios:

- Some large Regions may become performance bottlenecks.
- The original partition rule no longer matches the current data distribution.
- You want to split large Regions into smaller Regions and distribute potential bottlenecks through later scheduling.
- You want to reduce the operational cost of manually identifying large Regions and running Repartition.

## Use a KLL sketch index to select split points

We recommend a KLL sketch index when `repartition.column.hint` names the indexed column. Before switching the cluster to sketch mode, check which tables rely on automatic splits. For example, a table created with `PARTITION ON COLUMNS (host)` lacks the column hint required by sketch selection, even if `host` has a KLL index. You cannot add the hint once the table has partition metadata. Keep the default SQL sampling mode if these tables need automatic splits.

Sketch and SQL sampling use the same write-load checks. Metasrv first checks the load history of each Region in the table. By default, each Region needs at least three samples (`min_samples`) with a coefficient of variation no greater than 0.2 (`max_region_history_cv`). If any Region fails this check, Metasrv skips the entire table for that cycle. Once the table passes, Metasrv considers splitting Regions whose write load is at least 1.8 times the target per-Region load (`split_trigger_ratio`). Shortening the sketch window does not change these thresholds.

For an eligible Region, Metasrv reads the index for a completed event-time window to propose split points, then checks how the same split points divide rows in earlier windows. If a required window is unavailable or the split would be unbalanced, Metasrv skips the candidate for that scheduling cycle.

Set `distribution_source = "sketch"` in the Metasrv configuration as shown below. This setting applies to the cluster. The default, `"sampling"`, uses SQL sampling and does not require a sketch index. In sketch mode, tables without a usable KLL index do not fall back to SQL sampling.

By default, the planner uses one proposal window and the two preceding windows. The proposal window must have ended at least five minutes ago. For a new table receiving data from a window boundary, the earliest split is after 20 minutes with the default five-minute index window, or eight minutes with a one-minute window. The SSTs in all three windows must have KLL coverage, and the Region must meet the write-load and stability conditions. Compaction and supported bulk ingestion paths build the index. A regular flush does not. Enabling KLL and running `ADMIN BUILD_INDEX` does not add it to older SSTs that lack it. Shorter windows capture a shorter period of traffic, so a brief change in the distribution can affect the decision.

## Auto Repartition for unpartitioned tables

Auto Repartition can also work with unpartitioned tables when a repartition column hint is specified. For an unpartitioned table, GreptimeDB Enterprise does not infer partition columns automatically. The following statement creates a KLL index on `host` and selects it as the repartition column. This example uses one-minute sketch windows:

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

For an existing unpartitioned table, use separate statements to configure the window, the index, and the column hint:

```sql
ALTER TABLE sensor_readings SET 'index.sketch.time_window'='1m';
ALTER TABLE sensor_readings MODIFY COLUMN host SET KLL INDEX;
ALTER TABLE sensor_readings SET 'repartition.column.hint'='host';
```

By default, Metasrv divides the table’s write load by the number of active Datanodes to get the target load per Region. Set `repartition.partition.num.hint` to a positive `u32` to use that number as the divisor. The table can grow beyond this number of partitions. To remove either hint:

```sql
ALTER TABLE sensor_readings UNSET 'repartition.column.hint';
ALTER TABLE sensor_readings UNSET 'repartition.partition.num.hint';
```

The hints only record metadata for future Auto Repartition planning. They do not trigger Repartition immediately. After the table meets the Auto Repartition trigger conditions, GreptimeDB Enterprise can use the hinted column to generate partition boundaries and submit a Repartition action.

Specify one column for Auto Repartition. SQL accepts a comma-separated list of distinct column names, but the Enterprise planner skips unpartitioned tables with multi-column hints for both SQL sampling and sketch selection.

The following restrictions apply when setting the hint:

- Each column must exist in the table and cannot be the time index.
- The table must have no partition metadata.
- When using `ALTER TABLE`, repartition hints can be set or unset together, but separately from other table options.

## Limitations

To use Auto Repartition on a Metric Engine physical table, set [`metric_table_partitions = '1'`](/reference/sql/create.md#create-a-physical-table-with-metric-engine) when you create the table. By default, these tables have 16 hash partitions, which Auto Repartition does not split.

Tables created with `PARTITION ON COLUMNS` can use SQL sampling. Sketch selection requires a column hint, which can only be set before the table has partition metadata.

For more information about table partitioning and Repartition, see [Table Sharding](/user-guide/deployments-administration/manage-data/table-sharding.md) and [Repartition](/user-guide/deployments-administration/manage-data/repartition.md).

## Configuration

Auto Repartition depends on the Autopilot runtime and cluster statistics. The following example includes both shared configuration and Auto Repartition configuration:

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

In this example:

- `plugins.autopilot` controls the Autopilot scheduling interval.
- `plugins.cluster_stat` controls sampling and smoothing for Datanode and Region write statistics.
- `plugins.auto_repartition` controls large Region split trigger conditions, split size, and submission limits.

For details about shared configuration, see [Autopilot configuration](./overview.md#configuration).

## Core options

| Option | Default | Description |
| --- | --- | --- |
| `distribution_source` | `"sampling"` | Source used to select split points. Use `"sketch"` when the column named by `repartition.column.hint` has a KLL index. |
| `split_trigger_ratio` | `1.8` | The load ratio required before a Region is considered for splitting. For example, the default value `1.8` means split planning starts only when a Region reaches at least 1.8 times the target per-Region write load. |
| `max_split_parts` | `3` | The maximum number of child Regions a single Region can be split into. |
| `table_repartition_cooldown_period` | `"60s"` | The table-level Repartition cooldown period. After a Repartition request is submitted successfully, the same table will not submit another Repartition request during this period. |
| `max_actions_per_tick` | `4` | The maximum number of Repartition actions submitted in one scheduling cycle. |
| `max_actions_per_table_per_tick` | `2` | The maximum number of Repartition actions submitted for one table in one scheduling cycle. |

## Advanced options

The following options usually do not need to be changed. Adjust them only when you understand the table distribution and split-point selection behavior.

| Option | Default | Description |
| --- | --- | --- |
| `sketch.history_windows` | `2` | Number of consecutive historical windows used to validate split points. Set to 0 to skip historical validation. |
| `sketch.min_window_age` | `"5m"` | Minimum time since a window ended before it can be used to propose split points. |
| `sketch.max_lookback` | `"24h"` | Maximum span of the historical validation windows. The number of historical windows multiplied by the window width must fit within this duration. |
| `sketch.max_read_bytes` | `"64MiB"` | Read budget for sketch metadata and data per Region and window, including cache hits. |
| `sampling_budget` | `"10MB"` | For SQL sampling, the maximum amount of data sampled when computing split points for one Region. A larger budget may improve split-point quality but increases planning cost. |
| `split_segment_min_ratio` | `0.7` | The minimum allowed segment-size ratio when validating a split recommendation. |
| `split_segment_max_ratio` | `1.3` | The maximum allowed segment-size ratio when validating a split recommendation. |
| `min_samples` | `3` | The minimum number of historical samples required to evaluate Region write stability. |
| `max_region_history_cv` | `0.2` | The maximum coefficient of variation allowed for Region write history. Regions above this value are considered unstable. |
