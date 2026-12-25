---
keywords: [Auto Repartition, Autopilot, Repartition, Region, large Region, object storage, GC]
description: Introduces GreptimeDB Enterprise Auto Repartition and how to configure it to automatically split large Regions.
---

# Auto Repartition

## When to use Auto Repartition

Use Auto Repartition when writes concentrate on a few Regions and you want GreptimeDB Enterprise to split them as the workload changes. To choose the boundaries yourself, use [Repartition](/user-guide/deployments-administration/manage-data/repartition.md).

For new tables, we recommend sketch mode. It uses a KLL index to find split points from the distribution of values in a column. For example, a table that receives writes from many hosts can split by `host`.

## Prerequisites

:::warning WARNING
Auto Repartition depends on GreptimeDB Repartition. It is only available in distributed clusters and requires:

- [Shared object storage](/user-guide/deployments-administration/configuration.md#storage-options), such as AWS S3.
- [GC](/user-guide/deployments-administration/manage-data/gc.md) enabled on Metasrv and all Datanodes.

Auto Repartition applies to the whole cluster. Do not configure `plugins.auto_repartition` on a production cluster that uses the [object store WAL](/enterprise/deployments-administration/object-store-wal.md#preview-limitations). Acknowledged writes can be lost or replaced by older values.
:::

## Quick start

### Enable sketch mode

Add the following sections to your Metasrv configuration. If you already use Autopilot, update the existing sections. `distribution_source` applies to the entire cluster. Before switching an existing cluster to sketch mode, check the [limitations](#limitations).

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

### Use a KLL sketch index to select split points

Run the following statement in the `public` database. The column hint selects `host` as the split column. The KLL index tracks the distribution of host names.

This example assumes at least two active Datanodes. If your distributed test cluster has only one active Datanode, add `'repartition.partition.num.hint'='2'` to the `WITH` clause. Otherwise, the initial Region’s write load equals the target and cannot reach the default split threshold of 1.8 times the target.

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

### Verify a split

Write data for multiple hosts. Setting a hint does not trigger a split. Auto Repartition needs sustained write load and enough KLL data to find a balanced split.

Run this query before and after the workload to compare the [partition rules](/reference/sql/information-schema/partitions.md):

```sql
SELECT partition_ordinal_position, partition_expression, partition_description
FROM information_schema.partitions
WHERE table_schema = 'public' AND table_name = 'sensor_readings'
ORDER BY partition_ordinal_position;
```

After a split, you should see more partitions. The `partition_description` column shows the new boundaries on `host`. To see who requested the split, query the last hour of [Region events](/user-guide/deployments-administration/monitoring/events/region-events.md). An automatic request has `reason` set to `auto_repartition` in the submitted event. A submission alone does not confirm completion.

GreptimeDB creates `greptime_private.events` when it first writes an event. If the table is missing just after startup, wait for the first event to be recorded and retry.

```sql
SELECT timestamp, procedure_id, json_get_string(event_context, 'reason') AS reason
FROM greptime_private.events
WHERE type = 'repartition'
  AND schema_name = 'public' AND table_name = 'sensor_readings'
  AND timestamp >= now() - INTERVAL '1' hour
  AND json_path_match(procedure_trigger, '$.type == "Submitted"')
ORDER BY timestamp DESC;
```

## Configure tables

### Auto Repartition for unpartitioned tables

For an existing unpartitioned table, choose a primary key column with many distinct values. Add a KLL index if it does not already have one, then set the hint in a separate statement. Skip this step for the table in the quick start and for Narthex physical tables.

```sql
ALTER TABLE sensor_readings MODIFY COLUMN host SET KLL INDEX;
ALTER TABLE sensor_readings SET 'repartition.column.hint'='host';
```

To use shorter sketch windows, set `index.sketch.time_window` separately, for example, `ALTER TABLE sensor_readings SET 'index.sketch.time_window'='1m';`. The default is five minutes.

### Metric Engine tables

Configure the physical table shared by the metrics. By default, GreptimeDB creates physical tables with 16 hash partitions, which Auto Repartition cannot split. To use Auto Repartition, set `metric_table_partitions = '1'` when you create the physical table.

For an unpartitioned Parquet physical table, follow the same steps as for an unpartitioned table above. Parquet physical tables do not get KLL indexes on the internal columns by default.

#### Auto Repartition for Narthex physical tables

Narthex is an experimental storage format for Metric Engine physical tables. New Narthex tables need no column hint or additional index configuration with the default settings.

After you create a Narthex physical table with `metric_table_partitions = '1'`, leave it unpartitioned or [partition it by ranges of `__table_id`](/user-guide/deployments-administration/manage-data/table-sharding.md#partition-a-narthex-physical-table).

GreptimeDB Enterprise first splits a Narthex physical table by logical table ID (`__table_id`). Once a partition rule limits a Region to one logical table, Auto Repartition can split the Region by time series ID (`__tsid`) if the partition columns include `__tsid`. You cannot set `repartition.column.hint` on a Narthex physical table. Auto Repartition ignores any column hint set before the upgrade. You can still use `repartition.partition.num.hint` to adjust the target load per Region.

GreptimeDB Enterprise creates KLL indexes on both internal columns by default. To disable this behavior for new Narthex physical tables, set `GREPTIME_DISABLE_METRIC_INTERNAL_KLL=true` on every Metasrv instance before startup. This setting leaves existing tables and indexes unchanged.

For existing Narthex tables, check that both internal columns have KLL indexes before using sketch mode.

### Split by multiple columns

Specify distinct primary key columns in the order you want to split them. In sketch mode, create a KLL index on each column.

For example, suppose the unpartitioned table `metrics` has the primary key `(host, instance)`. Set the column hint as follows:

```sql
ALTER TABLE metrics SET 'repartition.column.hint'='host,instance';
```

Auto Repartition starts with `host`. Consider a Region with the rule `host >= 'a' AND host < 'b'`. If the data shows that both partitions would contain rows and meet the balance requirements, Auto Repartition can split the Region into:

- `host = 'a'`
- `host > 'a' AND host < 'b'`

A later split of the first Region can use `instance`, for example, `host = 'a' AND instance < 'm'` and `host = 'a' AND instance >= 'm'`. If every sample in the original Region has the same `host` value of `'a'`, Auto Repartition skips the split to avoid creating an empty partition.

### Adjust the target write load

By default, Metasrv divides the table’s write load by the number of active Datanodes to get the target load per Region. Set `repartition.partition.num.hint` to a positive `u32` to use that number as the divisor. The table can grow beyond this number of partitions.

## Limitations

- Auto Repartition cannot split hash partitions, including those created by `metric_table_partitions`.
- Except for Narthex physical tables, sketch mode requires a column hint. You cannot add one after a table has partition metadata.
- If an existing table uses direct range rules without a hint, SQL sampling is an alternative. Set `distribution_source = "sampling"` on Metasrv to use it cluster-wide. Sketch mode never falls back to sampling.

## Troubleshooting

If a Region has not split, check the table configuration above, then check these conditions in order. The values below are the defaults.

1. **Is the write load high and stable enough?** Each Region in the table needs at least three samples with a coefficient of variation of at most 0.2. A Region becomes a candidate when its write load reaches 1.8 times the target per Region.
2. **Does the KLL index cover enough data?** Sketch mode needs a window that ended at least five minutes ago and the two preceding windows. If any window lacks coverage, the Region is skipped for that cycle.
3. **Can the split distribute the writes?** If all rows have the same split key, no boundary can divide them into two nonempty partitions.
4. **Did the table just split?** After a successful submission, Auto Repartition waits 60 seconds before submitting another request for the same table.

## Configuration

Set these options under `[plugins.auto_repartition]` on Metasrv. See [Autopilot configuration](./overview.md#configuration) for the shared settings.

### Core options

| Option | Default | Description |
| --- | --- | --- |
| `distribution_source` | `"sampling"` | Source used to select split points. We recommend `"sketch"` for new tables. Set it explicitly to override the SQL sampling default. |
| `split_trigger_ratio` | `1.8` | The load ratio required before a Region is considered for splitting. For example, the default value `1.8` means split planning starts only when a Region reaches at least 1.8 times the target per-Region write load. |
| `max_split_parts` | `3` | The maximum number of child Regions a single Region can be split into. |
| `table_repartition_cooldown_period` | `"60s"` | The table-level Repartition cooldown period. After a Repartition request is submitted successfully, the same table will not submit another Repartition request during this period. |
| `max_actions_per_tick` | `4` | The maximum number of Repartition actions submitted in one scheduling cycle. |
| `max_actions_per_table_per_tick` | `2` | The maximum number of Repartition actions submitted for one table in one scheduling cycle. |

### Advanced options

The following options usually do not need to be changed. Adjust them only when you understand the table distribution and split-point selection behavior.

| Option | Default | Description |
| --- | --- | --- |
| `sketch.history_windows` | `2` | Number of consecutive historical windows used to validate split points. Set to 0 to skip historical validation. |
| `sketch.min_window_age` | `"5m"` | Minimum time since a window ended before it can be used to propose split points. |
| `sketch.max_lookback` | `"24h"` | Maximum span of the historical validation windows. The number of historical windows multiplied by the window width must fit within this duration. |
| `sketch.search_progress_ttl` | `"0s"` | How long to keep progress on an idle search for split points across multiple columns. With `"0s"`, progress is kept until the cache evicts it. |
| `sketch.search_timeout` | Datanode RPC timeout | Time limit for searching for split points across multiple columns in one table during each Autopilot tick. If set, the duration must be positive. |
| `sampling_budget` | `"10MB"` | For SQL sampling, the maximum amount of data sampled when computing split points for one Region. A larger budget may improve split-point quality but increases planning cost. |
| `split_segment_min_ratio` | `0.7` | The minimum allowed segment-size ratio when validating a split recommendation. |
| `split_segment_max_ratio` | `1.3` | The maximum allowed segment-size ratio when validating a split recommendation. |
| `min_samples` | `3` | The minimum number of historical samples required to evaluate Region write stability. |
| `max_region_history_cv` | `0.2` | The maximum coefficient of variation allowed for Region write history. Regions above this value are considered unstable. |
