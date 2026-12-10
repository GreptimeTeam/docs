---
keywords: [Auto Repartition, Autopilot, Repartition, Region, large Region, object storage, GC]
description: Introduces GreptimeDB Enterprise Auto Repartition and how to configure it to automatically split large Regions.
---

# Auto Repartition

Auto Repartition is an Autopilot strategy that automatically splits large Regions into smaller Regions. When a table has a large Region that may become a performance bottleneck, Auto Repartition uses the distribution of values in the partition column to select new boundaries, and submits a Repartition action.

The split Regions can then be scheduled across multiple Datanodes to distribute potential bottlenecks. Auto Repartition reduces the operational cost of manually identifying large Regions and running Repartition. For manual Repartition, see [Repartition](/user-guide/deployments-administration/manage-data/repartition.md).

## Prerequisites

:::warning WARNING
Auto Repartition depends on GreptimeDB Repartition. It is only available in distributed clusters and requires:

- [Shared object storage](/user-guide/deployments-administration/configuration.md#storage-options), such as AWS S3.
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

We recommend using a KLL sketch index when you can index the repartition column. Metasrv reads the index for a completed event-time window to propose split points, then checks how the same split points divide rows in earlier windows. If a required window is unavailable or the split would be unbalanced, Metasrv skips the candidate for that scheduling cycle.

Set `distribution_source = "sketch"` in the Metasrv configuration as shown below. This setting applies to the cluster. The default, `"sampling"`, uses SQL sampling and does not require a sketch index. In sketch mode, tables without a usable KLL index do not fall back to SQL sampling.

For example, to split an unpartitioned Metric Engine physical table by logical table ID, run the following statements on the physical table. Replace `greptime_physical` with your physical table name:

```sql
ALTER TABLE greptime_physical MODIFY COLUMN __table_id SET KLL INDEX;
ALTER TABLE greptime_physical SET
  'repartition.column.hint' = '__table_id',
  'repartition.partition.num.hint' = '2';
```

Each logical table has one `__table_id`. A split on this column can distribute different logical tables across Regions. All rows of a single logical table stay in the same Region.

The default sketch window is five minutes. To use one-minute windows, set the table option before ingesting the data you want to use for split planning:

```sql
ALTER TABLE greptime_physical SET 'index.sketch.time_window' = '1m';
```

By default, the planner uses one proposal window and the two preceding windows. The proposal window must have ended at least five minutes ago. For a new table receiving data from a window boundary, this requires 20 minutes of elapsed time with five-minute windows, or eight minutes with one-minute windows. The index must also be available in SST files and the Region must meet the write-load and stability conditions. Shorter windows capture a shorter period of traffic, so a brief change in the distribution can affect the decision.

## Auto Repartition for unpartitioned tables

Auto Repartition can also work with unpartitioned tables when a repartition column hint is specified. For an unpartitioned table, GreptimeDB Enterprise does not infer partition columns automatically. You can specify the preferred column and a target partition count for future Auto Repartition planning when creating the table:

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

You can also set or update the hint later by using `ALTER TABLE`:

```sql
ALTER TABLE sensor_readings SET 'repartition.column.hint'='host';
```

The target partition count must be a positive integer within the `u32` range. To remove either hint:

```sql
ALTER TABLE sensor_readings UNSET 'repartition.column.hint';
ALTER TABLE sensor_readings UNSET 'repartition.partition.num.hint';
```

The hints only record metadata for future Auto Repartition planning. They do not trigger Repartition immediately. After the table meets the Auto Repartition trigger conditions, GreptimeDB Enterprise can use the hinted column to generate partition boundaries and submit a Repartition action.

The repartition column hint has the following restrictions:

- It must specify exactly one column.
- The specified column must exist in the table.
- The specified column cannot be the time index column.
- It can only be set on a table without partition metadata.
- When using `ALTER TABLE`, repartition hints can be set or unset together, but separately from other table options.

## Limitations

Auto Repartition works for partitioned tables and unpartitioned tables with `repartition.column.hint`. For unpartitioned tables, GreptimeDB Enterprise does not infer partition columns automatically.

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
```

In this example:

- `plugins.autopilot` controls the Autopilot scheduling interval.
- `plugins.cluster_stat` controls sampling and smoothing for Datanode and Region write statistics.
- `plugins.auto_repartition` controls large Region split trigger conditions, split size, and submission limits.

For details about shared configuration, see [Autopilot configuration](./overview.md#configuration).

## Core options

| Option | Default | Description |
| --- | --- | --- |
| `distribution_source` | `"sampling"` | Source used to select split points. Set to `"sketch"` to use the recommended KLL index on the repartition column. |
| `split_trigger_ratio` | `1.8` | The load ratio required before a Region is considered for splitting. For example, the default value `1.8` means split planning starts only when a Region reaches more than 1.8 times the target per-Region write load. |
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
| `sampling_budget` | `"10MB"` | For SQL sampling, the maximum amount of data sampled when computing split points for one Region. A larger budget may improve split-point quality but increases planning cost. |
| `split_segment_min_ratio` | `0.7` | The minimum allowed segment-size ratio when validating a split recommendation. |
| `split_segment_max_ratio` | `1.3` | The maximum allowed segment-size ratio when validating a split recommendation. |
| `min_samples` | `3` | The minimum number of historical samples required to evaluate Region write stability. |
| `max_region_history_cv` | `0.2` | The maximum coefficient of variation allowed for Region write history. Regions above this value are considered unstable. |

## Verify a split

In the Grafana cluster dashboard, use **Auto Repartition Actions** to see submitted actions and **Auto Repartition Gate Stops** to see why a split was skipped. To check sketch reads, run the following PromQL query against the self-monitoring data source.

```promql
sum by (query, result) (greptime_auto_repartition_sketch_reads_total)
```

`quantiles` counts reads used to propose split points, and `ranks` counts reads used to validate them. If the gate reports `history_unavailable`, check whether the preceding windows have usable indexes. To confirm the actual boundaries for a table, query the application cluster:

```sql
SELECT greptime_partition_id, partition_description
FROM information_schema.partitions
WHERE table_schema = 'public' AND table_name = 'greptime_physical'
ORDER BY partition_ordinal_position;
```
