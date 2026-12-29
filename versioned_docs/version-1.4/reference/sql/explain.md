---
keywords: [SQL EXPLAIN, SQL execution plan, SQL ANALYZE, SQL query optimization, SQL examples]
description: Provides information on the SQL EXPLAIN statement to obtain the execution plan of a query, including the optional ANALYZE clause to measure execution time and output rows, with examples.
---

# EXPLAIN

`EXPLAIN` is used to provide the execution plan of a statement.

## Syntax

```sql no-run
EXPLAIN [ANALYZE] [VERBOSE] [FORMAT format] SELECT ...
```

The `ANALYZE` clause will execute the statement and measure time spent at each plan node and the total rows of the output etc.

The `VERBOSE` clause will provide more detailed information about the execution plan.

The `FORMAT` clause sets the output format. It cannot be combined with `VERBOSE`:

- `EXPLAIN` supports `TREE`, which draws the physical plan as a tree, and `GRAPHVIZ`, which returns the plan in the DOT language.
- `EXPLAIN ANALYZE` supports `TEXT` (default) and `JSON`.

```sql
EXPLAIN FORMAT TREE SELECT * FROM monitor;
EXPLAIN ANALYZE FORMAT JSON SELECT * FROM monitor;
```

## Examples

Explains the following query:

```sql only=mysql
EXPLAIN SELECT * FROM monitor where host='host1'\G
```

Example:

```text
*************************** 1. row ***************************
plan_type: logical_plan
     plan: MergeScan [is_placeholder=false]
*************************** 2. row ***************************
plan_type: physical_plan
     plan: MergeScanExec: peers=[4612794875904(1074, 0), ]
```

The column `plan_type` indicates whether it's a`logical_plan` or `physical_plan`. And the column `plan` explains the plan in detail.

The `MergeScan` plan merges the results from multiple regions. The `peers` array in the `MergeScanExec` physical plan contains the IDs of the regions that the plan will scan.

Explains the execution of the plan by `ANALYZE`:

The following ANALYZE outputs are illustrative; timing metrics are abbreviated,
and some scanner display fields are omitted. For example, these scans also
include an unbounded `time_range` even though the query has no time predicate.

```sql only=mysql
EXPLAIN ANALYZE SELECT * FROM monitor where host='host1'\G
```

Example:

```text
*************************** 1. row ***************************
stage: 0
 node: 0
 plan:  MergeScanExec: peers=[4612794875904(1074, 0), ] metrics=[output_rows: 0, greptime_exec_read_cost: 0, finish_time: 3301415, first_consume_time: 3299166, ready_time: 3104209, ]

*************************** 2. row ***************************
stage: 1
 node: 0
 plan:  SeqScan: region=4612794875904(1074, 0), "partition_count":{"count":0,"mem_ranges":0,"files":0,"file_ranges":0}, "projection": ["host", "ts", "cpu", "memory"], "filters": ["host = Utf8(\"host1\")"], "file_summary":{"files":0,"rows":0,"row_groups":0,"size":0,"index_size":0} metrics=[output_rows: 0, ...]

*************************** 3. row ***************************
stage: NULL
 node: NULL
 plan: Total rows: 0
```

The `EXPLAIN ANALYZE` command provides metrics about the execution of each stage. The `SeqScan` plan scans the data from a single region.

Explains the verbose information of the plan execution:
```sql
EXPLAIN ANALYZE VERBOSE SELECT * FROM monitor where host='host1';
```

Example:

```text
*************************** 1. row ***************************
stage: 0
 node: 0
 plan:  MergeScanExec: peers=[4612794875904(1074, 0), ] metrics=[output_rows: 0, greptime_exec_read_cost: 0, finish_time: 3479084, first_consume_time: 3476000, ready_time: 3209041, ]

*************************** 2. row ***************************
stage: 1
 node: 0
 plan:  SeqScan: region=4612794875904(1074, 0), {"partition_count":{"count":0,"mem_ranges":0,"files":0,"file_ranges":0}, "projection": ["host", "ts", "cpu", "memory"], "filters": ["host = Utf8(\"host1\")"], "file_summary":{"files":0,"rows":0,"row_groups":0,"size":0,"index_size":0}, "flat_format": true} metrics=[output_rows: 0, ...]

*************************** 3. row ***************************
stage: NULL
 node: NULL
 plan: Total rows: 0
```

The `EXPLAIN ANALYZE VERBOSE` command provides the detail metrics about the execution of scan plans.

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
