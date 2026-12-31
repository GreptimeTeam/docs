---
keywords: [CACHES, INFORMATION_SCHEMA, SST, cache]
description: Shows capacity and usage for each enabled Mito cache on each node.
---

# CACHES

The `CACHES` table shows capacity and usage for each enabled Mito cache on each node.

| Column | Type | Description |
| --- | --- | --- |
| `node_id` | `UInt64` | Reporting node ID. Can be NULL in standalone mode. |
| `cache_name` | `String` | Name of the cache. |
| `capacity` | `UInt64` | Configured capacity in bytes. |
| `used` | `UInt64` | Approximate bytes in use. |
| `entries` | `UInt64` | Approximate number of cached entries. |

The `write_cache_data` and `write_cache_index` rows track separate disk budgets for data and indexes. Use `capacity - used` to estimate the free space in each. Statistics can lag behind eviction.

For individual files, query [`SSTS_CACHE`](./ssts-cache.md).
