---
keywords: [CACHES, INFORMATION_SCHEMA, SST, 缓存]
description: 按节点查看 Mito 各项缓存的容量和使用情况。
---

# CACHES

`CACHES` 表用于按节点查看 Mito 各项缓存的容量和使用情况。

| 列名 | 类型 | 说明 |
| --- | --- | --- |
| `node_id` | `UInt64` | 上报节点的 ID，单机模式下可为空。 |
| `cache_name` | `String` | 可传给 `ADMIN CLEAR_CACHE` 的缓存名称。 |
| `capacity` | `UInt64` | 缓存容量上限，单位为字节。 |
| `used` | `UInt64` | 估算的已用字节数。 |
| `entries` | `UInt64` | 估算的缓存条目数。 |

`write_cache_data` 和 `write_cache_index` 分别统计数据和索引的磁盘缓存。预热前可分别用 `capacity - used` 估算剩余空间。缓存淘汰后，统计值可能稍后才更新。

参阅 [清理缓存的示例](../admin.md#clear_cache)。要查看具体文件的缓存情况，请查询 [`SSTS_CACHE`](./ssts-cache.md)。
