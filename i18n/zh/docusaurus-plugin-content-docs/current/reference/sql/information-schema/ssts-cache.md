---
keywords: [SSTS_CACHE, INFORMATION_SCHEMA, SST, 缓存]
description: 按节点和 Region 查看每个 SST 文件及其索引当前缓存在本地磁盘上的字节数。
---

# SSTS_CACHE

`SSTS_CACHE` 表用于按节点和 Region 查看每个 SST 文件及其索引当前缓存在本地磁盘上的字节数。

| 列名 | 类型 | 说明 |
| --- | --- | --- |
| `node_id` | `UInt64` | 上报节点的 ID，单机模式下可为空。 |
| `table_id` | `UInt32` | 物理表 ID。 |
| `region_id` | `UInt64` | 引用该文件的 Region ID。 |
| `file_id` | `String` | 文件 ID。 |
| `file_format` | `String` | 文件格式。 |
| `min_ts` | `TimestampNanosecond` | 文件中最早的时间戳。 |
| `max_ts` | `TimestampNanosecond` | 文件中最晚的时间戳。 |
| `file_size` | `UInt64` | 数据文件总字节数。 |
| `cached_size` | `UInt64` | 已缓存的数据字节数。 |
| `index_file_size` | `UInt64` | 索引文件总字节数。 |
| `cached_index_size` | `UInt64` | 已缓存的索引字节数。 |

未缓存的文件也会显示。多分片文件可能只缓存了部分分片。独立的 Narthex 序列索引（`narthex_series`）只计入索引字节数，两个数据大小字段均为 0。

参阅 [按时间范围预热和查询缓存的示例](../admin.md#warmup_table)。查看节点缓存总量请查询 [`CACHES`](./caches.md)。
