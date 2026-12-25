---
keywords: [release, GreptimeDB, changelog, v1.3.3]
description: GreptimeDB v1.3.3 Changelog
date: 2026-12-18
---
# v1.3.3

Release date: December 18, 2026

GreptimeDB v1.3.3 fixes row duplication during strict-window compaction on tables with mixed-case time index names, retries Metasrv reads after dropped connections, and lets automatic garbage collection reclaim obsolete files from small regions. It also adds compaction options to `ADMIN COMPACT_REGION`.

### 👍 Highlights

#### Strict-window compaction no longer duplicates rows

Strict-window compaction (`ADMIN COMPACT_TABLE(..., 'strict_window')`) re-parsed the time index name as an unquoted SQL identifier, so a mixed-case name such as `"EventTime"` or a name containing a dot matched no column. The window filter was dropped, and every output window received all rows of an input file that spanned a window boundary ([#11090](https://github.com/GreptimeTeam/greptimedb/pull/11090)). Automatic compaction does not use strict windows and was unaffected. Append-mode tables return the extra copies in queries; other tables deduplicate them on read. Upgrading does not rewrite files written before the fix.

#### Recovery from dropped Metasrv connections

If a metadata range or batch read encounters a retryable connection error and time remains before the request deadline, the client retries once. It tries another Metasrv peer or opens a fresh connection to the sole configured address, such as a load balancer ([#11245](https://github.com/GreptimeTeam/greptimedb/pull/11245)). Track retries with the `greptime_meta_client_read_retries_total` counter.

#### Garbage collection for small regions

When automatic garbage collection is enabled (`[gc] enable = true` on Metasrv; off by default), the region size estimate excludes files removed by compaction, so small regions could stay below `min_region_size_threshold` (default 100 MiB) even as obsolete files accumulated. Regions with pending file removals now qualify regardless of size, subject to the existing cooldown, scoring, and per-table limits ([#11336](https://github.com/GreptimeTeam/greptimedb/pull/11336)).

#### Per-region compaction options

`ADMIN COMPACT_REGION` now accepts the same optional compaction type and options as `ADMIN COMPACT_TABLE` ([#10931](https://github.com/GreptimeTeam/greptimedb/pull/10931)). For example, `ADMIN COMPACT_REGION(4398046511105, 'strict_window', 'window=3600');` compacts a single region using one-hour windows.

### 🐛 Bug Fixes

* fix(repartition): settle only the regions a merge refusal names by [@discord9](https://github.com/discord9) in [#10931](https://github.com/GreptimeTeam/greptimedb/pull/10931)
* fix(meta-client): retry store reads on unavailable connections by [@WenyXu](https://github.com/WenyXu) in [#11245](https://github.com/GreptimeTeam/greptimedb/pull/11245)
* fix(meta-srv): consider small regions with pending file removals for GC by [@discord9](https://github.com/discord9) in [#11336](https://github.com/GreptimeTeam/greptimedb/pull/11336)
* fix(mito): keep the time index name verbatim in strict-window bounds by [@discord9](https://github.com/discord9) in [#11090](https://github.com/GreptimeTeam/greptimedb/pull/11090)

**Full changelog**: https://github.com/GreptimeTeam/greptimedb/compare/v1.3.2...v1.3.3

## New Contributors

* [@yutianjiang39](https://github.com/yutianjiang39) made their first contribution in [#10840](https://github.com/GreptimeTeam/greptimedb/pull/10840)

## All Contributors

We would like to thank the following contributors from the GreptimeDB community:

[@WenyXu](https://github.com/WenyXu), [@discord9](https://github.com/discord9), [@yutianjiang39](https://github.com/yutianjiang39)
