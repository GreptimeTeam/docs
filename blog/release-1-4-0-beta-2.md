---
keywords: [release, GreptimeDB, changelog, v1.4.0-beta.2]
description: GreptimeDB v1.4.0-beta.2 Changelog
date: 2026-12-21
---
# v1.4.0-beta.2

Release date: December 21, 2026

GreptimeDB v1.4.0-beta.2 speeds up metric exports and the experimental native PromQL engine, and fixes bugs that lost writes or returned incomplete query results. Try it on non-production data and report any problems you find.

### 👍 Highlights

#### Native PromQL engine (experimental)

To try the engine, add `experimental_narthex=true` to the Prometheus Remote Write URL and to Prometheus query API requests, for example through the custom query parameters of a Grafana data source. Use a new database, even if you already tried the engine in beta.1:

```yaml
remote_write:
  - url: http://localhost:4000/v1/prometheus/write?db=narthex&experimental_narthex=true
```

The tables are created on the first write and use the `narthex` storage format. If you create tables with SQL, set `sst_format = 'narthex'` on the metric physical table.

Datanodes now compute partial results for aggregations such as `sum by (job) (rate(x[5m]))` instead of sending raw samples to the frontend. They do the same for each side of a ratio between two aggregations ([#11271](https://github.com/GreptimeTeam/greptimedb/pull/11271)). In a dashboard benchmark on one machine with two regions, p50 latency of 7-day panels fell from 92.6 ms to 58.3 ms and server CPU time fell by 31%. The p50 latency of 24-hour panels stayed at about 30 ms ([#11151](https://github.com/GreptimeTeam/greptimedb/pull/11151)).

With `experimental_narthex=true`, `/labels`, `/label/<name>/values`, and `/series` find series that fall between evaluation steps, and one `/series` request can match several metrics. Only metrics stored in the `narthex` format are listed ([#11275](https://github.com/GreptimeTeam/greptimedb/pull/11275), [#11204](https://github.com/GreptimeTeam/greptimedb/pull/11204)).

#### Faster metric exports

`export-v2 create --pack-metric-data` now reads all metric tables in one scan and encodes them in parallel. On a 16-vCPU AWS instance, exporting 7.25 billion rows in 739 tables (64 GiB) to local disk as a single stream took 84 s, compared with 1,539 s before these changes. The two results come from separate benchmark runs ([#11343](https://github.com/GreptimeTeam/greptimedb/pull/11343), [#11453](https://github.com/GreptimeTeam/greptimedb/pull/11453), [#11455](https://github.com/GreptimeTeam/greptimedb/pull/11455), [#11456](https://github.com/GreptimeTeam/greptimedb/pull/11456), [#11457](https://github.com/GreptimeTeam/greptimedb/pull/11457)).

`import-v2 --dry-run` now warns when an existing target table differs from the snapshot, for example when it lacks a column whose data the import would drop ([#11324](https://github.com/GreptimeTeam/greptimedb/pull/11324)).

#### Fixes for lost writes and missing results

* Concurrent updates to one row of a `last_non_null` table could leave an older value in place of the latest one. The fix writes each batch in order, which can slow down heavy concurrent writes to a single region ([#11463](https://github.com/GreptimeTeam/greptimedb/pull/11463)).
* An Arrow Flight bulk write could report success after a batch failed, if the client was slow to read responses. It now returns an error ([#11428](https://github.com/GreptimeTeam/greptimedb/pull/11428)).
* After a crash, logical tables on a metric physical table with `skip_wal` could fail all reads and writes with `RegionId ... not found`. The fix applies to physical tables created in this release or later; it doesn't repair existing ones ([#11307](https://github.com/GreptimeTeam/greptimedb/pull/11307)).
* With `PENDING_ROWS_BATCH_SYNC=false`, a shutdown dropped rows that were acknowledged but still queued ([#11425](https://github.com/GreptimeTeam/greptimedb/pull/11425)).
* In Loki pushes without a pipeline, a label named `line` replaced the log line ([#11425](https://github.com/GreptimeTeam/greptimedb/pull/11425)).
* Queries on partitioned tables could miss rows if a subquery gave another column the name of a partition column ([#11294](https://github.com/GreptimeTeam/greptimedb/pull/11294)), or if the table was repartitioned after the query was planned ([#11209](https://github.com/GreptimeTeam/greptimedb/pull/11209)).
* Garbage collection could delete a data file still in use if the table was repartitioned at the same time ([#11350](https://github.com/GreptimeTeam/greptimedb/pull/11350)).
* In beta.1, a flush could block writes to a region until a background memtable merge finished ([#11147](https://github.com/GreptimeTeam/greptimedb/pull/11147)).

#### Faster `MIN` and `MAX` on the time index

`SELECT MIN(ts), MAX(ts) FROM t` now reads file metadata and scans only recent or overlapping data, where `ts` is the time index. `COUNT(*)` has worked this way since beta.1. The optimization is on by default and applies to queries without `GROUP BY` ([#11037](https://github.com/GreptimeTeam/greptimedb/pull/11037), [#11038](https://github.com/GreptimeTeam/greptimedb/pull/11038)). To turn it off for all three functions, set `region_engine.mito.experimental_metadata_aggr = false`.

#### Prometheus API compatibility

`/series` returns each series once and leaves out NULL labels. A request for 1,000 series over 24 hours returns 1,000 entries instead of 288,000 ([#11155](https://github.com/GreptimeTeam/greptimedb/pull/11155), [#11154](https://github.com/GreptimeTeam/greptimedb/pull/11154)). Query endpoints accept POST requests with a non-form `Content-Type`, and `query_range` rejects an invalid step or an end before the start ([#11438](https://github.com/GreptimeTeam/greptimedb/pull/11438), [#11052](https://github.com/GreptimeTeam/greptimedb/pull/11052)).

#### Dashboard v0.14.10

Table Query, Logs Query, and Traces Query load more results as you scroll, and retrying a failed page keeps the rows already loaded ([dashboard#697](https://github.com/GreptimeTeam/dashboard/pull/697)). In Table Query, **Show in editor** on a result tab jumps to the statement that produced the result ([dashboard#695](https://github.com/GreptimeTeam/dashboard/pull/695)).

#### Other new features

* The opt-in PromQL rollup cache covers `increase`, `avg_over_time`, more aggregations, and expressions over several metrics ([#10894](https://github.com/GreptimeTeam/greptimedb/pull/10894)).
* Supported filters on MySQL external tables run in MySQL, so GreptimeDB no longer reads every row ([#11171](https://github.com/GreptimeTeam/greptimedb/pull/11171)).
* `information_schema.session_variables` shows session settings and `query.*` options ([#10631](https://github.com/GreptimeTeam/greptimedb/pull/10631)).

### Upgrade and compatibility notes

**If you used the native PromQL engine in beta.1, re-ingest its data into a new database. For other deployments, check the changes to `count(DISTINCT 1)`, procedure status codes, and missing data files.**

* **Breaking: data written by the native PromQL engine in beta.1 is not migrated.** Series IDs changed, so writing to an existing database splits each series in two. Re-ingest the data into a new database. Don't run beta.1 and beta.2 nodes together for these writes: beta.1 can't read the new files ([#11119](https://github.com/GreptimeTeam/greptimedb/pull/11119), [#11373](https://github.com/GreptimeTeam/greptimedb/pull/11373)).
* **Breaking: `narthex` tables can't be partitioned by ordinary labels.** `CREATE TABLE` rejects partition columns on these tables, and compaction can fail on existing ones partitioned by label. Recreate those tables without partition columns ([#11466](https://github.com/GreptimeTeam/greptimedb/pull/11466), [#11441](https://github.com/GreptimeTeam/greptimedb/pull/11441)).
* **Breaking: exemplar series IDs changed.** Until old exemplars expire, a series can appear as two groups. If you join exemplars to samples on `__tsid` in SQL, join on the table ID and labels instead ([#11119](https://github.com/GreptimeTeam/greptimedb/pull/11119)).
* **Breaking: `count(DISTINCT 1)` returns 1, or 0 for empty input.** It previously returned the number of distinct timestamps. Recreate views that use `count(DISTINCT *)`, because earlier versions stored it as `count(DISTINCT 1)` ([#11146](https://github.com/GreptimeTeam/greptimedb/pull/11146)).
* **Breaking: looking up an unknown procedure ID returns HTTP `404` with code `1013`** (gRPC `NotFound`) instead of `400` with code `1004`. Update clients that check for the old codes ([#11184](https://github.com/GreptimeTeam/greptimedb/pull/11184)).
* **Compaction fails when a data file is missing.** Previously, compaction dropped that file's rows without an error. `GREPTIME_QUERY_IGNORE_FILE_NOT_FOUND=true` skips missing files in queries and compaction, but queries can return partial results and compaction permanently drops the rows. Use it only in an emergency ([#11197](https://github.com/GreptimeTeam/greptimedb/pull/11197), [#11186](https://github.com/GreptimeTeam/greptimedb/pull/11186)).
* **GreptimeDB Operator v0.4.3 needs an extra setting on metasrv.** The operator calls maintenance endpoints that beta.1 removed from the gRPC port. Set `GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE=true` on each metasrv and restart it ([#11226](https://github.com/GreptimeTeam/greptimedb/pull/11226)).
* **Metasrv refuses to start if region failover is on and `min_std_deviation` is below `1ms`.** The default, `100ms`, is unaffected ([#11144](https://github.com/GreptimeTeam/greptimedb/pull/11144)).

### Try it

* Docker: `docker pull greptime/greptimedb:v1.4.0-beta.2`. Binaries are attached to the [GitHub release](https://github.com/GreptimeTeam/greptimedb/releases/tag/v1.4.0-beta.2).
* Feedback: [GitHub issues](https://github.com/GreptimeTeam/greptimedb/issues) or [Slack](https://greptime.com/slack).
* Defaults and behavior may change before v1.4.0.

### 🚀 Features

* feat(mito2): allow queries to skip missing SSTs by [@WenyXu](https://github.com/WenyXu) in [#11186](https://github.com/GreptimeTeam/greptimedb/pull/11186)
* feat(mito): prepare time-index MIN and MAX from SST bounds by [@Aumnertic](https://github.com/Aumnertic) in [#11037](https://github.com/GreptimeTeam/greptimedb/pull/11037)
* feat(query): optimize ungrouped time-index MIN and MAX with SST metadata by [@Aumnertic](https://github.com/Aumnertic) in [#11038](https://github.com/GreptimeTeam/greptimedb/pull/11038)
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
* perf(mito2): merge Narthex series indexes without sparse keys by [@v0y4g3r](https://github.com/v0y4g3r) in [#11284](https://github.com/GreptimeTeam/greptimedb/pull/11284)
* perf(mito): reuse parquet footer reads for deferred offset indexes by [@killme2008](https://github.com/killme2008) in [#11334](https://github.com/GreptimeTeam/greptimedb/pull/11334)
* perf(mito2): share file metadata across region edits and staging by [@WenyXu](https://github.com/WenyXu) in [#11347](https://github.com/GreptimeTeam/greptimedb/pull/11347)
* perf(mito2): parallelize checkpoint, delta and staging blob transfers by [@WenyXu](https://github.com/WenyXu) in [#11317](https://github.com/GreptimeTeam/greptimedb/pull/11317)
* perf(mito2): cancel unpublished checkpoints on staging entry by [@WenyXu](https://github.com/WenyXu) in [#11348](https://github.com/GreptimeTeam/greptimedb/pull/11348)
* perf(mito2): reuse the committed local manifest for remapping by [@WenyXu](https://github.com/WenyXu) in [#11344](https://github.com/GreptimeTeam/greptimedb/pull/11344)
* perf(mito2): stream remapped manifests into bounded staging uploads by [@WenyXu](https://github.com/WenyXu) in [#11345](https://github.com/GreptimeTeam/greptimedb/pull/11345)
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

* [@SleepyChaos](https://github.com/SleepyChaos) made their first contribution in [#11142](https://github.com/GreptimeTeam/greptimedb/pull/11142)
* [@Huxley93](https://github.com/Huxley93) made their first contribution in [#10587](https://github.com/GreptimeTeam/greptimedb/pull/10587)
* [@pkubaj](https://github.com/pkubaj) made their first contribution in [#11411](https://github.com/GreptimeTeam/greptimedb/pull/11411)
* [@wildchaser1703](https://github.com/wildchaser1703) made their first contribution in [#11324](https://github.com/GreptimeTeam/greptimedb/pull/11324)
* [@iSparshP](https://github.com/iSparshP) made their first contribution in [#10947](https://github.com/GreptimeTeam/greptimedb/pull/10947)
* [@yutianjiang39](https://github.com/yutianjiang39) made their first contribution in [#10840](https://github.com/GreptimeTeam/greptimedb/pull/10840)
* [@Morgan279](https://github.com/Morgan279) made their first contribution in [#11170](https://github.com/GreptimeTeam/greptimedb/pull/11170)

## All Contributors

We would like to thank the following contributors from the GreptimeDB community:

[@Aumnertic](https://github.com/Aumnertic), [@Huxley93](https://github.com/Huxley93), [@LiuQhahah](https://github.com/LiuQhahah), [@Morgan279](https://github.com/Morgan279), [@QuakeWang](https://github.com/QuakeWang), [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL), [@SleepyChaos](https://github.com/SleepyChaos), [@WenyXu](https://github.com/WenyXu), [@daviderli614](https://github.com/daviderli614), [@dayan02dev](https://github.com/dayan02dev), [@discord9](https://github.com/discord9), [@evenyag](https://github.com/evenyag), [@fengjiachun](https://github.com/fengjiachun), [@fengys1996](https://github.com/fengys1996), [@iSparshP](https://github.com/iSparshP), [@killme2008](https://github.com/killme2008), [@lczllx](https://github.com/lczllx), [@paomian](https://github.com/paomian), [@pcbeingused33](https://github.com/pcbeingused33), [@pkubaj](https://github.com/pkubaj), [@shuiyisong](https://github.com/shuiyisong), [@sunchanglong](https://github.com/sunchanglong), [@sunng87](https://github.com/sunng87), [@tian1220A](https://github.com/tian1220A), [@v0y4g3r](https://github.com/v0y4g3r), [@vishalkotak](https://github.com/vishalkotak), [@wildchaser1703](https://github.com/wildchaser1703), [@xingzihai](https://github.com/xingzihai), [@yutianjiang39](https://github.com/yutianjiang39)
