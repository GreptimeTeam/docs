---
keywords: [release, GreptimeDB, changelog, v1.3.2]
description: GreptimeDB v1.3.2 Changelog
date: 2026-11-30
---
# v1.3.2

Release date: November 30, 2026

GreptimeDB v1.3.2 fixes incorrect query results, deleted values reappearing, and precision loss during imports. It also adds controls for SQL access to remote object storage and corrects authorization checks.

### 👍 Highlights

#### Deleted values stay deleted

For tables using `last_non_null`, filtering and reinserting rows no longer exposes values from before a DELETE. The fixes cover flat-format reads, primary-key-format memtables, and field filtering over SSTs. DELETE also retains non-key partition values when routing requests to mito and metric tables.

#### Large string and binary fields

Flush and compaction choose smaller row groups for wide rows, addressing excessive compaction memory and Parquet decoding failures with large field values. Size estimates include decoded values, including estimates for older SSTs where size statistics are available. Row-group sizing targets 128 MiB based on average row width; it is not a hard limit for unevenly sized rows.

#### Exact numeric imports

`COPY FROM` preserves DECIMAL digits in CSV and JSON, and large BIGINT UNSIGNED values in JSON, instead of rounding through floating-point values. Values outside a DECIMAL column’s range now fail instead of silently becoming NULL.

#### Dashboard

Dashboard v0.14.7 keeps formatted timestamps from being clipped and respects fixed column widths when fitting tables to their containers. It also includes metric-editor tooltip and flow/table parsing fixes.

### Upgrade notes

* Do not run v1.3.2 alongside v1.1.x or earlier readers, or downgrade newly written data to those versions. New SST index segments can span row-group boundaries; readers must be v1.2.0 or later.
* Existing tables with primary key metadata reordered by an earlier ADD COLUMN are not automatically repaired. `ADMIN reconcile_table` restores table key order when region metadata is consistent; it does not rewrite SST data already encoded with a different key order.
* A merge repartition now rejects participating regions that still reference files created for another partition. Abort the repartition, compact the affected regions to materialize their files, and retry. Enterprise shared SSTs require table compaction.
* Review `query.remote_allowed_hosts` and `query.allow_server_credentials` on frontend, datanode, and standalone services when restricting SQL access to object storage. Defaults preserve unrestricted hosts and server-credential fallback; a configured host allowlist also disables HTTP redirects.

### Breaking changes

* With `user_provider` configured, frontend and standalone `/debug/*` requests require credentials. Update profiling and diagnostic scripts accordingly.
* COPY exports now require the registered `copy.to` read permission as well as write permission. Custom permission checkers for experimental metric exports must migrate grants from `database.export` to `copy.to`; permission failures are not bypassed by `continue_on_error`.
* Prometheus `prom_validation_mode = "unchecked"` now behaves like `lossy`: invalid UTF-8 is replaced with U+FFFD, preventing WAL records that cannot be replayed. The configuration value remains accepted.
* Reads of SSTs with mismatched dense primary key order now fail with `primary key has different prefix` instead of silently returning incorrect aggregates. Sparse primary keys are unaffected by this check.
* `COPY FROM` rejects out-of-range DECIMAL values instead of converting them to NULL. Explicit object-storage credentials must be complete and valid; GCS credentials must be service-account keys.

* fix(servers)!: validate UTF-8 in unchecked Prometheus validation mode by [@killme2008](https://github.com/killme2008) in [#10593](https://github.com/GreptimeTeam/greptimedb/pull/10593)

### 🚀 Features

* feat: update dashboard to v0.14.7 by [@sunchanglong](https://github.com/sunchanglong) in [#10551](https://github.com/GreptimeTeam/greptimedb/pull/10551)

### 🐛 Bug Fixes

* fix(recordbatch): treat -0.0 and +0.0 as equal in SimpleFilterEvaluator by [@dayan02dev](https://github.com/dayan02dev) in [#10443](https://github.com/GreptimeTeam/greptimedb/pull/10443)
* fix(servers): report the dryrun row limit instead of "data is required" by [@dayan02dev](https://github.com/dayan02dev) in [#10491](https://github.com/GreptimeTeam/greptimedb/pull/10491)
* fix(auth): enforce COPY export read and database table permissions by [@killme2008](https://github.com/killme2008) in [#10375](https://github.com/GreptimeTeam/greptimedb/pull/10375)
* fix(sql): keep column options in ALTER TABLE ADD COLUMN by [@killme2008](https://github.com/killme2008) in [#10556](https://github.com/GreptimeTeam/greptimedb/pull/10556)
* fix(table): restore dynamic statistics pruning for nullable keys by [@discord9](https://github.com/discord9) in [#10502](https://github.com/GreptimeTeam/greptimedb/pull/10502)
* fix(servers): require authentication for debug endpoints by [@killme2008](https://github.com/killme2008) in [#10592](https://github.com/GreptimeTeam/greptimedb/pull/10592)
* fix(datatypes): bounds-check Vector::get and get_ref by [@killme2008](https://github.com/killme2008) in [#10594](https://github.com/GreptimeTeam/greptimedb/pull/10594)
* fix(table): keep the primary key order when adding columns by [@killme2008](https://github.com/killme2008) in [#10591](https://github.com/GreptimeTeam/greptimedb/pull/10591)
* fix(query): correct filtering and ordering for file engine scans by [@fengys1996](https://github.com/fengys1996) in [#10547](https://github.com/GreptimeTeam/greptimedb/pull/10547)
* fix: keep exact DECIMAL and BIGINT UNSIGNED values in COPY FROM csv and json by [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) in [#10560](https://github.com/GreptimeTeam/greptimedb/pull/10560)
* fix(meta): preserve table column order and primary key indices during reconciliation by [@Tyagiquamar](https://github.com/Tyagiquamar) in [#10251](https://github.com/GreptimeTeam/greptimedb/pull/10251)
* fix(mito2): size old SSTs from size statistics and move the downgrade target to v1.2.0 by [@killme2008](https://github.com/killme2008) in [#10585](https://github.com/GreptimeTeam/greptimedb/pull/10585)
* fix(mito): refresh the removed-file count when GC clears its records by [@discord9](https://github.com/discord9) in [#10636](https://github.com/GreptimeTeam/greptimedb/pull/10636)
* fix(mito2): require a region to own its files before a remap by [@discord9](https://github.com/discord9) in [#10646](https://github.com/GreptimeTeam/greptimedb/pull/10646)
* fix(table): do not extract time range from mixed IN lists by [@discord9](https://github.com/discord9) in [#10357](https://github.com/GreptimeTeam/greptimedb/pull/10357)
* fix(mito2): treat a primary key order change as incompatible by [@discord9](https://github.com/discord9) in [#10326](https://github.com/GreptimeTeam/greptimedb/pull/10326)
* fix(mito): defer field filters for last_non_null scans by [@evenyag](https://github.com/evenyag) in [#10707](https://github.com/GreptimeTeam/greptimedb/pull/10707)
* fix(delete): route deletes using partition columns on value-partitioned tables by [@zaidrain06](https://github.com/zaidrain06) in [#10710](https://github.com/GreptimeTeam/greptimedb/pull/10710)
* fix(mito): keep deleted values out of flat last_non_null reads by [@dayan02dev](https://github.com/dayan02dev) in [#10726](https://github.com/GreptimeTeam/greptimedb/pull/10726)
* fix(mito): keep delete markers in time series memtable last_non_null dedup by [@vishalkotak](https://github.com/vishalkotak) in [#10717](https://github.com/GreptimeTeam/greptimedb/pull/10717)
* Add host allowlists and credential controls for remote object storage accessed through SQL by [@killme2008](https://github.com/killme2008), included in [#10627](https://github.com/GreptimeTeam/greptimedb/pull/10627).

### ⚡ Performance

* perf(mito2): bound row group bytes and skip statistics for large field values by [@killme2008](https://github.com/killme2008) in [#10528](https://github.com/GreptimeTeam/greptimedb/pull/10528)

## New Contributors

* [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) made their first contribution in [#10560](https://github.com/GreptimeTeam/greptimedb/pull/10560).
* [@dayan02dev](https://github.com/dayan02dev) made their first contribution in [#10443](https://github.com/GreptimeTeam/greptimedb/pull/10443).
* [@vishalkotak](https://github.com/vishalkotak) made their first contribution in [#10717](https://github.com/GreptimeTeam/greptimedb/pull/10717).
* [@zaidrain06](https://github.com/zaidrain06) made their first contribution in [#10710](https://github.com/GreptimeTeam/greptimedb/pull/10710).

## All Contributors

[@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL), [@Tyagiquamar](https://github.com/Tyagiquamar), [@dayan02dev](https://github.com/dayan02dev), [@discord9](https://github.com/discord9), [@evenyag](https://github.com/evenyag), [@fengys1996](https://github.com/fengys1996), [@killme2008](https://github.com/killme2008), [@sunchanglong](https://github.com/sunchanglong), [@vishalkotak](https://github.com/vishalkotak), [@zaidrain06](https://github.com/zaidrain06)

**Full changelog**: https://github.com/GreptimeTeam/greptimedb/compare/v1.3.1...v1.3.2
