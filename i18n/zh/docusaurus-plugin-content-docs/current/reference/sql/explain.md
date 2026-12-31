---
keywords: [SQL EXPLAIN 语句, 执行计划, 查询优化, ANALYZE 子句, SQL 示例]
description: 使用 EXPLAIN 查看查询计划，使用 EXPLAIN ANALYZE 对比各算子的预估行数和实际输出行数。
---

# EXPLAIN

`EXPLAIN` 只生成查询计划，不执行查询。`EXPLAIN ANALYZE` 会执行查询，并显示各算子的耗时和实际输出行数。

## Syntax

```sql no-run
EXPLAIN [ANALYZE] [VERBOSE] [FORMAT format] SELECT ...
```

`VERBOSE` 用于查看更详细的计划信息。可用的输出格式取决于是否指定了 `ANALYZE`。

- `EXPLAIN` 支持 `FORMAT TREE`（以树形展示物理计划）和 `FORMAT GRAPHVIZ`（以 DOT 语言输出计划）。不支持 `FORMAT JSON`，也不能同时指定 `VERBOSE` 和 `FORMAT`。
- `EXPLAIN ANALYZE` 支持 `FORMAT TEXT`（默认）和 `FORMAT JSON`，两种格式都可以与 `VERBOSE` 一起使用。

`EXPLAIN` 和 `EXPLAIN ANALYZE` 不能嵌套使用。

```sql
EXPLAIN FORMAT TREE SELECT * FROM monitor;
EXPLAIN ANALYZE FORMAT JSON SELECT * FROM monitor;
```

## 示例

### 查看查询计划

```sql
EXPLAIN SELECT * FROM monitor WHERE host = 'host1';
```

以下示例采用 MySQL 的纵向输出格式（`\G`），省略了部分计划细节。

```text
*************************** 1. row ***************************
plan_type: logical_plan
     plan: MergeScan [is_placeholder=false, remote_input=[...]]
*************************** 2. row ***************************
plan_type: physical_plan
     plan: CooperativeExec
             MergeScanExec: peers=[4612794875904(1074, 0), ]
```

`plan_type` 列区分逻辑计划和物理计划，`plan` 列显示计划内容。`MergeScan` 负责合并多个 Region 的查询结果。物理计划中，`MergeScanExec` 的 `peers` 数组列出了要扫描的 Region。

### 查看运行时指标

```sql
EXPLAIN ANALYZE SELECT * FROM monitor WHERE host = 'host1';
```

本例中有两行符合过滤条件。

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

阶段 1 的 `SeqScan` 扫描单个 Region，阶段 0 负责合并结果。`Total rows` 表示查询最终返回的行数。由于查询没有指定时间条件，完整的扫描信息中还会显示无界的 `time_range`。

加上 `VERBOSE` 可以查看各分区的扫描指标，也能看出哪些算子缺少预估行数。

```sql
EXPLAIN ANALYZE VERBOSE SELECT * FROM monitor WHERE host = 'host1';
```

本例中，规划器无法预估远程扫描的输出行数，实际执行时该算子返回了两行。

```text
MergeScanExec: ... metrics=[output_rows: 2, ..., estimated_rows: Absent, ]
```

### 对比预估行数和实际行数

要在执行查询前查看预估行数，可以先在 MySQL 或 PostgreSQL 连接中执行 `SET datafusion.explain.show_statistics = true;`，然后在同一连接中执行 `EXPLAIN`。

```sql
EXPLAIN SELECT * FROM monitor WHERE host = 'host1' LIMIT 10;
```

在物理计划中，查看算子 `statistics` 里的 `Rows`。本例中，`MergeScanExec` 只扫描一个 Region，显示 `statistics=[Rows=Inexact(10), ...]`。去掉 `LIMIT 10` 后，同一算子显示 `Rows=Absent`。

`LIMIT 10` 下推后，每个 Region 最多返回 10 行。`MergeScanExec` 将各 Region 的行数上限相加。如果扫描两个 Region，该算子可能显示 `Inexact(20)`，而整条查询最多仍返回 10 行。

执行 `SHOW VARIABLES datafusion.explain.show_statistics;` 可以查看当前设置。执行 `SET datafusion.explain.show_statistics = false;` 可以恢复默认值。

`EXPLAIN ANALYZE` 无需开启上述选项。它会在执行前记录各算子的预估行数。执行后，可以对比同一算子的 `estimated_rows`（预估行数）和 `output_rows`（实际输出行数）。

```sql
EXPLAIN ANALYZE SELECT * FROM monitor WHERE host = 'host1' LIMIT 10;
```

本例中只有 2 行符合过滤条件，因此 `output_rows` 为 2。这里的 10 是 `LIMIT` 给出的输出行数上限，不能根据这两个数的差距判断规划器对过滤条件选择率的估算是否准确。

```text
MergeScanExec: ... metrics=[output_rows: 2, ..., estimated_rows: Inexact(10), ]
```

指定 `FORMAT JSON` 后，`plan` 列以 JSON 树的形式展示各阶段、各节点的执行计划。算子上的 `estimated_rows` 和 `output_rows` 是同级字段，都位于 `metrics` 对象之外。

```sql
EXPLAIN ANALYZE VERBOSE FORMAT JSON SELECT * FROM monitor WHERE host = 'host1' LIMIT 10;
```

| 文本 | JSON 中的 `estimated_rows` | 含义 |
| --- | --- | --- |
| `Exact(0)` | `{"rows":0,"precision":"exact"}` | 规划器能确定准确的输出行数，例如 `WHERE false` 对应 0 行。 |
| `Inexact(10)` | `{"rows":10,"precision":"inexact"}` | 行数为估算值。在本例的 `MergeScanExec` 中，10 表示输出行数的上限。 |
| `Absent` | `{"rows":null,"precision":"absent"}` | 规划器无法预估该算子的输出行数。 |

默认情况下，`EXPLAIN ANALYZE` 会省略缺失的预估值。加上 `VERBOSE` 后，JSON 输出会显式标记这类节点，文本输出则会在有运行时指标的算子上显示 `estimated_rows: Absent`。

如果算子没有运行时指标，即使预估行数已知，默认的文本输出也会省略它。例如，`WHERE false` 在默认文本中显示为 `EmptyExec metrics=[]`。使用 `VERBOSE` 或 `FORMAT JSON` 即可看到该算子的预估行数为 `Exact(0)`。

对于上面的 `CooperativeExec` 这类没有运行时指标的算子，JSON 中的 `output_rows` 默认为 `0`。要查看查询最终返回的行数，请看 `Total rows`。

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
