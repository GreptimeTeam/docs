---
keywords: [region engine, Mito, metric engine, flush, compaction, cache, index, scan memory, configuration]
description: Options for the Mito and metric engines, including write buffers, flush, compaction, caches, indexes, and scan memory.
---

# Region Engine Options

The parameters corresponding to different storage engines can be configured for `datanode` and `standalone` in the `[region_engine]` section. The default configuration lists the `mito` and `file` engines; the `metric` engine is always registered, so naming it only supplies its options rather than enabling the engine. Declare each engine type only once. Duplicate entries prevent startup.

You can also set options for a named engine using [environment variables](/user-guide/deployments-administration/configuration.md#environment-variable-rules).

Frequently used options:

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

Mito selects the memtable implementation for each Region according to its table options and SST format. When `default_flat_format` is `true`, Regions without an explicit `sst_format` use flat SSTs and the bulk memtable. Configure `memtable.type` as a database or table option; `[region_engine.mito.memtable]` is not an engine setting. See [table options](/reference/sql/create.md#table-options).

Available options:

| Key                                      | Type    | Default       | Descriptions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `num_workers`                            | Integer | `Auto`        | Number of region workers (default: 1/2 of cpu cores). |
| `manifest_checkpoint_distance`           | Integer | `10`          | Number of meta action updated to trigger a new checkpoint for the manifest.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `compress_manifest`                      | Bool    | `false`      | Whether to compress manifest and checkpoint file by gzip.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `max_background_flushes`                 | Integer | `Auto` | Max number of running background flush jobs (default: 1/2 of cpu cores).                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `max_background_compactions` | Integer | Auto | Maximum number of local SST compaction jobs that can run concurrently across all Regions on a Datanode or Standalone instance. Background bulk memtable compaction has a separate limit of the same size. Defaults to 1/4 of the CPU cores. Manual compaction uses the parallelism specified in the request, capped by `max_background_compactions`. |
| `max_background_purges`                | Integer | `Auto` | Max number of running background purge jobs (default: cpu cores).                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `auto_flush_interval`                    | String  | `10m`          | Interval to auto flush a region if it has not flushed yet. Can be overridden per table with the [`auto_flush_interval` table option](/reference/sql/create.md#table-options).                                                                                                                                                                                                                                                                                                                       |
| `global_write_buffer_size`               | String  | Auto          | Global write buffer size for all regions. If not set, it's default to 1/8 of OS memory with a max limitation of 1GB.                                                                                                                                                                                                                                                                                                                                                                               |
| `global_write_buffer_reject_size`        | String  | Auto          | Global write buffer size threshold to reject write requests. If not set, it's default to 2 times of `global_write_buffer_size`                                                                                                                                                                                                                                                                                                                                                                     |
| `default_region_write_buffer_size`       | String  | `0`           | Default per-region write buffer stall threshold. For a positive value, GreptimeDB schedules a flush when mutable memtable usage reaches half the value, stalls writes at the value, and rejects writes at twice the value. Setting it to `0` disables the default per-region limit. A table's `write_buffer_size` overrides this value, including an explicit `0` that disables the limit for that table.                                                                                                                                                              |
| `sst_meta_cache_size`                    | String  | Auto          | Cache size for SST metadata. Setting it to 0 to disable the cache.<br/>Defaults to 1/8 of OS memory, capped at 512MB or 1/64 of OS memory, whichever is larger. |
| `vector_cache_size`                      | String  | Auto          | Cache size for vectors and arrow arrays. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 512MB.                                                                                                                                                                                                                                                                                                                                   |
| `page_cache_size`                        | String  | Auto          | Cache size for pages of SST row groups. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/8 of OS memory.                                                                                                                                                                                                                                                                                                                                                                    |
| `write_cache_size`                       | String  | `5GiB`        | Capacity for write cache. If your disk space is sufficient, it is recommended to set it larger.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `write_cache_ttl`                        | String  | Unset | TTL for write cache. Cached files that are not accessed within this duration are evicted. If unset, files are evicted only when the cache is full. |
| `preload_index_cache`                    | Bool    | `true`        | Preload index (puffin) files into cache on region open (default: true).<br/>When enabled, index files are loaded into the write cache during region initialization,<br/>which can improve query performance at the cost of longer startup times.                                                                                                                                                                                                                                                   |
| `index_cache_percent`                    | Integer | `20`          | Percentage of write cache capacity allocated for index (puffin) files (default: 20).<br/>The remaining capacity is used for data (parquet) files.<br/>Must be between 0 and 100 (exclusive). For example, with a 5GiB write cache and 20% allocation,<br/>1GiB is reserved for index files and 4GiB for data files.                                                                                                                                                                                |
| `enable_refill_cache_on_read`            | Bool    | `true`        | Enable refilling cache on read operations (default: true).<br/>When disabled, cache refilling on read won't happen.                                                                                                                                                                                                                                                                                                                                                                                |
| `manifest_cache_size`                    | String  | `256MB`       | Capacity for manifest cache (default: 256MB).                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `selector_result_cache_size`             | String  | Auto          | Cache size for time series selector (e.g. `last_value()`). Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 512MB.                                                                                                                                                                                                                                                                                                                 |
| `range_result_cache_size` | String | Auto | Cache for decoded flat range scans. Defaults to 1/16 of system memory, capped at 512 MiB. Set to `0` to disable. Loads and results held by readers also consume cache budgets. A scan that cannot reserve space bypasses the cache. |
| `prefilter_result_cache_size`            | String  | Auto          | Cache size for prefilter results. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/32 of OS memory with a max limitation of 128MB.                                                                                                                                                                                                                                                                                                                                           |
| `sst_write_buffer_size`                  | String  | `8MB`         | Buffer size for SST writing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `max_concurrent_scan_files` | Integer | `384` | Maximum number of SST files to scan concurrently. Applies when `scan_memory_limit` is disabled, and also to scans using enterprise extension sources. |
| `allow_stale_entries`                 | Bool    | `false`      | Whether to allow stale WAL entries during replay.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `scan_memory_limit` | String | `30%` | Memory limit shared by table scans across queries. Supports an absolute size (e.g., "2GB") or a percentage of available memory, respecting container memory limits. Set to 0 or "unlimited" to disable this limit. |
| `scan_memory_mode` | String | `basic` | `basic` counts the estimated memory needed to decode scan data. `extended` also counts the cumulative size of batches produced by a scan until it finishes. The same limit can reject more queries in `extended` mode. |
| `scan_memory_on_exhausted` | String | `fail` | Queries fail immediately when the scan-memory limit is reached. Legacy `wait` and `wait(<duration>)` values are accepted with a warning but behave as `fail`. |
| `min_compaction_interval`           | String  | `0m`         | Minimum time interval between two compactions. Set to "0m" (default) to allow compactions to run immediately without restriction.                                                                                                                                                                                                                                             |
| `schedule_compaction_after_edit`    | Bool    | `true`       | Whether to allow scheduling a compaction after a successful region edit.<br/>Setting this to `true` is a necessary but not sufficient condition for scheduling compaction after a region edit. Other constraints, such as `min_compaction_interval`, may still prevent compaction from being scheduled.<br/>Setting this to `false` guarantees that compaction will not be scheduled after a region edit. |
| `default_flat_format`                | Bool    | `true`       | Whether Regions without an explicit `sst_format` use flat SSTs. Flat SSTs use the bulk memtable.                                                                                                                                                                                                                                                                      |
| `experimental_compaction_output_parallelism` | Integer | `1` | Parallelism per compaction output, applied separately to input decoding and SST column encoding. Values below `2` disable parallel processing. |
| `experimental_metadata_aggr` | Bool | `true` | Eligible scalar `COUNT` queries on Mito and Metric Engine tables can use SST metadata when filters cover a whole file and the engine can prove the row count. Other data is scanned. Set to `false` to disable this optimization. |
| `index`                                  | --      | --            | The options for index in Mito engine.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `index.build_mode` | String | `sync` | When to build indexes for new SST files.<br/>- `sync`: Build indexes while writing SST files during flush and compaction.<br/>- `async`: Build indexes in the background after the SST files are written. Queries read these files without indexes until the build finishes. |
| `index.aux_path`                         | String  | `""`          | Auxiliary directory path for the index in the filesystem. This path is used to store intermediate files for creating the index and staging files for searching the index. It defaults to `{data_home}/index_intermediate`. The default name for this directory is `index_intermediate` for backward compatibility. This path contains two subdirectories: `__intm` for storing intermediate files used during index creation, and `staging` for storing staging files used during index searching. |
| `index.staging_size`                     | String  | `2GB`         | The maximum capacity of the staging directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `index.staging_ttl`                      | String  | `7d`          | TTL for staging directory. Defaults to 7 days. Setting to "0s" disables TTL.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `index.metadata_cache_size`              | String  | `64MiB`       | Cache size for index metadata.<br/>If not set, it's default to 1/32 of OS memory with a max limitation of 64MiB.                                                                                                                                                                                                                                                                                                                                                                                   |
| `index.content_cache_size`               | String  | `128MiB`      | Cache size for index content.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 128MiB.                                                                                                                                                                                                                                                                                                                                                                                   |
| `index.content_cache_page_size`          | String  | `64KiB`       | Page size for index content cache.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `index.result_cache_size`                | String  | `128MiB`     | Cache size for index query results.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 128MiB.                                                                                                                                                                                                                                                                                                                                                                                |
| `inverted_index`                         | --      | --            | The options for inverted index in Mito engine.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `inverted_index.create_on_flush`         | String  | `auto`        | Whether to create the index on flush.<br/>- `auto`: automatically<br/>- `disable`: never                                                                                                                                                                                                                                                                                                                                                                                                           |
| `inverted_index.create_on_compaction`    | String  | `auto`        | Whether to create the index on compaction.<br/>- `auto`: automatically<br/>- `disable`: never                                                                                                                                                                                                                                                                                                                                                                                                      |
| `inverted_index.apply_on_query`          | String  | `auto`        | Whether to apply the index on query<br/>- `auto`: automatically<br/>- `disable`: never                                                                                                                                                                                                                                                                                                                                                                                                             |
| `inverted_index.mem_threshold_on_create` | String  | `auto`        | Memory threshold for performing an external sort during index creation.<br/>- `auto`: 1/16 of the system memory<br/>- `unlimited`: disable external sorting, forcing all sorting operations to happen in memory<br/>- A fixed size, such as `64MB` |
| `inverted_index.intermediate_path`       | String  | `""`          | Deprecated. Use `index.aux_path` instead. |

The default `auto_flush_interval` is 10 minutes. An explicit value in the Mito engine configuration overrides this default; a per-table `auto_flush_interval` overrides the engine setting.

The `metric` engine is optimized for handling metrics data with a large number of small tables.

:::note
Starting from v1.2, sparse primary key encoding is always enabled for the metric engine and cannot be disabled. It encodes only non-null primary key columns, improving write and query performance. Any `sparse_primary_key_encoding` setting in your configuration file is accepted but has no effect.

An encoded sparse key is limited to 16 MiB. New keys omit the first label that would exceed the limit and all remaining labels. See [the upgrade guidance](/user-guide/deployments-administration/upgrade.md#check-partition-rules-and-sparse-keys) before writing large label sets.
:::

## Scan memory accounting

The default limit is 30% of available memory, respecting the container limit. With any nonzero limit, 15% of the budget is reserved for reading ahead Parquet row groups and 85% is available for required scan work.

Use `scan_memory_limit` to control memory consumed by concurrent table scans.
It is separate from `query.memory_pool_size`; neither setting limits total
process memory. If queries fail because of memory limits, review both settings
and the number of concurrent queries.

`greptime_mito_scan_memory_usage_bytes` reports memory counted by the selected
scan mode plus memory reserved for read-ahead. Review its alert thresholds when
changing modes or upgrading. See the
[scan-memory upgrade guidance](/user-guide/deployments-administration/upgrade/v1-3.md#scan-memory-accounting-changes)
for changes that affect existing configurations.

`greptime_mito_scan_max_concurrent_files` is a Prometheus histogram (labeled by
`type="query"` or `type="compaction"`) that records the planned maximum number
of concurrent files per region scan evaluation or compaction reader, rather than
the live count of currently open files:

- `type="query"`: recorded when evaluating scan limits for sequential and series
  region scans. It counts planned concurrent sources (including memtable
  sources) for that region scan evaluation, including scans rejected by
  `max_concurrent_scan_files` and scans covered by `scan_memory_limit`. A single
  SQL query can produce multiple region scan evaluations.
- `type="compaction"`: recorded when building a compaction reader. It counts all
  input SST files merged by that reader.

The official Grafana dashboards display p95, p99, and average values for this
metric in the **Scan Max Concurrent Files per Instance** panel. The p95 and p99
series are histogram estimates, not exact per-query maxima. If many
`type="query"` evaluations exceed 100 concurrent files, check
[`INFORMATION_SCHEMA.SSTS_MANIFEST`](/reference/sql/information-schema/ssts-manifest.md)
for excessive small SST files and see
[Queries fail with `Too many files to read concurrently`](/faq-and-others/faq.md#queries-fail-with-too-many-files-to-read-concurrently-what-should-i-do)
for diagnosis and compaction steps.
