---
keywords: [release, GreptimeDB, changelog, v1.4.0-beta.2]
description: GreptimeDB v1.4.0-beta.2 Changelog
date: 2026-12-21
---
# v1.4.0-beta.2

Release date: December 21, 2026

GreptimeDB v1.4.0-beta.2, the second preview of v1.4, extends the experimental native PromQL and Narthex paths, adds metadata-driven Prometheus discovery, and adds export timing and import schema checks. Try it on non-production data and tell us what breaks.

### 👍 Highlights

#### Narthex (experimental)

Narthex now ingests, flushes and compacts through its series indexes, writes new sample layouts without embedded sparse keys, and prunes discovery by per-series time bounds ([#11202](https://github.com/GreptimeTeam/greptimedb/pull/11202), [#11373](https://github.com/GreptimeTeam/greptimedb/pull/11373), [#11449](https://github.com/GreptimeTeam/greptimedb/pull/11449), [#11219](https://github.com/GreptimeTeam/greptimedb/pull/11219)). Create a table in the format:

```sql
CREATE TABLE cpu (ts TIMESTAMP TIME INDEX, host STRING PRIMARY KEY, cpu DOUBLE)
  ENGINE=metric WITH (physical_metric_table='true', sst_format='narthex');
```

#### Native PromQL (experimental)

`SET query.experimental_native_promql = true;` (or the per-request `query.experimental_native_promql` option) runs compatible PromQL on the native engine, which now runs the partial stage of splittable aggregates on the regions ([#11151](https://github.com/GreptimeTeam/greptimedb/pull/11151)), with per-step quantile windows, nested evaluation grids and value-ordered instant `topk`/`bottomk` ([#11230](https://github.com/GreptimeTeam/greptimedb/pull/11230), [#11195](https://github.com/GreptimeTeam/greptimedb/pull/11195), [#11176](https://github.com/GreptimeTeam/greptimedb/pull/11176)). Off by default.

#### Prometheus discovery and compatibility

With the native path on, `/v1/prometheus/api/v1/labels`, `/series` and `/label/<name>/values` read Narthex metadata instead of evaluating PromQL on a time grid, selectable per request with `experimental_narthex` ([#11275](https://github.com/GreptimeTeam/greptimedb/pull/11275), [#11204](https://github.com/GreptimeTeam/greptimedb/pull/11204)). Native discovery returns only authorized Narthex metrics: Flat tables in the same database remain queryable with ordinary PromQL but do not appear in discovery, and `/series` requires `match[]`. The API also returns each series once, omits NULL tags, accepts POST requests with a non-form Content-Type, and rejects invalid `query_range` steps and ranges whose end precedes their start ([#11155](https://github.com/GreptimeTeam/greptimedb/pull/11155), [#11154](https://github.com/GreptimeTeam/greptimedb/pull/11154), [#11438](https://github.com/GreptimeTeam/greptimedb/pull/11438), [#11052](https://github.com/GreptimeTeam/greptimedb/pull/11052)).

#### Aggregates from file metadata

By default, eligible ungrouped `COUNT(*)`, `COUNT(ts)`, `MIN(ts)` and `MAX(ts)` queries use SST metadata, where `ts` is the time index, combining proven file bounds with a residual scan for memtables and overlapping files ([#11037](https://github.com/GreptimeTeam/greptimedb/pull/11037), [#11038](https://github.com/GreptimeTeam/greptimedb/pull/11038), [#11036](https://github.com/GreptimeTeam/greptimedb/pull/11036)). Queries with `DISTINCT`, `FILTER`, `ORDER BY`, or `MIN`/`MAX` over another column do not qualify; each region scan fetches at most 128 footers missing from memory caches, and `region_engine.mito.experimental_metadata_aggr = false` scans instead.

#### Export and import v2

`export-v2` now logs where its time goes: per-chunk COPY wall and server time, rows, bytes and finalize time, per-job first-batch latency, scan wait and write time, plus the host that ran each COPY ([#11212](https://github.com/GreptimeTeam/greptimedb/pull/11212), [#11213](https://github.com/GreptimeTeam/greptimedb/pull/11213), [#11248](https://github.com/GreptimeTeam/greptimedb/pull/11248)); `import-v2 --dry-run` warns about target schema differences in columns, types, keys and engines ([#11324](https://github.com/GreptimeTeam/greptimedb/pull/11324)). Exports assemble Parquet row groups and admit buffered batches when memory is free ([#11333](https://github.com/GreptimeTeam/greptimedb/pull/11333), [#11454](https://github.com/GreptimeTeam/greptimedb/pull/11454)).

#### Write and cluster reliability

The optional table pending-rows worker no longer drops acknowledged rows on shutdown, concurrent updates to a row in a `last_non_null` table keep acknowledged values by applying each batch in sequence order, and Flight `DoPut` no longer loses errors when its response channel is full ([#11425](https://github.com/GreptimeTeam/greptimedb/pull/11425), [#11463](https://github.com/GreptimeTeam/greptimedb/pull/11463), [#11428](https://github.com/GreptimeTeam/greptimedb/pull/11428)). Ingestion fixes cover OTLP stale markers, Loki labels shadowing fixed log columns and `%26` in InfluxDB credentials ([#11425](https://github.com/GreptimeTeam/greptimedb/pull/11425)); new metric tables created with `skip_wal` keep a WAL for their metadata, and garbage collection no longer acknowledges skipped work or races with repartition ([#11307](https://github.com/GreptimeTeam/greptimedb/pull/11307), [#10602](https://github.com/GreptimeTeam/greptimedb/pull/10602), [#11350](https://github.com/GreptimeTeam/greptimedb/pull/11350)).

#### Object store WAL (experimental)

Datanodes and standalone write their WAL to an object store with:

```toml
[wal]
provider = "experimental_object_store"
```

New upload metrics and an `Object Store WAL` row with an Upload Queue panel in the bundled Grafana dashboard show the upload queue ([#11141](https://github.com/GreptimeTeam/greptimedb/pull/11141)). A restart now replays each object once for a batch of regions instead of once per region ([#11360](https://github.com/GreptimeTeam/greptimedb/pull/11360)). `wal.ack_mode` defaults to `durable`; `enqueued` returns before durability and a crash loses the unpersisted backlog.

#### Dashboard

The bundled dashboard moves to [v0.14.10](https://github.com/GreptimeTeam/dashboard/releases/tag/v0.14.10). Table Query, Logs Query and Traces Query now load more results as you scroll. Retrying a failed page preserves the rows already loaded ([#697](https://github.com/GreptimeTeam/dashboard/pull/697)), and Table Query result tabs can jump to their statement with Show in editor ([#695](https://github.com/GreptimeTeam/dashboard/pull/695)).

#### Other new features

* `information_schema.session_variables` reports session state, MySQL compatibility constants and `query.*` options ([#10631](https://github.com/GreptimeTeam/greptimedb/pull/10631)).
* Filter pushdown into MySQL external tables ([#11171](https://github.com/GreptimeTeam/greptimedb/pull/11171)).
* The opt-in PromQL rollup cache now admits `increase`, `avg_over_time`, other window-local aggregations and multi-source expressions ([#10894](https://github.com/GreptimeTeam/greptimedb/pull/10894)).
* `GREPTIME_PRELOAD_SST_ON_INGEST=false` skips preloading newly ingested SSTs ([#11297](https://github.com/GreptimeTeam/greptimedb/pull/11297)).

### Upgrade and compatibility notes

**Breaking changes affect Narthex data, SQL results and mixed-version upgrades; compaction also fails on a missing input file by default.**

* **Breaking: Narthex identity and file layouts changed.** `__tsid` uses XXH3-128 instead of FxHash, series index files are version 2, and new sample layouts omit sparse keys ([#11119](https://github.com/GreptimeTeam/greptimedb/pull/11119), [#11219](https://github.com/GreptimeTeam/greptimedb/pull/11219), [#11373](https://github.com/GreptimeTeam/greptimedb/pull/11373)); existing rows are not migrated, exemplar identities change, older binaries reject the new sample layouts, and mixed-version Narthex writes are unsupported. **Action:** Back up existing Narthex tables and re-ingest their data into new tables to use a consistent series identity.
* **Breaking: Narthex tables partition only on identity columns.** `CREATE TABLE` rejects explicit partition columns, `ALTER TABLE` accepts only `(__table_id)` or `(__table_id, __tsid)` in that order, and compacting an inherited file whose rule needs ordinary labels fails with `missing partition tag` ([#11466](https://github.com/GreptimeTeam/greptimedb/pull/11466), [#11441](https://github.com/GreptimeTeam/greptimedb/pull/11441)). Create Narthex tables without ordinary-label partition rules and recreate existing label-partitioned tables.
* **Breaking: `count(DISTINCT 1)` returns 1 on non-empty input and 0 on empty input**, not the number of distinct timestamps; a view that stored `count(DISTINCT *)` as `count(DISTINCT 1)` must be recreated ([#11146](https://github.com/GreptimeTeam/greptimedb/pull/11146)).
* **Breaking: an unknown procedure ID returns `404`/`1013`** (gRPC `NotFound`) instead of `400`/`1004`; an older frontend shows an internal error instead, and a missing state does not prove the procedure was never submitted ([#11184](https://github.com/GreptimeTeam/greptimedb/pull/11184)).
* **Breaking: the region sketch RPC wire layout changed**; mixed-version peers do not interoperate, so pause sketch queries during a mixed-version upgrade ([#11198](https://github.com/GreptimeTeam/greptimedb/pull/11198)).
* **Compaction fails on a missing input SST by default.** `GREPTIME_QUERY_IGNORE_FILE_NOT_FOUND=true` remains an emergency switch, but with it queries may return partial results and compaction may drop the missing file's rows; do not enable it unless you accept that data loss ([#11186](https://github.com/GreptimeTeam/greptimedb/pull/11186), [#11197](https://github.com/GreptimeTeam/greptimedb/pull/11197)).
* **Metasrv legacy maintenance routes are available again by opt-in on the RPC port** for GreptimeDB Operator v0.4.3's `GET /admin/maintenance`: set `GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE=true` and restart each metasrv ([#11226](https://github.com/GreptimeTeam/greptimedb/pull/11226)).
* **`min_std_deviation` explicitly set below `1ms` fails metasrv startup** with `enable_region_failover = true`; the `100ms` default is unaffected ([#11144](https://github.com/GreptimeTeam/greptimedb/pull/11144)).

### Try it

* Binaries: [GitHub release v1.4.0-beta.2](https://github.com/GreptimeTeam/greptimedb/releases/tag/v1.4.0-beta.2).
* Docker: `docker pull greptime/greptimedb:v1.4.0-beta.2`.
* Feedback: [GitHub issues](https://github.com/GreptimeTeam/greptimedb/issues) or [Slack](https://greptime.com/slack).
* Defaults and behavior may change before v1.4.0.

### 🚀 Features

* feat(mito2): allow queries to skip missing SSTs by [@WenyXu](https://github.com/WenyXu) in [#11186](https://github.com/GreptimeTeam/greptimedb/pull/11186)
* feat(mito): prepare time-index MIN and MAX from SST bounds by [@Aumnertic](https://github.com/Aumnertic) in [#11037](https://github.com/GreptimeTeam/greptimedb/pull/11037)
* feat(query): optimize ungrouped time-index MIN and MAX with SST metadata by [@Aumnertic](https://github.com/Aumnertic) in [#11038](https://github.com/GreptimeTeam/greptimedb/pull/11038)
* feat(log-store): add object store WAL upload metrics and dashboard row by [@fengjiachun](https://github.com/fengjiachun) in [#11141](https://github.com/GreptimeTeam/greptimedb/pull/11141)
* feat(metric-engine): use XXH3-128 for the Narthex TSID by [@discord9](https://github.com/discord9) in [#11119](https://github.com/GreptimeTeam/greptimedb/pull/11119)
* feat(mito2): allow altering the remote compaction option by [@WenyXu](https://github.com/WenyXu) in [#11156](https://github.com/GreptimeTeam/greptimedb/pull/11156)
* feat(mito): write paired Narthex SSTs and honor bulk admission sequences by [@sunng87](https://github.com/sunng87) in [#11143](https://github.com/GreptimeTeam/greptimedb/pull/11143)
* feat(store-api): query sketch items and share group diagnostics by [@WenyXu](https://github.com/WenyXu) in [#11198](https://github.com/GreptimeTeam/greptimedb/pull/11198)
* feat(servers): support the Narthex option for label metadata queries by [@discord9](https://github.com/discord9) in [#11204](https://github.com/GreptimeTeam/greptimedb/pull/11204)
* feat(cli): report where export-v2 spends its time by [@fengjiachun](https://github.com/fengjiachun) in [#11213](https://github.com/GreptimeTeam/greptimedb/pull/11213)
* feat(query): broadcast the outer join whose probe side it keeps by [@discord9](https://github.com/discord9) in [#10927](https://github.com/GreptimeTeam/greptimedb/pull/10927)
* feat(mito2): support indexed Narthex ingest, flush and compaction by [@WenyXu](https://github.com/WenyXu) in [#11202](https://github.com/GreptimeTeam/greptimedb/pull/11202)
* feat(operator): log where COPY DATABASE TO spends its time by [@fengjiachun](https://github.com/fengjiachun) in [#11212](https://github.com/GreptimeTeam/greptimedb/pull/11212)
* feat(mito2): write Narthex pairs without local index managers by [@sunng87](https://github.com/sunng87) in [#11228](https://github.com/GreptimeTeam/greptimedb/pull/11228)
* feat: report the host that ran each export-v2 COPY by [@fengjiachun](https://github.com/fengjiachun) in [#11248](https://github.com/GreptimeTeam/greptimedb/pull/11248)
* feat(log-store): submit a WAL batch and await its outcome separately by [@fengjiachun](https://github.com/fengjiachun) in [#11220](https://github.com/GreptimeTeam/greptimedb/pull/11220)
* feat(mito2): gate SST preloading on ingest with an environment variable by [@paomian](https://github.com/paomian) in [#11297](https://github.com/GreptimeTeam/greptimedb/pull/11297)
* feat: update dashboard to v0.14.10 by [@sunchanglong](https://github.com/sunchanglong) in [#11402](https://github.com/GreptimeTeam/greptimedb/pull/11402)
* feat(export): add row-group parquet file assembler and export memory by [@fengjiachun](https://github.com/fengjiachun) in [#11333](https://github.com/GreptimeTeam/greptimedb/pull/11333)
* feat(cli): report target schema mismatches in import-v2 dry runs by [@wildchaser1703](https://github.com/wildchaser1703) in [#11324](https://github.com/GreptimeTeam/greptimedb/pull/11324)
* feat(skill): resolve Linux targets for development images on macOS by [@WenyXu](https://github.com/WenyXu) in [#11446](https://github.com/GreptimeTeam/greptimedb/pull/11446)
* feat(mito2): ingest Narthex sample windows with a shared index by [@evenyag](https://github.com/evenyag) in [#11449](https://github.com/GreptimeTeam/greptimedb/pull/11449)
* feat(mito2): support remote Narthex series index compaction by [@v0y4g3r](https://github.com/v0y4g3r) in [#11372](https://github.com/GreptimeTeam/greptimedb/pull/11372)
* feat(mito2): estimate scan row bounds from resident metadata by [@Aumnertic](https://github.com/Aumnertic) in [#11187](https://github.com/GreptimeTeam/greptimedb/pull/11187)
* feat(catalog): add information_schema.session_variables table by [@LiuQhahah](https://github.com/LiuQhahah) in [#10631](https://github.com/GreptimeTeam/greptimedb/pull/10631)
* feat(promql): cache window-local expressions across named sources by [@discord9](https://github.com/discord9) in [#10894](https://github.com/GreptimeTeam/greptimedb/pull/10894)
* feat: push down filters to relational external tables by [@tian1220A](https://github.com/tian1220A) in [#11171](https://github.com/GreptimeTeam/greptimedb/pull/11171)
* feat(query): bind catalog-backed table functions asynchronously by [@WenyXu](https://github.com/WenyXu) in [#11234](https://github.com/GreptimeTeam/greptimedb/pull/11234)
* feat(servers): discover Prometheus series and labels across metrics by [@discord9](https://github.com/discord9) in [#11275](https://github.com/GreptimeTeam/greptimedb/pull/11275)

### 🐛 Bug Fixes

* refactor(auth): decouple authentication from schema admission by [@shuiyisong](https://github.com/shuiyisong) in [#11128](https://github.com/GreptimeTeam/greptimedb/pull/11128)
* chore(deps): bump promql-parser to 0.11.2 by [@discord9](https://github.com/discord9) in [#11273](https://github.com/GreptimeTeam/greptimedb/pull/11273)
* fix(promql): scale native histograms by a per-point scalar instead of failing the query by [@discord9](https://github.com/discord9) in [#10812](https://github.com/GreptimeTeam/greptimedb/pull/10812)
* fix(metric-engine): reject rows whose value count differs from the schema by [@WenyXu](https://github.com/WenyXu) in [#10970](https://github.com/GreptimeTeam/greptimedb/pull/10970)
* fix(gc): fail route discovery instead of silently skipping a table by [@discord9](https://github.com/discord9) in [#11137](https://github.com/GreptimeTeam/greptimedb/pull/11137)
* fix(mito2): correct disk cache accounting and fix the recovery race by [@evenyag](https://github.com/evenyag) in [#11076](https://github.com/GreptimeTeam/greptimedb/pull/11076)
* fix(operator): drop exemplars whose source cannot be resolved instead of failing the batch by [@dayan02dev](https://github.com/dayan02dev) in [#11167](https://github.com/GreptimeTeam/greptimedb/pull/11167)
* fix(query)!: stop rewriting explicit COUNT(DISTINCT 1) to the time index by [@killme2008](https://github.com/killme2008) in [#11146](https://github.com/GreptimeTeam/greptimedb/pull/11146)
* fix(gc): remove the directory of a dropped region once its SSTs are gone by [@killme2008](https://github.com/killme2008) in [#11148](https://github.com/GreptimeTeam/greptimedb/pull/11148)
* fix(frontend): keep the newer span when a rollup fill is older than the resident one by [@killme2008](https://github.com/killme2008) in [#11165](https://github.com/GreptimeTeam/greptimedb/pull/11165)
* fix(meta-srv): send Clear before initializing region failure detectors by [@fengjiachun](https://github.com/fengjiachun) in [#11157](https://github.com/GreptimeTeam/greptimedb/pull/11157)
* fix(mito): allow remote compaction to publish during alter by [@WenyXu](https://github.com/WenyXu) in [#11183](https://github.com/GreptimeTeam/greptimedb/pull/11183)
* fix(datanode): keep the leases notifier across heartbeat reconnects by [@killme2008](https://github.com/killme2008) in [#11164](https://github.com/GreptimeTeam/greptimedb/pull/11164)
* fix(meta)!: return not found for unknown procedure IDs by [@WenyXu](https://github.com/WenyXu) in [#11184](https://github.com/GreptimeTeam/greptimedb/pull/11184)
* fix(meta-srv): reject sub-millisecond failure detector min_std_deviation by [@fengjiachun](https://github.com/fengjiachun) in [#11144](https://github.com/GreptimeTeam/greptimedb/pull/11144)
* fix(store-api): remove sketch query size limits by [@WenyXu](https://github.com/WenyXu) in [#11140](https://github.com/GreptimeTeam/greptimedb/pull/11140)
* fix(mito2): fork a bulk memtable without waiting for its merge by [@fengjiachun](https://github.com/fengjiachun) in [#11147](https://github.com/GreptimeTeam/greptimedb/pull/11147)
* fix(meta): discard broken MySQL election sessions and back off retries by [@WenyXu](https://github.com/WenyXu) in [#11130](https://github.com/GreptimeTeam/greptimedb/pull/11130)
* fix(promql): order instant topk and bottomk results by value by [@discord9](https://github.com/discord9) in [#11176](https://github.com/GreptimeTeam/greptimedb/pull/11176)
* fix(promql): read series frames for segments above region merges by [@discord9](https://github.com/discord9) in [#11177](https://github.com/GreptimeTeam/greptimedb/pull/11177)
* fix(servers): describe the procedure id row of ddl submitted with wait = false by [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) in [#11193](https://github.com/GreptimeTeam/greptimedb/pull/11193)
* fix(promql): reject invalid query_range steps and an end before start by [@dayan02dev](https://github.com/dayan02dev) in [#11052](https://github.com/GreptimeTeam/greptimedb/pull/11052)
* fix(servers): return string literals from Prometheus instant queries by [@discord9](https://github.com/discord9) in [#11178](https://github.com/GreptimeTeam/greptimedb/pull/11178)
* fix(servers): preserve dotted SHOW VARIABLES names in Postgres extended queries by [@Morgan279](https://github.com/Morgan279) in [#11170](https://github.com/GreptimeTeam/greptimedb/pull/11170)
* fix(servers): omit NULL tags from Prometheus series results by [@dayan02dev](https://github.com/dayan02dev) in [#11154](https://github.com/GreptimeTeam/greptimedb/pull/11154)
* fix(flow): accept stacked filters over a scan in the incremental aggregate rewrite by [@discord9](https://github.com/discord9) in [#11089](https://github.com/GreptimeTeam/greptimedb/pull/11089)
* fix(meta-srv): do not treat a GC retry tombstone as a GC requirement by [@discord9](https://github.com/discord9) in [#11136](https://github.com/GreptimeTeam/greptimedb/pull/11136)
* fix(query): preserve global DISTINCT keys across outer projections by [@QuakeWang](https://github.com/QuakeWang) in [#11158](https://github.com/GreptimeTeam/greptimedb/pull/11158)
* fix(mito2): fail compaction on a missing input SST by [@v0y4g3r](https://github.com/v0y4g3r) in [#11197](https://github.com/GreptimeTeam/greptimedb/pull/11197)
* fix(deps): upgrade tokio to 1.53.3 to resolve RUSTSEC-2026-0386 by [@fengys1996](https://github.com/fengys1996) in [#11223](https://github.com/GreptimeTeam/greptimedb/pull/11223)
* build(object-store): upgrade OpenDAL to 0.60 by [@WenyXu](https://github.com/WenyXu) in [#11208](https://github.com/GreptimeTeam/greptimedb/pull/11208)
* fix(meta): make legacy RPC maintenance endpoints opt-in by [@WenyXu](https://github.com/WenyXu) in [#11226](https://github.com/GreptimeTeam/greptimedb/pull/11226)
* fix: use the current standard offset for the default range ALIGN TO origin by [@vishalkotak](https://github.com/vishalkotak) in [#10860](https://github.com/GreptimeTeam/greptimedb/pull/10860)
* fix: return an error for invalid decimal types in gRPC column types by [@dayan02dev](https://github.com/dayan02dev) in [#10951](https://github.com/GreptimeTeam/greptimedb/pull/10951)
* fix(common-datasource): split PackedWriter locks around Upload::open by [@SleepyChaos](https://github.com/SleepyChaos) in [#11142](https://github.com/GreptimeTeam/greptimedb/pull/11142)
* fix(stat): collect cgroup v1 CPU/memory limit and usage metrics by [@daviderli614](https://github.com/daviderli614) in [#11244](https://github.com/GreptimeTeam/greptimedb/pull/11244)
* fix(servers): omit metric names from scalar PromQL range results by [@discord9](https://github.com/discord9) in [#11175](https://github.com/GreptimeTeam/greptimedb/pull/11175)
* fix(promql): order equal instant values by label set by [@discord9](https://github.com/discord9) in [#11194](https://github.com/GreptimeTeam/greptimedb/pull/11194)
* fix(promql): preserve evaluation grids across nested query stages by [@discord9](https://github.com/discord9) in [#11195](https://github.com/GreptimeTeam/greptimedb/pull/11195)
* fix(query): reject stale distributed plans after repartition by [@discord9](https://github.com/discord9) in [#11209](https://github.com/GreptimeTeam/greptimedb/pull/11209)
* fix: use procedure status to detect repartition completion by [@yutianjiang39](https://github.com/yutianjiang39) in [#10840](https://github.com/GreptimeTeam/greptimedb/pull/10840)
* fix(sql): preserve WITH clauses when formatting SQL statements by [@WenyXu](https://github.com/WenyXu) in [#11304](https://github.com/GreptimeTeam/greptimedb/pull/11304)
* fix(meta-client): retry store reads on unavailable connections by [@WenyXu](https://github.com/WenyXu) in [#11245](https://github.com/GreptimeTeam/greptimedb/pull/11245)
* fix(common-recordbatch): push down literal IN on tag and timestamp columns by [@discord9](https://github.com/discord9) in [#11085](https://github.com/GreptimeTeam/greptimedb/pull/11085)
* fix(meta-srv): stop acknowledging skipped GCs as fully listed by [@discord9](https://github.com/discord9) in [#10602](https://github.com/GreptimeTeam/greptimedb/pull/10602)
* fix(mito2): preserve index coverage during Narthex series merges by [@WenyXu](https://github.com/WenyXu) in [#11339](https://github.com/GreptimeTeam/greptimedb/pull/11339)
* fix(meta-srv): consider small regions with pending file removals for GC by [@discord9](https://github.com/discord9) in [#11336](https://github.com/GreptimeTeam/greptimedb/pull/11336)
* fix(meta-srv): serialize batch GC with same-table repartition by [@discord9](https://github.com/discord9) in [#11350](https://github.com/GreptimeTeam/greptimedb/pull/11350)
* fix(mito2): allow series index compaction during ordinary edits by [@v0y4g3r](https://github.com/v0y4g3r) in [#11361](https://github.com/GreptimeTeam/greptimedb/pull/11361)
* fix(metric-engine): wait for durable metadata in logical region DDL by [@fengjiachun](https://github.com/fengjiachun) in [#11306](https://github.com/GreptimeTeam/greptimedb/pull/11306)
* fix(mito2): rebuild stale Narthex series indexes during maintenance by [@evenyag](https://github.com/evenyag) in [#11352](https://github.com/GreptimeTeam/greptimedb/pull/11352)
* fix(meta): split etcd batch get when the response exceeds the size limit by [@iSparshP](https://github.com/iSparshP) in [#10947](https://github.com/GreptimeTeam/greptimedb/pull/10947)
* fix(servers): evaluate native multi-metric PromQL requests once by [@discord9](https://github.com/discord9) in [#11231](https://github.com/GreptimeTeam/greptimedb/pull/11231)
* fix(metric-engine): resolve current physical table name in logical DDL by [@discord9](https://github.com/discord9) in [#11310](https://github.com/GreptimeTeam/greptimedb/pull/11310)
* fix(promql): evaluate quantile windows with per-step parameters by [@discord9](https://github.com/discord9) in [#11230](https://github.com/GreptimeTeam/greptimedb/pull/11230)
* fix: keep a WAL for the metadata of metric tables created with skip_wal by [@fengjiachun](https://github.com/fengjiachun) in [#11307](https://github.com/GreptimeTeam/greptimedb/pull/11307)
* fix(promql): avoid false zero-byte rejections and skip label no-ops by [@discord9](https://github.com/discord9) in [#10534](https://github.com/GreptimeTeam/greptimedb/pull/10534)
* fix(servers): allow Prometheus POST requests with non-form Content-Type by [@pcbeingused33](https://github.com/pcbeingused33) in [#11438](https://github.com/GreptimeTeam/greptimedb/pull/11438)
* fix(promql): keep a single histogram's negative-zero sum in sum/avg by [@dayan02dev](https://github.com/dayan02dev) in [#11169](https://github.com/GreptimeTeam/greptimedb/pull/11169)
* fix(query): fold timestamp literals of prepared INSERT in UTC sessions by [@dayan02dev](https://github.com/dayan02dev) in [#11168](https://github.com/GreptimeTeam/greptimedb/pull/11168)
* fix(query): respect projection and limit boundaries in range pruning by [@QuakeWang](https://github.com/QuakeWang) in [#11294](https://github.com/GreptimeTeam/greptimedb/pull/11294)
* fix(pprof): set the profiler blocklist only where pprof provides it by [@pkubaj](https://github.com/pkubaj) in [#11411](https://github.com/GreptimeTeam/greptimedb/pull/11411)
* fix(promql): simplify grouped match-all label matchers like the plain spelling by [@Huxley93](https://github.com/Huxley93) in [#10587](https://github.com/GreptimeTeam/greptimedb/pull/10587)
* fix(telemetry): release retention state lock during directory I/O by [@SleepyChaos](https://github.com/SleepyChaos) in [#11300](https://github.com/GreptimeTeam/greptimedb/pull/11300)
* fix(table): reject repartition column hints on physical metric tables by [@WenyXu](https://github.com/WenyXu) in [#11407](https://github.com/GreptimeTeam/greptimedb/pull/11407)
* fix(operator): preserve row attribution across write routing by [@lczllx](https://github.com/lczllx) in [#11371](https://github.com/GreptimeTeam/greptimedb/pull/11371)
* fix(mito2): retain Narthex labels through sample expiration and handle TSID collisions by [@evenyag](https://github.com/evenyag) in [#11441](https://github.com/GreptimeTeam/greptimedb/pull/11441)
* fix(table): reject non-NULL tag defaults on sparse Mito tables by [@xingzihai](https://github.com/xingzihai) in [#11053](https://github.com/GreptimeTeam/greptimedb/pull/11053)
* fix(servers): return each series once from the Prometheus series API by [@dayan02dev](https://github.com/dayan02dev) in [#11155](https://github.com/GreptimeTeam/greptimedb/pull/11155)
* fix(export): admit batches at once while there is free memory by [@fengjiachun](https://github.com/fengjiachun) in [#11454](https://github.com/GreptimeTeam/greptimedb/pull/11454)
* fix(mito2): write last_non_null batches in sequence order by [@fengjiachun](https://github.com/fengjiachun) in [#11463](https://github.com/GreptimeTeam/greptimedb/pull/11463)
* fix(time): format negative fractional seconds in ISO 8601 intervals by [@xingzihai](https://github.com/xingzihai) in [#11256](https://github.com/GreptimeTeam/greptimedb/pull/11256)
* fix(sql): keep quoted names delimited when displaying statements by [@dayan02dev](https://github.com/dayan02dev) in [#11153](https://github.com/GreptimeTeam/greptimedb/pull/11153)
* fix(mito2): pack small Narthex compaction batches into IPC pages by [@paomian](https://github.com/paomian) in [#11415](https://github.com/GreptimeTeam/greptimedb/pull/11415)
* fix(telemetry): compile retention test helpers only on unix by [@fengjiachun](https://github.com/fengjiachun) in [#11490](https://github.com/GreptimeTeam/greptimedb/pull/11490)
* fix(servers): fix ingestion protocol and table batcher bugs by [@killme2008](https://github.com/killme2008) in [#11425](https://github.com/GreptimeTeam/greptimedb/pull/11425)
* fix(servers): stop dropping Flight DoPut responses when the channel is full by [@killme2008](https://github.com/killme2008) in [#11428](https://github.com/GreptimeTeam/greptimedb/pull/11428)
* fix(partition): preserve equality predicates across range splits by [@WenyXu](https://github.com/WenyXu) in [#11468](https://github.com/GreptimeTeam/greptimedb/pull/11468)
* fix(metric-engine): limit hint restrictions and KLL defaults to Narthex by [@WenyXu](https://github.com/WenyXu) in [#11488](https://github.com/GreptimeTeam/greptimedb/pull/11488)
* fix(operator): restrict Narthex physical table partition keys by [@WenyXu](https://github.com/WenyXu) in [#11466](https://github.com/GreptimeTeam/greptimedb/pull/11466)

### ⚡ Performance

* perf(mito2): cut the per-block cost of adapting narthex sample blocks by [@discord9](https://github.com/discord9) in [#11110](https://github.com/GreptimeTeam/greptimedb/pull/11110)
* perf(mito2): filter Narthex memtable blocks by primary key before decoding by [@killme2008](https://github.com/killme2008) in [#11181](https://github.com/GreptimeTeam/greptimedb/pull/11181)
* perf(query): run splittable native PromQL aggregates' partial stage on regions by [@killme2008](https://github.com/killme2008) in [#11151](https://github.com/GreptimeTeam/greptimedb/pull/11151)
* perf(query): push empty projections through MergeScan by [@killme2008](https://github.com/killme2008) in [#11145](https://github.com/GreptimeTeam/greptimedb/pull/11145)
* perf(mito2): build Narthex dictionaries from sparse labels by [@evenyag](https://github.com/evenyag) in [#11191](https://github.com/GreptimeTeam/greptimedb/pull/11191)
* perf(mito): avoid quadratic tag lookups in Narthex series scans and merges by [@discord9](https://github.com/discord9) in [#11206](https://github.com/GreptimeTeam/greptimedb/pull/11206)
* perf(mito2): prune Narthex discovery by per-series time bounds by [@killme2008](https://github.com/killme2008) in [#11219](https://github.com/GreptimeTeam/greptimedb/pull/11219)
* perf(mito2): read narthex series payload in windows while merging by [@v0y4g3r](https://github.com/v0y4g3r) in [#11240](https://github.com/GreptimeTeam/greptimedb/pull/11240)
* perf(index): reduce allocations in inverted index reads and builds by [@killme2008](https://github.com/killme2008) in [#11236](https://github.com/GreptimeTeam/greptimedb/pull/11236)
* perf(datanode): use static dispatch for heartbeat handler futures by [@WenyXu](https://github.com/WenyXu) in [#11281](https://github.com/GreptimeTeam/greptimedb/pull/11281)
* perf(cmd): share the async App adapter across built-in commands by [@WenyXu](https://github.com/WenyXu) in [#11282](https://github.com/GreptimeTeam/greptimedb/pull/11282)
* perf(mito2): reuse the thread zstd context and drop dictionary clones by [@v0y4g3r](https://github.com/v0y4g3r) in [#11264](https://github.com/GreptimeTeam/greptimedb/pull/11264)
* perf(mito2): apply durable WAL appends without blocking the worker by [@fengjiachun](https://github.com/fengjiachun) in [#11258](https://github.com/GreptimeTeam/greptimedb/pull/11258)
* perf(mito2): merge Narthex series indexes without sparse keys by [@v0y4g3r](https://github.com/v0y4g3r) in [#11284](https://github.com/GreptimeTeam/greptimedb/pull/11284)
* perf(mito): reuse parquet footer reads for deferred offset indexes by [@killme2008](https://github.com/killme2008) in [#11334](https://github.com/GreptimeTeam/greptimedb/pull/11334)
* perf(mito2): share file metadata across region edits and staging by [@WenyXu](https://github.com/WenyXu) in [#11347](https://github.com/GreptimeTeam/greptimedb/pull/11347)
* perf(mito2): parallelize checkpoint, delta and staging blob transfers by [@WenyXu](https://github.com/WenyXu) in [#11317](https://github.com/GreptimeTeam/greptimedb/pull/11317)
* perf(mito2): cancel unpublished checkpoints on staging entry by [@WenyXu](https://github.com/WenyXu) in [#11348](https://github.com/GreptimeTeam/greptimedb/pull/11348)
* perf(mito2): reuse the committed local manifest for remapping by [@WenyXu](https://github.com/WenyXu) in [#11344](https://github.com/GreptimeTeam/greptimedb/pull/11344)
* perf(mito2): stream remapped manifests into bounded staging uploads by [@WenyXu](https://github.com/WenyXu) in [#11345](https://github.com/GreptimeTeam/greptimedb/pull/11345)
* perf(mito2): replay each object of the object store WAL with one read by [@fengjiachun](https://github.com/fengjiachun) in [#11360](https://github.com/GreptimeTeam/greptimedb/pull/11360)
* perf(mito2): encode the file inventory once per region split by [@WenyXu](https://github.com/WenyXu) in [#11346](https://github.com/GreptimeTeam/greptimedb/pull/11346)
* perf(query): push down native PromQL aggregates on both binary operands by [@discord9](https://github.com/discord9) in [#11271](https://github.com/GreptimeTeam/greptimedb/pull/11271)
* perf(mito2): parallelize JSON conversion for large manifest file sets by [@WenyXu](https://github.com/WenyXu) in [#11367](https://github.com/GreptimeTeam/greptimedb/pull/11367)
* perf(promql): select regional topk and bottomk candidates before global ranking by [@discord9](https://github.com/discord9) in [#11286](https://github.com/GreptimeTeam/greptimedb/pull/11286)
* perf(mito2): reuse Zstd compressors for small series index columns by [@paomian](https://github.com/paomian) in [#11354](https://github.com/GreptimeTeam/greptimedb/pull/11354)
* perf(mito2): limit ingested file preload concurrency and bandwidth by [@v0y4g3r](https://github.com/v0y4g3r) in [#11305](https://github.com/GreptimeTeam/greptimedb/pull/11305)
* perf(mito): reuse overlapping Parquet tail reads for deferred indexes by [@killme2008](https://github.com/killme2008) in [#11377](https://github.com/GreptimeTeam/greptimedb/pull/11377)
* perf(mito2): submit each Narthex series block in one write by [@evenyag](https://github.com/evenyag) in [#11388](https://github.com/GreptimeTeam/greptimedb/pull/11388)
* perf(mito2): skip pruned ranges in cache and add bulk-once read policy by [@fengjiachun](https://github.com/fengjiachun) in [#11335](https://github.com/GreptimeTeam/greptimedb/pull/11335)
* perf(mito2): use direct tag ordinal lookup for compact column IDs by [@paomian](https://github.com/paomian) in [#11386](https://github.com/GreptimeTeam/greptimedb/pull/11386)
* perf(mito2): size and encode Narthex blocks by active tags by [@evenyag](https://github.com/evenyag) in [#11387](https://github.com/GreptimeTeam/greptimedb/pull/11387)
* perf(mito): open Narthex sample files concurrently by [@killme2008](https://github.com/killme2008) in [#11378](https://github.com/GreptimeTeam/greptimedb/pull/11378)
* perf(mito2): index encoded Narthex dictionary bytes in place by [@evenyag](https://github.com/evenyag) in [#11389](https://github.com/GreptimeTeam/greptimedb/pull/11389)
* perf(export): stream metric logical tables from one unordered scan by [@fengjiachun](https://github.com/fengjiachun) in [#11343](https://github.com/GreptimeTeam/greptimedb/pull/11343)
* perf(mito2): identify Narthex samples by table ID and TSID by [@evenyag](https://github.com/evenyag) in [#11373](https://github.com/GreptimeTeam/greptimedb/pull/11373)
* perf(mito2): reduce manifest I/O and memory usage during repartition by [@WenyXu](https://github.com/WenyXu) in [#11391](https://github.com/GreptimeTeam/greptimedb/pull/11391)
* perf(export): encode string tags as runs by [@fengjiachun](https://github.com/fengjiachun) in [#11453](https://github.com/GreptimeTeam/greptimedb/pull/11453)
* perf(mito2): coalesce projected reads for full Narthex samples scans by [@WenyXu](https://github.com/WenyXu) in [#11400](https://github.com/GreptimeTeam/greptimedb/pull/11400)
* perf(query): scan metric tables in key order and report progress by [@fengjiachun](https://github.com/fengjiachun) in [#11455](https://github.com/GreptimeTeam/greptimedb/pull/11455)
* perf(export): split the bytes of mostly distinct floats by [@fengjiachun](https://github.com/fengjiachun) in [#11457](https://github.com/GreptimeTeam/greptimedb/pull/11457)
* perf(export): close tables once the scan has passed them by [@fengjiachun](https://github.com/fengjiachun) in [#11456](https://github.com/GreptimeTeam/greptimedb/pull/11456)
* perf(mito2): remove common-function from production dependencies by [@WenyXu](https://github.com/WenyXu) in [#11481](https://github.com/GreptimeTeam/greptimedb/pull/11481)
* perf(promql): place regional subtrees bottom up from route proofs by [@discord9](https://github.com/discord9) in [#11321](https://github.com/GreptimeTeam/greptimedb/pull/11321)

### ◀️ Revert

* revert: remove selected Narthex and PromQL fast paths by [@evenyag](https://github.com/evenyag) in [#11162](https://github.com/GreptimeTeam/greptimedb/pull/11162)

**Full changelog**: https://github.com/GreptimeTeam/greptimedb/compare/v1.4.0-beta.1...v1.4.0-beta.2

## New Contributors

* [@SleepyChaos](https://github.com/SleepyChaos) made their first contribution in [#11300](https://github.com/GreptimeTeam/greptimedb/pull/11300)
* [@Huxley93](https://github.com/Huxley93) made their first contribution in [#10587](https://github.com/GreptimeTeam/greptimedb/pull/10587)
* [@pkubaj](https://github.com/pkubaj) made their first contribution in [#11411](https://github.com/GreptimeTeam/greptimedb/pull/11411)
* [@wildchaser1703](https://github.com/wildchaser1703) made their first contribution in [#11324](https://github.com/GreptimeTeam/greptimedb/pull/11324)
* [@iSparshP](https://github.com/iSparshP) made their first contribution in [#10947](https://github.com/GreptimeTeam/greptimedb/pull/10947)
* [@yutianjiang39](https://github.com/yutianjiang39) made their first contribution in [#10840](https://github.com/GreptimeTeam/greptimedb/pull/10840)
* [@Morgan279](https://github.com/Morgan279) made their first contribution in [#11170](https://github.com/GreptimeTeam/greptimedb/pull/11170)

## All Contributors

We would like to thank the following contributors from the GreptimeDB community:

[@Aumnertic](https://github.com/Aumnertic), [@Huxley93](https://github.com/Huxley93), [@LiuQhahah](https://github.com/LiuQhahah), [@Morgan279](https://github.com/Morgan279), [@QuakeWang](https://github.com/QuakeWang), [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL), [@SleepyChaos](https://github.com/SleepyChaos), [@WenyXu](https://github.com/WenyXu), [@daviderli614](https://github.com/daviderli614), [@dayan02dev](https://github.com/dayan02dev), [@discord9](https://github.com/discord9), [@evenyag](https://github.com/evenyag), [@fengjiachun](https://github.com/fengjiachun), [@fengys1996](https://github.com/fengys1996), [@iSparshP](https://github.com/iSparshP), [@killme2008](https://github.com/killme2008), [@lczllx](https://github.com/lczllx), [@paomian](https://github.com/paomian), [@pcbeingused33](https://github.com/pcbeingused33), [@pkubaj](https://github.com/pkubaj), [@shuiyisong](https://github.com/shuiyisong), [@sunchanglong](https://github.com/sunchanglong), [@sunng87](https://github.com/sunng87), [@tian1220A](https://github.com/tian1220A), [@v0y4g3r](https://github.com/v0y4g3r), [@vishalkotak](https://github.com/vishalkotak), [@wildchaser1703](https://github.com/wildchaser1703), [@xingzihai](https://github.com/xingzihai), [@yutianjiang39](https://github.com/yutianjiang39)
