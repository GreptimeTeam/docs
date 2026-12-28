---
keywords: [Autopilot, Region Balancer, Auto Repartition, Region, Datanode, load balancing, repartition]
description: Overview of GreptimeDB Enterprise Autopilot, including Region Balancer, Auto Repartition, and shared configuration.
---

# Overview

Autopilot is a GreptimeDB Enterprise capability that automatically optimizes cluster load and data distribution. It runs in Metasrv, continuously collects write throughput and query CPU time statistics from Datanodes and Regions, and submits scheduling actions when the configured conditions are met. This reduces the operational cost of identifying hotspots and manually adjusting the cluster.

Autopilot currently includes the following capabilities:

- **Region Balancer**: Automatically migrates hot Regions to balance write load and read query CPU load across Datanodes.
- **Auto Repartition**: Automatically splits large Regions into smaller Regions to prevent a single large Region from becoming a performance bottleneck. The split Regions can then be scheduled across multiple Datanodes to distribute potential bottlenecks.

<AnchorAlias id="how-it-works" />

## When to use Autopilot

Autopilot is useful in the following scenarios:

- Some Datanodes have write load or read query CPU load that remains significantly higher than others.
- Some large Regions may become performance bottlenecks.
- You want to reduce the operational cost of manually identifying load bottlenecks and running Region Migration or Repartition.

## Limitations

Different Autopilot strategies have their own limitations:

- Region Balancer requires the number of schedulable Regions to be greater than the number of active Datanodes. Otherwise, moving Regions cannot make the load evenly distributed across Datanodes.
- Auto Repartition requires a distributed cluster with shared object storage and GC enabled. See [Auto Repartition](./auto-repartition.md) to prepare your tables and verify a split.

## Configuration

Autopilot configuration includes shared configuration and strategy-specific configuration:

- `plugins.autopilot`: Configures the Autopilot runtime.
- `plugins.cluster_stat`: Configures sampling and smoothing for Datanode and Region write throughput and query CPU time statistics.
- `plugins.region_balancer`: Enables and configures Region Balancer.
- `plugins.auto_repartition`: Enables and configures Auto Repartition.

The following example enables both Region Balancer and Auto Repartition:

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
[plugins.region_balancer]
acceptable_load_ratio = 0.12
min_load_threshold = "4MB"
region_migration_cooldown_period = "1h"
write_window_stability_threshold = 2

[[plugins]]
[plugins.auto_repartition]
distribution_source = "sketch"
split_trigger_ratio = 1.8
max_split_parts = 3
table_repartition_cooldown_period = "60s"
max_actions_per_tick = 4
max_actions_per_table_per_tick = 2
```

If you only need one strategy, configure only `plugins.region_balancer` or `plugins.auto_repartition`.

## Autopilot runtime configuration

| Option | Default | Description |
| --- | --- | --- |
| `tick_interval` | `"45s"` | The interval of Autopilot scheduling cycles. A shorter interval reacts faster to load changes but may increase scheduling overhead. |
| `write_load_basis` | `"memtable"` | Byte basis used by Region Balancer and Auto Repartition to estimate Region write load. `"memtable"` uses changes in memtable size. `"sst"` uses the size of compressed data files from completed flushes and direct ingestion into the Region. |

Switch to `"sst"` only after all Datanodes have been upgraded to a version that reports the per-Region byte counter. During a rolling upgrade, Regions on older Datanodes can appear idle.

Update the existing plugin sections in the example above. Start with five minutes and adjust the window so that it usually includes at least one completed flush for flush-based workloads.

```toml
[[plugins]]
[plugins.autopilot]
write_load_basis = "sst"

[[plugins]]
[plugins.cluster_stat]
sampling_window = "5m"
```

A window in which no flush or direct ingestion completes counts as zero load, even if writes are buffered in memory. Use a window of at least one minute. Longer windows slow the response to changes in query CPU load.

Each SST window adds one write sample per Region. By default, Region Balancer (`min_write_samples`) and Auto Repartition (`min_samples`) each require three samples to evaluate write stability. With a `5m` window, collecting them takes at least 15 minutes after Metasrv starts or the leader changes. A Datanode restart resets the history for its Regions.

Recalibrate Region Balancer thresholds in compressed bytes per second. Before switching, use `rate(greptime_mito_flush_bytes_total[5m])` per Datanode as a starting point for `min_load_threshold` if most writes go through flushes. This metric excludes direct ingestion and aggregates all Regions on the Datanode. Tune `region_min_load_threshold` separately based on the write rate of individual Regions.

## Cluster statistics configuration

| Option | Default | Description |
| --- | --- | --- |
| `sampling_window` | `"45s"` | The duration of each statistics window. A larger window smooths short-term fluctuations but reacts more slowly. |
| `max_history_windows` | `5` | The number of historical statistics windows to keep. Region Balancer and Auto Repartition use historical windows to determine whether load is stable. |
| `ewma_alpha` | `0.2` | The EWMA smoothing factor. A larger value gives more weight to recent observations. A smaller value makes the statistics smoother. |

## Next steps

- To automatically balance write load and read query CPU load across Datanodes, see [Region Balancer](./region-balancer.md).
- To automatically split large Regions, see [Auto Repartition](./auto-repartition.md).
