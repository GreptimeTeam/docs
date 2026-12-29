---
keywords: [Region 引擎, Mito, metric engine, flush, compaction, 缓存, 索引, 扫描内存, 配置]
description: Mito 和 metric 引擎的选项，包括写缓冲、flush、compaction、缓存、索引和扫描内存。
---

# Region 引擎选项

datanode 和 standalone 在 `[region_engine]` 部分可以配置不同存储引擎的对应参数。默认配置列出 `mito` 和 `file` 两个引擎；`metric` 引擎始终会被注册，写上它只是提供其选项，而不是启用该引擎。同一种引擎只能配置一次，否则服务无法启动。

也可以通过环境变量设置某个引擎的选项，参见[环境变量规则](/user-guide/deployments-administration/configuration.md#环境变量规则)。

部分常用的选项如下

```toml
[[region_engine]]
[region_engine.mito]
num_workers = 8
manifest_checkpoint_distance = 10
max_background_flushes = 4
max_background_compactions = 2
max_background_purges = 4
auto_flush_interval = "10m"
global_write_buffer_size = "1GB"
global_write_buffer_reject_size = "2GB"
default_region_write_buffer_size = "0"
sst_meta_cache_size = "512MB"
vector_cache_size = "512MB"
page_cache_size = "512MB"
write_cache_size = "5GB"
write_cache_ttl = "8h"
scan_memory_limit = "30%"
scan_memory_mode = "basic"
scan_memory_on_exhausted = "fail"
min_compaction_interval = "0m"
schedule_compaction_after_edit = true
default_flat_format = true
experimental_metadata_aggr = true
sst_write_buffer_size = "8MB"
max_concurrent_scan_files = 384

[region_engine.mito.index]
build_mode = "sync"
aux_path = ""
staging_size = "2GB"
staging_ttl = "7d"
metadata_cache_size = "64MiB"
content_cache_size = "128MiB"
content_cache_page_size = "64KiB"
result_cache_size = "128MiB"

[region_engine.mito.inverted_index]
create_on_flush = "auto"
create_on_compaction = "auto"
apply_on_query = "auto"
mem_threshold_on_create = "auto"
```

Mito 根据表选项和 SST format 为每个 Region 选择 memtable 实现。`default_flat_format` 为 `true` 时，没有显式设置 `sst_format` 的 Region 使用 flat SST 和 bulk memtable。`memtable.type` 是数据库或表选项，不是 `[region_engine.mito.memtable]` 引擎配置。详见[表选项](/reference/sql/create.md#表选项)。

以下是可供使用的选项

| 键                                       | 类型   | 默认值        | 描述                                                                                                                   |
| ---------------------------------------- | ------ | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `num_workers`                            | 整数   | `自动`          | 写入线程数量（默认：1/2 CPU 核心数） |
| `manifest_checkpoint_distance`           | 整数   | `10`          | 每写入 `manifest_checkpoint_distance` 个 manifest 文件创建一次 checkpoint                                              |
| `compress_manifest`                      | 布尔值 | `false`       | 是否使用 gzip 压缩 manifest 和 checkpoint 文件。                                                                          |
| `max_background_flushes`                 | 整数   | `自动` | 后台 flush 任务数（默认：1/2 CPU 核心数）。                                                                              |
| `max_background_compactions` | 整数 | 自动 | 每个 Datanode 或 Standalone 实例上可同时运行的本地 SST Compaction 任务数上限，由所有 Region 共享。后台批量 Memtable Compaction 有独立的并发上限，数值相同。默认为 CPU 核心数的 1/4。手动 Compaction 使用请求指定的并行度，但上限同样受 `max_background_compactions` 限制。 |
| `max_background_purges`                | 整数   | `自动` | 后台 purge 任务数（默认：CPU 核心数）。                                                                                  |
| `auto_flush_interval`                    | 字符串 | `10m`          | 自动 flush 超过 `auto_flush_interval` 没 flush 的 region。可以通过[表选项 `auto_flush_interval`](/reference/sql/create.md#table-options) 按表覆盖 |
| `global_write_buffer_size`               | 字符串 | 自动            | 写入缓冲区大小，默认值为内存总量的 1/8，但不会超过 1GB                                                                 |
| `global_write_buffer_reject_size`        | 字符串 | 自动            | 写入缓冲区内数据的大小超过 `global_write_buffer_reject_size` 后拒绝写入请求，默认为 `global_write_buffer_size` 的 2 倍 |
| `default_region_write_buffer_size`       | 字符串 | `0`           | 默认的单 region 写缓冲区阻塞阈值。设置为正值后，mutable memtable 内存用量达到该值的一半时，GreptimeDB 会调度 flush；达到该值时会阻塞写入，达到该值的 2 倍时会拒绝写入。设置为 `0` 会禁用默认单 region 限制。表级 `write_buffer_size` 会覆盖该值，包括显式设置为 `0` 以禁用该表的限制。 |
| `sst_meta_cache_size`                    | 字符串 | 自动          | SST 元数据缓存大小。设为 0 可关闭该缓存<br/>默认为内存的 1/8，上限取 512MB 与内存 1/64 中的较大值 |
| `vector_cache_size`                      | 字符串 | 自动            | 内存向量和 arrow array 的缓存大小。设为 0 可关闭该缓存<br/>默认为内存的 1/16，不超过 512MB                             |
| `page_cache_size`                        | 字符串 | 自动            | SST 数据页的缓存。设为 0 可关闭该缓存<br/>默认为内存的 1/8                                                             |
| `write_cache_size`                       | 字符串 | `5GiB`        | 写入缓存容量。如果磁盘空间充足，建议设置更大的值。                                                                     |
| `write_cache_ttl`                        | 字符串 | 未设置 | 写入缓存的 TTL。超过该时长未被访问的缓存文件会被淘汰。未设置时，只在缓存写满时淘汰文件。 |
| `preload_index_cache`                    | 布尔值 | `true`        | 在 region 打开时预加载索引（puffin）文件到缓存（默认：true）。<br/>启用时，索引文件会在 region 初始化期间加载到写入缓存中，<br/>这可以提高查询性能，但会延长启动时间。 |
| `index_cache_percent`                    | 整数   | `20`          | 为索引（puffin）文件分配的写入缓存容量百分比（默认：20）。<br/>剩余容量用于数据（parquet）文件。<br/>必须在 0 到 100 之间（不包括边界）。例如，对于 5GiB 的写入缓存和 20% 的分配，<br/>1GiB 保留给索引文件，4GiB 用于数据文件。 |
| `enable_refill_cache_on_read`            | 布尔值 | `true`        | 启用读取操作时的缓存回填（默认：true）。<br/>禁用时，不会在读取时回填缓存。                                            |
| `manifest_cache_size`                    | 字符串 | `256MB`       | Manifest 缓存容量（默认：256MB）。                                                                                     |
| `selector_result_cache_size`             | 字符串 | 自动            | `last_value()` 等时间线检索结果的缓存。设为 0 可关闭该缓存<br/>未设置时默认为内存的 1/16，不超过 512MB。                         |
| `range_result_cache_size` | 字符串 | 自动 | 缓存解码后的 Flat 范围扫描结果。默认为系统内存的 1/16，最多 512 MiB。设为 `0` 可关闭。加载中的数据和读取方持有的结果也会消耗缓存预算。无法预留空间时，扫描会绕过缓存。 |
| `prefilter_result_cache_size`            | 字符串 | 自动            | Prefilter 结果的缓存大小。设为 0 可关闭该缓存。<br/>未设置时默认为内存的 1/32，不超过 128MB。                         |
| `sst_write_buffer_size`                  | 字符串 | `8MB`         | SST 的写缓存大小                                                                                                       |
| `max_concurrent_scan_files` | 整数 | `384` | 最大并发扫描的 SST 文件数量。禁用 `scan_memory_limit` 时生效；使用企业版扩展数据源的扫描也受此限制。 |
| `allow_stale_entries`                 | 布尔值 | `false`       | 是否允许 replay 时读取陈旧的 WAL 条目。                                                                              |
| `scan_memory_limit` | 字符串 | `30%` | 所有查询的表扫描共享的内存限制。支持绝对大小（如 "2GB"）或可用内存百分比，并遵循容器内存限制。设为 0 或 "unlimited" 可禁用此限制。 |
| `scan_memory_mode` | 字符串 | `basic` | `basic` 统计扫描数据解码所需的估算内存。`extended` 还累计统计扫描产生的批次大小，直到扫描结束。相同的限制在 `extended` 模式下可能导致更多查询失败。 |
| `scan_memory_on_exhausted` | 字符串 | `fail` | 达到扫描内存限制时，查询立即失败。旧的 `wait` 和 `wait(<duration>)` 配置仍可加载，但会输出警告并按 `fail` 处理。 |
| `min_compaction_interval`           | 字符串 | `0m`          | 两次 compaction 之间的最小时间间隔。设为 "0m"（默认）允许 compactions 立即运行，无限制。                              |
| `schedule_compaction_after_edit`    | 布尔值 | `true`        | 是否允许在成功的 region edit 之后调度 compaction。<br/>设为 `true` 是在 region edit 后调度 compaction 的必要但不充分条件，`min_compaction_interval` 等其他约束仍可能阻止 compaction 被调度。<br/>设为 `false` 则保证 region edit 后不会调度 compaction。 |
| `default_flat_format`                | 布尔值 | `true`        | 没有显式设置 `sst_format` 的 Region 是否使用 flat SST。Flat SST 使用 bulk memtable。                                  |
| `experimental_compaction_output_parallelism` | 整数 | `1` | 每个 Compaction 输出文件的并行度，分别用于输入解码和 SST 列编码。小于 `2` 时关闭并行处理。 |
| `experimental_metadata_aggr` | 布尔值 | `true` | Mito 和 Metric Engine 表上的标量 `COUNT` 查询在过滤条件覆盖整个文件且引擎能确定准确行数时，可使用 SST 元数据计数。其余数据仍需扫描。设为 `false` 可关闭该优化。 |
| `index` | -- | -- | Mito 引擎中索引的选项。 |
| `index.build_mode` | 字符串 | `sync` | 何时为新的 SST 文件构建索引。<br/>- `sync`: 在 flush 和 compaction 写入 SST 文件的同时构建索引。<br/>- `async`: SST 文件写入后在后台构建索引。构建完成前，查询读取这些文件时不使用索引。 |
| `index.aux_path` | 字符串 | `""` | 文件系统中索引的辅助目录路径，用于存储创建索引的中间文件和搜索索引的暂存文件，默认为 `{data_home}/index_intermediate`。为了向后兼容，该目录的默认名称为 `index_intermediate`。此路径包含两个子目录：- `__intm`: 用于存储创建索引时使用的中间文件。- `staging`: 用于存储搜索索引时使用的暂存文件。 |
| `index.staging_size` | 字符串 | `2GB` | 暂存目录的最大容量。 |
| `index.staging_ttl` | 字符串 | `7d` | 暂存目录的 TTL。默认为 7 天。设为 "0s" 可禁用 TTL。 |
| `index.metadata_cache_size` | 字符串 | `64MiB` | 索引元数据的缓存大小。<br/>未设置时默认为内存的 1/32，不超过 64MiB。 |
| `index.content_cache_size` | 字符串 | `128MiB` | 索引内容的缓存大小。<br/>未设置时默认为内存的 1/16，不超过 128MiB。 |
| `index.content_cache_page_size` | 字符串 | `64KiB` | 倒排索引内容缓存的页大小。 |
| `index.result_cache_size` | 字符串 | `128MiB` | 索引查询结果的缓存大小。<br/>未设置时默认为内存的 1/16，不超过 128MiB。 |
| `inverted_index.create_on_flush`         | 字符串 | `auto`        | 是否在 flush 时构建索引<br/>- `auto`: 自动<br/>- `disable`: 从不                                                       |
| `inverted_index.create_on_compaction`    | 字符串 | `auto`        | 是否在 compaction 时构建索引<br/>- `auto`: 自动<br/>- `disable`: 从不                                                  |
| `inverted_index.apply_on_query`          | 字符串 | `auto`        | 是否在查询时使用索引<br/>- `auto`: 自动<br/>- `disable`: 从不                                                          |
| `inverted_index.mem_threshold_on_create` | 字符串 | `auto`        | 创建索引时如果超过该内存阈值则改为使用外部排序<br/>- `auto`：系统内存的 1/16<br/>- `unlimited`：关闭外排，在内存中完成所有排序<br/>- 固定大小，例如 `64MB` |
| `inverted_index.intermediate_path`       | 字符串 | `""`          | 已弃用，请使用 `index.aux_path`。 |

`auto_flush_interval` 默认为 10 分钟。在 Mito 引擎配置中显式设置的值会覆盖默认值；表级 `auto_flush_interval` 设置会覆盖引擎级配置。

`metric` 引擎针对包含大量小表的 metrics 数据进行了优化。

:::note
从 v1.2 起，metric 引擎始终启用稀疏主键编码，无法禁用。该编码仅对非空主键列进行编码，可提升写入和查询性能。配置文件中已有的 `sparse_primary_key_encoding` 设置会被接受但不产生任何效果。

稀疏主键编码后的大小上限为 16 MiB。新主键会省略第一个会使其超限的标签及后续所有标签。写入较大的标签集合前，请查看[升级指南](/user-guide/deployments-administration/upgrade.md#检查分区规则和稀疏主键)。
:::

## 扫描内存计量

扫描内存上限默认为可用内存的 30%，并遵循容器内存限制。只要启用了上限，无论是百分比还是固定大小，都会预留其中的 15% 用于预读 Parquet 行组，其余 85% 供必要的扫描操作使用。

使用 `scan_memory_limit` 控制并发表扫描的内存用量。它与 `query.memory_pool_size`
是独立的限制，二者都不是进程总内存的上限。如果查询因内存限制而失败，请检查这两项
配置和并发查询数量。

`greptime_mito_scan_memory_usage_bytes` 报告当前扫描模式统计的内存用量，以及为预读预留的内存。
切换模式或升级时，请检查相关告警阈值。现有配置受哪些影响，请参阅
[扫描内存升级指南](/user-guide/deployments-administration/upgrade/v1-3.md#扫描内存计量变更)。

`greptime_mito_scan_max_concurrent_files` 是一个 Prometheus histogram 指标（带
`type="query"` 或 `type="compaction"` 标签），用于记录每次 region 扫描限制评估或
compaction reader 计划并发扫描的文件数，而不是当前同时打开的文件数：

- `type="query"`：在对顺序扫描（sequential scan）和序列扫描（series scan）执行
  region 扫描限制评估时记录，统计该次评估计划并发读取的数据源数量（包含 memtable
  数据源），覆盖因超过 `max_concurrent_scan_files` 被拒绝的扫描以及使用
  `scan_memory_limit` 控制的扫描。一条 SQL 查询可能产生多次 region 扫描评估。
- `type="compaction"`：在构建 compaction reader 时记录，统计该 reader 合并的全部输入
  SST 文件数量。

官方 Grafana 仪表盘的 **Scan Max Concurrent Files per Instance** 面板展示了该指标的
p95、p99 和平均值。其中的 p95 和 p99 是基于直方图桶估算的分位数，不代表单条查询的精确
最大值。如果大量 `type="query"` 评估超过 100 个并发文件，可能存在过多小 SST 文件；请查询
[`INFORMATION_SCHEMA.SSTS_MANIFEST`](/reference/sql/information-schema/ssts-manifest.md)
排查，并参考[查询报 `Too many files to read concurrently` 怎么处理](/faq-and-others/faq.md#查询报-too-many-files-to-read-concurrently-怎么处理)执行诊断和 compaction。
