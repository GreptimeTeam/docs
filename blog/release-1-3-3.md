---
keywords: [release, GreptimeDB, changelog, v1.3.3]
description: GreptimeDB v1.3.3 Changelog
date: 2026-12-18
---
# v1.3.3

Release date: December 18, 2026

GreptimeDB v1.3.3 fixes a compaction issue that could duplicate rows and improves the reliability of metadata reads in distributed deployments.

### 👍 Highlights

#### Strict-window compaction respects time index names

On tables with a mixed-case time index such as `"EventTime"`, strict-window compaction could write the same row to multiple time windows. Compaction now preserves the exact column name when filtering rows for each window. [#11090](https://github.com/GreptimeTeam/greptimedb/pull/11090)

#### Recovery from dropped Metasrv connections

If a connection fails during a metadata range or batch read, the client can retry once within the original timeout. It tries another Metasrv peer or reconnects to the sole configured address. Operators can track retries with `greptime_meta_client_read_retries_total`. [#11245](https://github.com/GreptimeTeam/greptimedb/pull/11245)

#### Garbage collection for small regions

Regions with obsolete files awaiting deletion can now qualify for automatic garbage collection even below the default 100 MiB size threshold. The usual scheduling limits and cooldown still apply. [#11336](https://github.com/GreptimeTeam/greptimedb/pull/11336)

#### Other new features

* `ADMIN COMPACT_REGION` now accepts the same compaction options as `ADMIN COMPACT_TABLE`. For example, `ADMIN COMPACT_REGION(4398046511105, 'strict_window', 'window=3600');` compacts a single region using one-hour windows. [#10931](https://github.com/GreptimeTeam/greptimedb/pull/10931)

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
