---
keywords: [SQL EXPLAIN 语句, 执行计划, 查询优化, ANALYZE 子句, SQL 示例]
description: EXPLAIN 用于提供语句的执行计划，ANALYZE 子句将执行语句并测量每个计划节点的时间和输出行数。
---

# EXPLAIN

`EXPLAIN` 用于提供语句的执行计划。

## Syntax

```sql no-run
EXPLAIN [ANALYZE] [VERBOSE] [FORMAT format] SELECT ...
```

`ANALYZE` 子句将执行语句并测量每个计划节点花费的时间以及输出的总行数等。

`VERBOSE` 子句可以进一步提供执行计划时详细的信息。

`FORMAT` 子句用于指定输出格式，不能与 `VERBOSE` 同时使用：

- `EXPLAIN` 支持 `TREE`（以树形展示物理计划）和 `GRAPHVIZ`（以 DOT 语言返回计划）。
- `EXPLAIN ANALYZE` 支持 `TEXT`（默认）和 `JSON`。

```sql
EXPLAIN FORMAT TREE SELECT * FROM monitor;
EXPLAIN ANALYZE FORMAT JSON SELECT * FROM monitor;
```

## 示例

Explain 以下的查询：

```sql only=mysql
EXPLAIN SELECT * FROM monitor where host='host1'\G
```

样例输出：

```text
*************************** 1. row ***************************
plan_type: logical_plan
     plan: MergeScan [is_placeholder=false]
*************************** 2. row ***************************
plan_type: physical_plan
     plan: MergeScanExec: peers=[4612794875904(1074, 0), ]
```

`plan_type` 列指示了是 `logical_plan` 还是 `physical_plan`，`plan` 列详细说明了执行计划。

`MergeScan` 计划负责合并多个 region 的查询结果。物理计划 `MergeScanExec` 中的 `peers` 数组包含了将要扫描的 region 的 ID。

使用 `ANALYZE` 解释执行计划：

以下 ANALYZE 输出为示意，耗时指标已简化，部分扫描器展示字段也已省略。
例如，即使查询没有时间谓词，这些扫描也会包含无界的 `time_range`。

```sql only=mysql
EXPLAIN ANALYZE SELECT * FROM monitor where host='host1'\G
```

样例输出：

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

`EXPLAIN ANALYZE` 语句提供了每个执行阶段的指标。`SeqScan` 计划会扫描一个 region 的数据。

获取查询执行更详细的信息：

```sql
EXPLAIN ANALYZE VERBOSE SELECT * FROM monitor where host='host1';
```

样例输出：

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

`EXPLAIN ANALYZE VERBOSE` 语句会展示计划执行阶段更详细的指标信息。

## Scanner Metrics

扫描器节点（`SeqScan`、`SeriesScan` 和 `UnorderedScan`）会输出读取的数据量和各阶段耗时。排查时先看以下字段：

| 字段 | 模式 | 含义 |
| --- | --- | --- |
| `output_rows` | 全部 | 扫描器返回的行数。 |
| `scan_cost`、`build_reader_cost`、`build_parts_cost` | 全部 | 扫描数据、构建 reader 和构建 SST 文件范围的耗时。 |
| `file_summary` | 全部 | 扫描输入中的 SST 文件数，以及这些文件的总行数和总字节数。 |
| `max_part_range` | 全部 | 包含 SST 文件最多的分区范围。 |
| `rg_total`、`rg_*_filtered` | verbose | 参与剪枝的 row group 总数，以及被 min-max 剪枝和各类索引过滤掉的数量。 |
| `fetch_metrics` | verbose | page cache 命中次数，以及从写缓存和对象存储读取的数据量。 |

全部字段的说明见贡献者指南中的[扫描器指标](/contributor-guide/datanode/scan-metrics.md)：

- <AnchorAlias id="输出结构" />[输出结构](/contributor-guide/datanode/scan-metrics.md#输出结构)
- <AnchorAlias id="聚合指标" />[聚合指标](/contributor-guide/datanode/scan-metrics.md#聚合指标)
- <AnchorAlias id="扫描器展示字段" />[扫描器展示字段](/contributor-guide/datanode/scan-metrics.md#扫描器展示字段)
- <AnchorAlias id="分区级指标" /><AnchorAlias id="耗时和输出" /><AnchorAlias id="ranges-和-sst" /><AnchorAlias id="过滤和剪枝" /><AnchorAlias id="索引结果缓存" /><AnchorAlias id="memtables" /><AnchorAlias id="seriesscan-distributor" /><AnchorAlias id="range-cache-和生命周期" />[分区级指标](/contributor-guide/datanode/scan-metrics.md#分区级指标)
- <AnchorAlias id="嵌套指标" />[嵌套指标](/contributor-guide/datanode/scan-metrics.md#嵌套指标)
- <AnchorAlias id="扫描器差异" />[扫描器差异](/contributor-guide/datanode/scan-metrics.md#扫描器差异)
