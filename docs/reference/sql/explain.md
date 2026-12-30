---
keywords: [SQL EXPLAIN, SQL execution plan, SQL ANALYZE, SQL query optimization, SQL examples]
description: Inspect a query plan with EXPLAIN and compare estimated and actual row counts for each operator with EXPLAIN ANALYZE.
---

# EXPLAIN

`EXPLAIN` shows the query plan without running the query. `EXPLAIN ANALYZE` runs the query and reports execution time and output rows for individual operators.

## Syntax

```sql no-run
EXPLAIN [ANALYZE] [VERBOSE] [FORMAT format] SELECT ...
```

`VERBOSE` adds plan details. The available formats depend on whether you use `ANALYZE`.

- `EXPLAIN` supports `FORMAT TREE` for a tree view of the physical plan and `FORMAT GRAPHVIZ` for DOT output. It does not support `FORMAT JSON` or combining `VERBOSE` with `FORMAT`.
- `EXPLAIN ANALYZE` supports `FORMAT TEXT` (the default) and `FORMAT JSON`. You can combine either format with `VERBOSE`.

You cannot nest `EXPLAIN` or `EXPLAIN ANALYZE` inside another `EXPLAIN` statement.

```sql
EXPLAIN FORMAT TREE SELECT * FROM monitor;
EXPLAIN ANALYZE FORMAT JSON SELECT * FROM monitor;
```

## Examples

### Inspect the query plan

```sql
EXPLAIN SELECT * FROM monitor WHERE host = 'host1';
```

The examples below use abbreviated MySQL vertical output (`\G`).

```text
*************************** 1. row ***************************
plan_type: logical_plan
     plan: MergeScan [is_placeholder=false, remote_input=[...]]
*************************** 2. row ***************************
plan_type: physical_plan
     plan: CooperativeExec
             MergeScanExec: peers=[4612794875904(1074, 0), ]
```

The `plan_type` column identifies the logical or physical plan. In the `plan` column, `MergeScan` combines results from multiple Regions. The `peers` array in `MergeScanExec` lists the Regions to scan.

### Inspect runtime metrics

```sql
EXPLAIN ANALYZE SELECT * FROM monitor WHERE host = 'host1';
```

In this example, two rows match the filter.

```text
*************************** 1. row ***************************
stage: 0
 node: 0
 plan:  CooperativeExec metrics=[]
          MergeScanExec: peers=[...] metrics=[output_rows: 2, ...]

*************************** 2. row ***************************
stage: 1
 node: 0
 plan:  CooperativeExec metrics=[]
          SeqScan: region=4612794875904(1074, 0), ... metrics=[output_rows: 2, ...]

*************************** 3. row ***************************
stage: NULL
 node: NULL
 plan: Total rows: 2
```

In stage 1, `SeqScan` reads one Region. Stage 0 merges the results. `Total rows` counts the rows returned by the query. The full scan output also shows an unbounded `time_range` because the query has no time predicate.

Use `VERBOSE` to see per-partition scan metrics and operators with missing estimates.

```sql
EXPLAIN ANALYZE VERBOSE SELECT * FROM monitor WHERE host = 'host1';
```

Here the planner had no row estimate for the remote scan. The operator still returned two rows.

```text
MergeScanExec: ... metrics=[output_rows: 2, ..., estimated_rows: Absent, ]
```

### Compare estimated and actual rows

To inspect estimates before execution, enable planner statistics with `SET datafusion.explain.show_statistics = true;`. Run `EXPLAIN` on the same MySQL or PostgreSQL connection.

```sql
EXPLAIN SELECT * FROM monitor WHERE host = 'host1' LIMIT 10;
```

In the physical plan, look for `Rows` in the operator's `statistics` block. In this example, `MergeScanExec` scans one Region and shows `statistics=[Rows=Inexact(10), ...]`. Without the limit, the same scan shows `Rows=Absent`.

For `MergeScanExec`, the pushed-down limit gives an upper bound of 10 rows per Region. If the scan covers two Regions, this operator can report `Inexact(20)` even though the query returns at most 10 rows.

Use `SHOW VARIABLES datafusion.explain.show_statistics;` to check the setting and `SET datafusion.explain.show_statistics = false;` to restore the default.

`EXPLAIN ANALYZE` reports estimates independently of this setting. It captures each operator's estimate before execution. Compare `estimated_rows` with `output_rows` on the same operator.

```sql
EXPLAIN ANALYZE SELECT * FROM monitor WHERE host = 'host1' LIMIT 10;
```

Only 2 rows match the filter, so `output_rows` is 2. Because the upper bound comes from `LIMIT`, the gap between 10 and 2 does not measure how accurately the planner estimated filter selectivity.

```text
MergeScanExec: ... metrics=[output_rows: 2, ..., estimated_rows: Inexact(10), ]
```

With `FORMAT JSON`, the `plan` column contains a JSON tree for each stage and node. Look for `estimated_rows` next to `output_rows` on the operator, outside the `metrics` object.

```sql
EXPLAIN ANALYZE VERBOSE FORMAT JSON SELECT * FROM monitor WHERE host = 'host1' LIMIT 10;
```

| Text | JSON `estimated_rows` | Meaning |
| --- | --- | --- |
| `Exact(0)` | `{"rows":0,"precision":"exact"}` | The planner knows the exact row count, for example zero for `WHERE false`. |
| `Inexact(10)` | `{"rows":10,"precision":"inexact"}` | The row count is an estimate. For `MergeScanExec` in this example, 10 is an upper bound. |
| `Absent` | `{"rows":null,"precision":"absent"}` | The planner has no row count for this operator. |

By default, `EXPLAIN ANALYZE` omits unavailable estimates. `VERBOSE` makes them explicit in JSON and on text lines with runtime metrics.

Default text output also hides known estimates on operators without runtime metrics. For example, `WHERE false` produces `EmptyExec metrics=[]`. Use `VERBOSE` or `FORMAT JSON` to see its `Exact(0)` estimate.

For operators without runtime metrics, such as `CooperativeExec` above, JSON `output_rows` defaults to `0`. Use `Total rows` for the query's result count.

## Scanner Metrics

Scanner nodes (`SeqScan`, `SeriesScan`, and `UnorderedScan`) print metrics that show how much data was read and where the time went. Start with these fields:

| Field | Mode | Meaning |
| --- | --- | --- |
| `output_rows` | All | Rows returned by the scanner. |
| `scan_cost`, `build_reader_cost`, `build_parts_cost` | All | Time spent scanning, building readers, and building SST file ranges. |
| `file_summary` | All | SST files in the scan input, with their total rows and bytes. |
| `max_part_range` | All | The partition range that covers the most SST files. |
| `rg_total`, `rg_*_filtered` | Verbose | Row groups considered, and row groups removed by min-max pruning and each index. |
| `fetch_metrics` | Verbose | Page cache hits, and reads from the write cache and object store. |

[Scan Metrics](/contributor-guide/datanode/scan-metrics.md) in the contributor guide describes every field:

- <AnchorAlias id="output-layout" />[Output Layout](/contributor-guide/datanode/scan-metrics.md#output-layout)
- <AnchorAlias id="aggregate-metrics" />[Aggregate Metrics](/contributor-guide/datanode/scan-metrics.md#aggregate-metrics)
- <AnchorAlias id="scanner-display-fields" />[Scanner Display Fields](/contributor-guide/datanode/scan-metrics.md#scanner-display-fields)
- <AnchorAlias id="per-partition-metrics" /><AnchorAlias id="timing-and-output" /><AnchorAlias id="ranges-and-sst" /><AnchorAlias id="filters-and-pruning" /><AnchorAlias id="index-result-caches" /><AnchorAlias id="memtables" /><AnchorAlias id="seriesscan-distributor" /><AnchorAlias id="range-cache-and-lifecycle" />[Per-Partition Metrics](/contributor-guide/datanode/scan-metrics.md#per-partition-metrics)
- <AnchorAlias id="nested-metrics" />[Nested Metrics](/contributor-guide/datanode/scan-metrics.md#nested-metrics)
- <AnchorAlias id="scanner-differences" />[Scanner Differences](/contributor-guide/datanode/scan-metrics.md#scanner-differences)
