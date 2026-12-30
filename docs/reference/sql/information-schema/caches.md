---
keywords: [CACHES, INFORMATION_SCHEMA, SST, cache]
description: Shows capacity and usage for each enabled Mito cache on each node.
---

# CACHES

The `CACHES` table shows capacity and usage for each enabled Mito cache on each node.

| Column | Type | Description |
| --- | --- | --- |
| `node_id` | `UInt64` | Reporting node ID. Can be NULL in standalone mode. |
| `cache_name` | `String` | Cache name accepted by `ADMIN CLEAR_CACHE`. |
| `capacity` | `UInt64` | Configured capacity in bytes. |
| `used` | `UInt64` | Approximate bytes in use. |
| `entries` | `UInt64` | Approximate number of cached entries. |

The `write_cache_data` and `write_cache_index` rows track separate disk budgets for data and indexes. Before warmup, use `capacity - used` to estimate the free space in each. Statistics can lag behind eviction.

See the [cache inspection and clearing example](../admin.md#clear_cache). For individual files, query [`SSTS_CACHE`](./ssts-cache.md).
