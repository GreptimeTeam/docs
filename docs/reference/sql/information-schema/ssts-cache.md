---
keywords: [SSTS_CACHE, INFORMATION_SCHEMA, SST, cache]
description: Shows how many bytes of each SST file and its index are currently cached on disk by node and Region.
---

# SSTS_CACHE

The `SSTS_CACHE` table shows how many bytes of each SST file and its index are currently cached on disk by node and Region.

| Column | Type | Description |
| --- | --- | --- |
| `node_id` | `UInt64` | Reporting node ID. Can be NULL in standalone mode. |
| `table_id` | `UInt32` | Physical table ID. |
| `region_id` | `UInt64` | ID of the Region that references the file. |
| `file_id` | `String` | File ID. |
| `file_format` | `String` | File format. |
| `min_ts` | `TimestampNanosecond` | Earliest timestamp in the file. |
| `max_ts` | `TimestampNanosecond` | Latest timestamp in the file. |
| `file_size` | `UInt64` | Total data bytes. |
| `cached_size` | `UInt64` | Cached data bytes. |
| `index_file_size` | `UInt64` | Total index bytes. |
| `cached_index_size` | `UInt64` | Cached index bytes. |

Uncached files also appear. For multipart files, only some parts may be cached. A separate Narthex series index (`narthex_series`) contributes only index bytes. Both data size columns are zero for that row.

See the [time-range warmup and inspection example](../admin.md#warmup_table). For node-level usage, query [`CACHES`](./caches.md).
