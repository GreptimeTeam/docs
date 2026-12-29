---
keywords: [release, GreptimeDB, changelog, v1.4.0-beta.3]
description: GreptimeDB v1.4.0-beta.3 Changelog
date: 2026-12-29
---
# v1.4.0-beta.3

Release date: December 29, 2026 (reissue; originally released December 26, 2026)

GreptimeDB v1.4.0-beta.3 fixes lost writes during restarts and incorrect results after flushes and repartitioning. Try the reissued build on non-production data and share your feedback.

### 👍 Highlights

#### Preventing lost writes and incorrect results

* During rolling restarts, Prometheus Remote Write and OTLP clients could discard batches when a temporarily unavailable region returned HTTP 400. These failures now return HTTP 503 so clients can retry. HTTP and gRPC servers wait up to three seconds for in-flight requests before stopping ([#11606](https://github.com/GreptimeTeam/greptimedb/pull/11606)).
* With Kafka WAL, a datanode crash before a flush could lose the first acknowledged write to an unprepared topic. GreptimeDB now prepares the topic pool before allocation, but cannot recover entries previously skipped at offset 0 ([#11622](https://github.com/GreptimeTeam/greptimedb/pull/11622)).
* Deleted rows could reappear after a flush in tables using `last_non_null` ([#11561](https://github.com/GreptimeTeam/greptimedb/pull/11561)). Repartitioning could also hide a newer write behind an older imported row with the same primary key and timestamp; the fix prevents new overwrites but does not restore earlier ones ([#11678](https://github.com/GreptimeTeam/greptimedb/pull/11678)).

#### Correctness for SQL and PromQL queries

* In a subquery or common table expression, `ORDER BY ... LIMIT n` could return up to `n` rows **per partition**. The limit now applies once across all partitions ([#11683](https://github.com/GreptimeTeam/greptimedb/pull/11683)).
* The default PromQL planner now applies `or` inside selectors such as `up{host="a" or host="b"}` instead of including unrelated series ([#11269](https://github.com/GreptimeTeam/greptimedb/pull/11269)). It also matches time columns in expressions such as `failed_tasks / total_tasks` when the two tables use different time-index names ([#11267](https://github.com/GreptimeTeam/greptimedb/pull/11267)).

#### Native PromQL engine (experimental)

Beta.2 Narthex databases remain readable without re-ingestion. To opt in, add `experimental_narthex=true` to both Prometheus Remote Write and query URLs, for example `/v1/prometheus/write?db=narthex&experimental_narthex=true`.

* With bit-packed samples and shared timestamps, median latency for a grouped sum of five-minute rates over 250,000 series and six hours fell from 516 ms to 263 ms, with 52% less CPU time per query. [The benchmark](https://github.com/GreptimeTeam/greptimedb/pull/11669) compared the encoding change with `main` at `7a13e48442` on an Apple M4 Max using 395 million fully cached samples.
* Prometheus Remote Write 2.0 and OTLP can route native histograms to companion tables ([#11605](https://github.com/GreptimeTeam/greptimedb/pull/11605)).

#### Default partitions for physical metric tables

New physical metric tables, including automatically created ones, now use 16 hash partitions by logical table ID when no partition settings or `repartition.column.hint` are supplied. Existing tables keep their layouts, and the default distributes logical tables rather than splitting an individual logical table. To choose a different count, set `metric_table_partitions` at creation. For example, to create 32 partitions, use `CREATE TABLE phy (ts TIMESTAMP TIME INDEX, val DOUBLE) ENGINE=metric WITH (physical_metric_table='true', metric_table_partitions='32')` ([#11451](https://github.com/GreptimeTeam/greptimedb/pull/11451), [#11611](https://github.com/GreptimeTeam/greptimedb/pull/11611)).

#### Arrow export over PostgreSQL COPY

PostgreSQL clients can export query results as an Arrow IPC stream that `pyarrow.ipc.open_stream` reads directly. The `COPY n` command tag counts messages, not rows ([#10913](https://github.com/GreptimeTeam/greptimedb/pull/10913)).

With `psql` configured to connect to GreptimeDB, run:

```bash
psql -X -c "COPY (SELECT 1) TO STDOUT WITH (FORMAT arrow)" > export.arrow
```

#### Prometheus lookback and query timeout

The instant and range query endpoints accept Prometheus `lookback_delta` and enforce `timeout`, for example `/v1/prometheus/api/v1/query?query=up&lookback_delta=1h&timeout=5s`. If both lookback parameters are supplied, `lookback` takes precedence; if neither is supplied, the default remains `5m` ([#11437](https://github.com/GreptimeTeam/greptimedb/pull/11437)). The query timeout is bounded by the request timeout when that is shorter ([#11703](https://github.com/GreptimeTeam/greptimedb/pull/11703)).

#### Other new features

* Query `information_schema.compaction_progress` to see how much data in each region and time window has reached level 1. It reports a fraction of bytes, not the completion percentage of a running task ([#11483](https://github.com/GreptimeTeam/greptimedb/pull/11483)).
* HTTP error responses now include `x-greptime-err-retry-hint`, for example `retryable` or `non_retryable` ([#11529](https://github.com/GreptimeTeam/greptimedb/pull/11529)).
* Set individual metadata cache entry limits with environment variables such as `GREPTIMEDB_TABLE_INFO_CACHE_MAX_ENTRIES=262144` ([#11532](https://github.com/GreptimeTeam/greptimedb/pull/11532)).
* On Linux, jemalloc background purging is enabled by default unless explicitly disabled with `MALLOC_CONF=background_thread:false` ([#11582](https://github.com/GreptimeTeam/greptimedb/pull/11582)).

### Upgrade and compatibility notes

**If you installed the December 26 build, download the replacement.** The December 26 and December 29 builds both report `v1.4.0-beta.3`. Run `SELECT build()` and check that the `commit` field starts with `f22555f4` for the reissue.

* **Check the query memory limit when replacing configuration files.** The new example files comment out `memory_pool_size = "50%"` under `[query]`, leaving query memory unlimited by default. Set it explicitly to retain the previous limit ([#11705](https://github.com/GreptimeTeam/greptimedb/pull/11705)).
* **Breaking:** **Update retry policies and alerts for HTTP 503.** Requests to a restarting or moving region can now return 503 instead of 400, 401, or 500. If a write succeeded before the connection failed, retrying it can duplicate rows in append-only tables ([#11606](https://github.com/GreptimeTeam/greptimedb/pull/11606)).
* **Breaking:** **Prometheus Remote Write v1 and v2 now omit empty ordinary series labels.** Existing rows and their series keys are unchanged, so a sender that continues writing `zone=""` can start a new series, `rate` or `increase` can miss the increment across the boundary, and SQL `WHERE zone = ''` no longer matches the new rows; account for the split in queries and dashboards ([#11485](https://github.com/GreptimeTeam/greptimedb/pull/11485)).
* **Breaking:** **Recreating physical metric tables from older DDL can change their partition layout.** Add `metric_table_partitions = '1'` to `WITH` to keep a single partition or if you plan to run `ALTER TABLE ... PARTITION ON COLUMNS` later ([#11611](https://github.com/GreptimeTeam/greptimedb/pull/11611)).
* **Breaking:** **Open-source builds no longer allow splitting physical metric tables by `__tsid`.** Use `__table_id` instead; merging partitions already split by `__tsid` remains allowed ([#11611](https://github.com/GreptimeTeam/greptimedb/pull/11611)).
* **Breaking:** **Previously ignored or lossy protocol input can now fail.** Fix fractional or out-of-range numeric parameters bound to integer types in PostgreSQL or MySQL, invalid HTTP `x-greptime-timezone` headers, malformed nonempty Arrow Flight `DoPut` metadata, and unsupported PostgreSQL `COPY TO STDOUT` options; invalid or zero Prometheus query timeouts are also rejected ([#11423](https://github.com/GreptimeTeam/greptimedb/pull/11423), [#11703](https://github.com/GreptimeTeam/greptimedb/pull/11703)).
* **Breaking:** **Error responses have changed.** Jaeger error `code` now uses the HTTP status code, and internal error details are masked in Elasticsearch bulk, Splunk HEC, and Jaeger responses; update clients that inspect them ([#11703](https://github.com/GreptimeTeam/greptimedb/pull/11703)).
* **Breaking:** **Compaction windows shorter than one second are rejected on CREATE and ALTER.** Existing regions with such a window still open but can panic on writes; change the table's `compaction.twcs.time_window` to at least `1s` ([#11702](https://github.com/GreptimeTeam/greptimedb/pull/11702)).
* **Check Kafka WAL topic availability.** A single unavailable topic can block allocation across the pool until activation succeeds. If table creation or repartitioning stalls, check that every topic has a leader ([#11622](https://github.com/GreptimeTeam/greptimedb/pull/11622)).

If you use the experimental native PromQL engine:

* **Breaking:** **Older datanodes, including the December 26 build, cannot read the new Narthex sample encodings or shared timestamps.** Keep maintenance mode enabled and avoid region migrations until all datanodes are upgraded. Do not downgrade after writing the new format ([#11669](https://github.com/GreptimeTeam/greptimedb/pull/11669)).
* **The default compaction window changes from `1d` to `12h`.** Existing regions without an explicit window use the new default when reopened. To keep the old window, run `ALTER TABLE <physical_table> SET 'compaction.twcs.time_window' = '1d'` ([#11625](https://github.com/GreptimeTeam/greptimedb/pull/11625)).
* **Native Prometheus metadata time filtering is approximate.** For Narthex metadata requests, a time range can include a series without a sample inside that range; do not use the result as an exact sample-time filter ([#11276](https://github.com/GreptimeTeam/greptimedb/pull/11276)).

If you store exemplars or native histograms:

* **Breaking:** **Historical exemplars in the pre-release shared `greptime_metrics_exemplars` table are no longer returned by the exemplar query API.** They are not deleted or automatically migrated; retain the old table if you need the historical data ([#11605](https://github.com/GreptimeTeam/greptimedb/pull/11605)).
* **Companion tables have independent table-level retention.** Changing a physical metric table's `ttl` does not update its histogram or exemplar companion tables; review their retention separately ([#11605](https://github.com/GreptimeTeam/greptimedb/pull/11605)).

### Try it

* Re-pull the same Docker tag if you downloaded the December 26 build: `docker pull greptime/greptimedb:v1.4.0-beta.3`. Binaries are attached to the [GitHub release](https://github.com/GreptimeTeam/greptimedb/releases/tag/v1.4.0-beta.3).
* Send feedback through [GitHub issues](https://github.com/GreptimeTeam/greptimedb/issues) or [Slack](https://greptime.com/slack). Defaults and behavior may change before v1.4.0.

### 🚀 Features
* feat(auth): filter metadata listings by caller and bind SQL targets by [@shuiyisong](https://github.com/shuiyisong) in [#11390](https://github.com/GreptimeTeam/greptimedb/pull/11390)
* feat(metric-engine): support table ID hash partitions at creation by [@WenyXu](https://github.com/WenyXu) in [#11451](https://github.com/GreptimeTeam/greptimedb/pull/11451)
* feat(operator): add write queue completion lifecycle by [@lczllx](https://github.com/lczllx) in [#11418](https://github.com/GreptimeTeam/greptimedb/pull/11418)
* feat(query): use Narthex series indexes for Prometheus metadata by [@discord9](https://github.com/discord9) in [#11276](https://github.com/GreptimeTeam/greptimedb/pull/11276)
* feat(mito2): persist Narthex extension indexes on samples files by [@v0y4g3r](https://github.com/v0y4g3r) in [#11504](https://github.com/GreptimeTeam/greptimedb/pull/11504)
* feat(memory): split a memory grant without releasing permits by [@paomian](https://github.com/paomian) in [#11470](https://github.com/GreptimeTeam/greptimedb/pull/11470)
* feat(query,mito2): add adaptive scan parallelism in ParallelizeScan by [@Aumnertic](https://github.com/Aumnertic) in [#11105](https://github.com/GreptimeTeam/greptimedb/pull/11105)
* feat(mito2): measure Narthex pair writes by stage by [@paomian](https://github.com/paomian) in [#11396](https://github.com/GreptimeTeam/greptimedb/pull/11396)
* feat(servers): expose retry hint in HTTP error response header by [@daviderli614](https://github.com/daviderli614) in [#11529](https://github.com/GreptimeTeam/greptimedb/pull/11529)
* feat(mito2): expose Narthex scan metrics in verbose explain by [@evenyag](https://github.com/evenyag) in [#11327](https://github.com/GreptimeTeam/greptimedb/pull/11327)
* feat(query): fetch join scan bounds in batches over Flight by [@Aumnertic](https://github.com/Aumnertic) in [#11188](https://github.com/GreptimeTeam/greptimedb/pull/11188)
* feat(cache): configure metadata cache entry limits per cache by [@paomian](https://github.com/paomian) in [#11532](https://github.com/GreptimeTeam/greptimedb/pull/11532)
* feat(mito2): add optional remote cache hooks and TWCS window routing by [@v0y4g3r](https://github.com/v0y4g3r) in [#11560](https://github.com/GreptimeTeam/greptimedb/pull/11560)
* feat(mito2): report region compaction progress by [@v0y4g3r](https://github.com/v0y4g3r) in [#11483](https://github.com/GreptimeTeam/greptimedb/pull/11483)
* feat(operator): add write queue admission lifecycle by [@lczllx](https://github.com/lczllx) in [#11419](https://github.com/GreptimeTeam/greptimedb/pull/11419)
* feat(meta-srv): age GC candidates inside a single score ordering by [@discord9](https://github.com/discord9) in [#10635](https://github.com/GreptimeTeam/greptimedb/pull/10635)
* feat(mito2): expose the file cache as a standalone local cache by [@v0y4g3r](https://github.com/v0y4g3r) in [#11556](https://github.com/GreptimeTeam/greptimedb/pull/11556)
* feat: enable jemalloc background threads by default and export more metrics by [@killme2008](https://github.com/killme2008) in [#11582](https://github.com/GreptimeTeam/greptimedb/pull/11582)
* feat(promql): return evaluated series frames over gRPC on request by [@MichaelScofield](https://github.com/MichaelScofield) in [#11569](https://github.com/GreptimeTeam/greptimedb/pull/11569)
* feat(sketch): support rank queries on Iceberg hash values by [@WenyXu](https://github.com/WenyXu) in [#11597](https://github.com/GreptimeTeam/greptimedb/pull/11597)
* feat(mito): expose merge inputs from serialized picker output by [@WenyXu](https://github.com/WenyXu) in [#11609](https://github.com/GreptimeTeam/greptimedb/pull/11609)
* feat(mito): support native Narthex sources in extension scans by [@WenyXu](https://github.com/WenyXu) in [#11600](https://github.com/GreptimeTeam/greptimedb/pull/11600)
* feat(postgres): support Arrow IPC COPY TO STDOUT by [@sunng87](https://github.com/sunng87) in [#10913](https://github.com/GreptimeTeam/greptimedb/pull/10913)
* feat(metric-engine): partition physical metric tables by table ID by default by [@killme2008](https://github.com/killme2008) in [#11611](https://github.com/GreptimeTeam/greptimedb/pull/11611)
* feat(mito2): store sample values and timestamps as bit-packed runs by [@killme2008](https://github.com/killme2008) in [#11669](https://github.com/GreptimeTeam/greptimedb/pull/11669)
* feat: route Narthex native histograms and exemplars to companion tables by [@shuiyisong](https://github.com/shuiyisong) in [#11605](https://github.com/GreptimeTeam/greptimedb/pull/11605)

### 🐛 Bug Fixes
* refactor(promql): share native rules and fix metadata label drops by [@killme2008](https://github.com/killme2008) in [#11434](https://github.com/GreptimeTeam/greptimedb/pull/11434)
* fix(query): require one region for bare same-table PromQL pairs by [@discord9](https://github.com/discord9) in [#11374](https://github.com/GreptimeTeam/greptimedb/pull/11374)
* fix(mito2): queue bulk inserts while entering staging by [@WenyXu](https://github.com/WenyXu) in [#11496](https://github.com/GreptimeTeam/greptimedb/pull/11496)
* fix(datatypes): show the path to unsupported native JSON types by [@Aumnertic](https://github.com/Aumnertic) in [#11028](https://github.com/GreptimeTeam/greptimedb/pull/11028)
* fix(servers): abort sketch queries when the region RPC is cancelled by [@WenyXu](https://github.com/WenyXu) in [#11521](https://github.com/GreptimeTeam/greptimedb/pull/11521)
* fix(common-meta): drop a logical table's region on the current leader by [@fengjiachun](https://github.com/fengjiachun) in [#11410](https://github.com/GreptimeTeam/greptimedb/pull/11410)
* fix(meta): allow early repartitioning of Parquet metric tables by [@WenyXu](https://github.com/WenyXu) in [#11531](https://github.com/GreptimeTeam/greptimedb/pull/11531)
* fix(datanode): reserve each region in overlapping GC requests by [@paomian](https://github.com/paomian) in [#11518](https://github.com/GreptimeTeam/greptimedb/pull/11518)
* fix(datanode): answer a drop of a deregistering region with RegionBusy by [@fengjiachun](https://github.com/fengjiachun) in [#11392](https://github.com/GreptimeTeam/greptimedb/pull/11392)
* fix(mito2): remove stale query counters when regions close by [@xingzihai](https://github.com/xingzihai) in [#11290](https://github.com/GreptimeTeam/greptimedb/pull/11290)
* fix(query): rewrite subquery scans during distributed fallback by [@kingrose99](https://github.com/kingrose99) in [#11515](https://github.com/GreptimeTeam/greptimedb/pull/11515)
* fix(catalog): filter physical tables shadowed by system overlays by [@shuiyisong](https://github.com/shuiyisong) in [#11514](https://github.com/GreptimeTeam/greptimedb/pull/11514)
* fix(catalog): bind semantic graph scans to execution caller context by [@shuiyisong](https://github.com/shuiyisong) in [#11492](https://github.com/GreptimeTeam/greptimedb/pull/11492)
* fix(servers-api): omit empty series labels in Prometheus remote write by [@discord9](https://github.com/discord9) in [#11485](https://github.com/GreptimeTeam/greptimedb/pull/11485)
* fix(promql): push aggregates through identity partitions by [@discord9](https://github.com/discord9) in [#11545](https://github.com/GreptimeTeam/greptimedb/pull/11545)
* fix(mito2): use Utf8 for JSON2 row writes and preserve bulk views by [@MichaelScofield](https://github.com/MichaelScofield) in [#11404](https://github.com/GreptimeTeam/greptimedb/pull/11404)
* fix(mito2): cancel uncommitted compaction units for staging by [@paomian](https://github.com/paomian) in [#11471](https://github.com/GreptimeTeam/greptimedb/pull/11471)
* fix(mito2): remove the temporary files of cancelled SST writes by [@fengjiachun](https://github.com/fengjiachun) in [#11547](https://github.com/GreptimeTeam/greptimedb/pull/11547)
* fix(servers): accept lookback_delta in Prometheus query endpoints by [@pcbeingused33](https://github.com/pcbeingused33) in [#11437](https://github.com/GreptimeTeam/greptimedb/pull/11437)
* fix(index): match empty keys in inverted index regex searches by [@xingzihai](https://github.com/xingzihai) in [#11257](https://github.com/GreptimeTeam/greptimedb/pull/11257)
* fix(promql): report NaN observations in native histogram queries by [@discord9](https://github.com/discord9) in [#11280](https://github.com/GreptimeTeam/greptimedb/pull/11280)
* fix(promql): preserve outer evaluation over empty subquery grids by [@discord9](https://github.com/discord9) in [#11224](https://github.com/GreptimeTeam/greptimedb/pull/11224)
* fix(promql): align single-value fields across discovered metrics by [@discord9](https://github.com/discord9) in [#11253](https://github.com/GreptimeTeam/greptimedb/pull/11253)
* fix(query): decline the scan-bounds fast path for non-leader reads by [@sunng87](https://github.com/sunng87) in [#11580](https://github.com/GreptimeTeam/greptimedb/pull/11580)
* fix(servers): preserve errors in expanded PromQL responses by [@discord9](https://github.com/discord9) in [#11533](https://github.com/GreptimeTeam/greptimedb/pull/11533)
* fix(servers): reject lossy parameter conversions, simplify PG wiring by [@killme2008](https://github.com/killme2008) in [#11423](https://github.com/GreptimeTeam/greptimedb/pull/11423)
* fix(mito2): bound series-index attempts and keep maintenance state by [@v0y4g3r](https://github.com/v0y4g3r) in [#11476](https://github.com/GreptimeTeam/greptimedb/pull/11476)
* fix(promql): authorize selectors read from aggregation parameters by [@discord9](https://github.com/discord9) in [#11309](https://github.com/GreptimeTeam/greptimedb/pull/11309)
* fix(promql): align timestamp units across discovered metrics by [@discord9](https://github.com/discord9) in [#11254](https://github.com/GreptimeTeam/greptimedb/pull/11254)
* fix(metric-engine): route metric writes by TSID and reuse sparse keys by [@WenyXu](https://github.com/WenyXu) in [#11458](https://github.com/GreptimeTeam/greptimedb/pull/11458)
* fix(mito2): merge Narthex files above the TWCS output size by [@killme2008](https://github.com/killme2008) in [#11588](https://github.com/GreptimeTeam/greptimedb/pull/11588)
* fix(promql): allow dynamic scalar broadcasts over composed histograms by [@discord9](https://github.com/discord9) in [#11577](https://github.com/GreptimeTeam/greptimedb/pull/11577)
* fix(mito2): reject bound staging edits that outlive their staging session by [@discord9](https://github.com/discord9) in [#10941](https://github.com/GreptimeTeam/greptimedb/pull/10941)
* fix(meta-srv): preserve heartbeat leases during leader changes by [@WenyXu](https://github.com/WenyXu) in [#11601](https://github.com/GreptimeTeam/greptimedb/pull/11601)
* fix(promql): resolve native grouping keys against series labels by [@discord9](https://github.com/discord9) in [#11602](https://github.com/GreptimeTeam/greptimedb/pull/11602)
* fix(cli): replace the local snapshot manifest atomically by [@fengjiachun](https://github.com/fengjiachun) in [#11474](https://github.com/GreptimeTeam/greptimedb/pull/11474)
* fix(query): refresh stale leader routes before the first batch by [@WenyXu](https://github.com/WenyXu) in [#11616](https://github.com/GreptimeTeam/greptimedb/pull/11616)
* fix(mito2): accept rows near the time index limits with any time window by [@fengjiachun](https://github.com/fengjiachun) in [#11513](https://github.com/GreptimeTeam/greptimedb/pull/11513)
* fix(mito2): keep deleted rows out of last_non_null scans after flush by [@Aumnertic](https://github.com/Aumnertic) in [#11561](https://github.com/GreptimeTeam/greptimedb/pull/11561)
* fix: keep writes retryable across rolling restarts by [@killme2008](https://github.com/killme2008) in [#11606](https://github.com/GreptimeTeam/greptimedb/pull/11606)
* fix(mito2): account for shared Arrow buffers in bulk memtables by [@MichaelScofield](https://github.com/MichaelScofield) in [#11614](https://github.com/GreptimeTeam/greptimedb/pull/11614)
* fix(file-engine): use per-region lifecycle locks by [@SleepyChaos](https://github.com/SleepyChaos) in [#11612](https://github.com/GreptimeTeam/greptimedb/pull/11612)
* fix(ddl): normalize storage option keys and values by [@shuiyisong](https://github.com/shuiyisong) in [#11634](https://github.com/GreptimeTeam/greptimedb/pull/11634)
* fix(query): keep distinct RANGE groups separate on hash collisions by [@xingzihai](https://github.com/xingzihai) in [#11266](https://github.com/GreptimeTeam/greptimedb/pull/11266)
* fix(promql): compare full label and time keys for vector or by [@xingzihai](https://github.com/xingzihai) in [#11268](https://github.com/GreptimeTeam/greptimedb/pull/11268)
* fix(promql): apply or filters inside selectors in the default planner by [@xingzihai](https://github.com/xingzihai) in [#11269](https://github.com/GreptimeTeam/greptimedb/pull/11269)
* fix(mito2): fix five read, write buffer, WAL, index cache and manifest bugs by [@killme2008](https://github.com/killme2008) in [#11585](https://github.com/GreptimeTeam/greptimedb/pull/11585)
* fix(meta): fix COMMENT ON recovery, reconciliation rescans and DDL panics by [@killme2008](https://github.com/killme2008) in [#11589](https://github.com/GreptimeTeam/greptimedb/pull/11589)
* fix(query): apply an inner ORDER BY .. LIMIT across all partitions by [@killme2008](https://github.com/killme2008) in [#11683](https://github.com/GreptimeTeam/greptimedb/pull/11683)
* fix(exemplar): keep internal source IDs out of series labels by [@ump45nose](https://github.com/ump45nose) in [#11054](https://github.com/GreptimeTeam/greptimedb/pull/11054)
* fix(mito2): key min-max pruning results by predicate expressions by [@discord9](https://github.com/discord9) in [#11636](https://github.com/GreptimeTeam/greptimedb/pull/11636)
* fix(mito2): order files imported by repartition below newer rows by [@fengjiachun](https://github.com/fengjiachun) in [#11678](https://github.com/GreptimeTeam/greptimedb/pull/11678)
* fix(mito2): apply copied edits during downgrade and reject sub-second time windows by [@killme2008](https://github.com/killme2008) in [#11702](https://github.com/GreptimeTeam/greptimedb/pull/11702)
* fix(servers): reject protocol input that handlers ignored by [@killme2008](https://github.com/killme2008) in [#11703](https://github.com/GreptimeTeam/greptimedb/pull/11703)
* fix(mito2): answer a write with success only after it is published by [@fengjiachun](https://github.com/fengjiachun) in [#11637](https://github.com/GreptimeTeam/greptimedb/pull/11637)
* fix(log-store): flush by the size of the object store WAL history by [@fengjiachun](https://github.com/fengjiachun) in [#11651](https://github.com/GreptimeTeam/greptimedb/pull/11651)
* fix(grafana): add flownode to the logs dashboard role filter by [@WenyXu](https://github.com/WenyXu) in [#11724](https://github.com/GreptimeTeam/greptimedb/pull/11724)
* fix(servers-api): hold gRPC write quota until the detached task ends by [@fengjiachun](https://github.com/fengjiachun) in [#11639](https://github.com/GreptimeTeam/greptimedb/pull/11639)
* fix(log-store): bound the pending bytes of durable object WAL appends by [@fengjiachun](https://github.com/fengjiachun) in [#11656](https://github.com/GreptimeTeam/greptimedb/pull/11656)
* fix(flow): keep the flow task gauge equal to the registered tasks by [@killme2008](https://github.com/killme2008) in [#11701](https://github.com/GreptimeTeam/greptimedb/pull/11701)
* fix(mito2): reject a null time index in sparse writes by [@fengjiachun](https://github.com/fengjiachun) in [#11673](https://github.com/GreptimeTeam/greptimedb/pull/11673)
* fix(mito2): match JSON2 indexes through a string cast by [@killme2008](https://github.com/killme2008) in [#11695](https://github.com/GreptimeTeam/greptimedb/pull/11695)
* fix(mito2): sample the region role and version together for Narthex reads by [@WenyXu](https://github.com/WenyXu) in [#11758](https://github.com/GreptimeTeam/greptimedb/pull/11758)
* fix(mito2): distinguish Parquet prefilter masks by expression by [@discord9](https://github.com/discord9) in [#11696](https://github.com/GreptimeTeam/greptimedb/pull/11696)
* fix(meta): require prepared Kafka WAL topics before allocation by [@fengjiachun](https://github.com/fengjiachun) in [#11622](https://github.com/GreptimeTeam/greptimedb/pull/11622)
* fix(promql): pair differently named time columns in binary joins by [@xingzihai](https://github.com/xingzihai) in [#11267](https://github.com/GreptimeTeam/greptimedb/pull/11267)
* fix(query): keep LIKE patterns as strings for Narthex tag scans by [@discord9](https://github.com/discord9) in [#11777](https://github.com/GreptimeTeam/greptimedb/pull/11777)

### ⚡ Performance
* perf(promql): push fresh-label rewrites in window chains to regions by [@discord9](https://github.com/discord9) in [#11323](https://github.com/GreptimeTeam/greptimedb/pull/11323)
* perf(mito2): decode Narthex tag dictionaries without per-value allocations by [@killme2008](https://github.com/killme2008) in [#11501](https://github.com/GreptimeTeam/greptimedb/pull/11501)
* perf(mito2): size sparse keys only for rows a Narthex index merge writes by [@killme2008](https://github.com/killme2008) in [#11510](https://github.com/GreptimeTeam/greptimedb/pull/11510)
* perf(mito2): share manifest and SST file maps across snapshots by [@WenyXu](https://github.com/WenyXu) in [#11524](https://github.com/GreptimeTeam/greptimedb/pull/11524)
* perf(mito2): apply every completed write in one memtable round by [@fengjiachun](https://github.com/fengjiachun) in [#11329](https://github.com/GreptimeTeam/greptimedb/pull/11329)
* perf(mito2): batch queued Narthex pair registrations by [@paomian](https://github.com/paomian) in [#11517](https://github.com/GreptimeTeam/greptimedb/pull/11517)
* perf(mito2): batch series index leaf reads during merges by [@paomian](https://github.com/paomian) in [#11519](https://github.com/GreptimeTeam/greptimedb/pull/11519)
* perf(promql): locate a single instant candidate by binary search by [@discord9](https://github.com/discord9) in [#11544](https://github.com/GreptimeTeam/greptimedb/pull/11544)
* perf(promql): skip native scans for impossible missing-label matchers by [@discord9](https://github.com/discord9) in [#11543](https://github.com/GreptimeTeam/greptimedb/pull/11543)
* perf(promql): choose regional subquery cuts by grid size by [@discord9](https://github.com/discord9) in [#11523](https://github.com/GreptimeTeam/greptimedb/pull/11523)
* perf(mito2): reuse decoded checkpoints for remote compaction by [@paomian](https://github.com/paomian) in [#11497](https://github.com/GreptimeTeam/greptimedb/pull/11497)
* perf(mito2): run disjoint remote series merges per region by [@paomian](https://github.com/paomian) in [#11499](https://github.com/GreptimeTeam/greptimedb/pull/11499)
* perf(mito2): buffer pending Narthex sample blocks by column by [@killme2008](https://github.com/killme2008) in [#11551](https://github.com/GreptimeTeam/greptimedb/pull/11551)
* perf(mito2): bound Narthex GC deletes and clear finished batches by [@paomian](https://github.com/paomian) in [#11520](https://github.com/GreptimeTeam/greptimedb/pull/11520)
* perf(mito2): overlap the reads that discover Narthex series by [@killme2008](https://github.com/killme2008) in [#11550](https://github.com/GreptimeTeam/greptimedb/pull/11550)
* perf(mito2): serve sample IPC pages from the page cache by [@killme2008](https://github.com/killme2008) in [#11553](https://github.com/GreptimeTeam/greptimedb/pull/11553)
* perf(mito2): skip Narthex series index rows a published index covers by [@v0y4g3r](https://github.com/v0y4g3r) in [#11509](https://github.com/GreptimeTeam/greptimedb/pull/11509)
* perf(datatypes): reuse label strings across adjacent raw frame rows by [@discord9](https://github.com/discord9) in [#11555](https://github.com/GreptimeTeam/greptimedb/pull/11555)
* perf(mito2): reuse cached pages in local Narthex series merges by [@WenyXu](https://github.com/WenyXu) in [#11562](https://github.com/GreptimeTeam/greptimedb/pull/11562)
* perf(mito2): write one sequence when a Narthex merge owns its rows by [@killme2008](https://github.com/killme2008) in [#11552](https://github.com/GreptimeTeam/greptimedb/pull/11552)
* perf(mito2): skip row sizing when Narthex labels fit one batch by [@discord9](https://github.com/discord9) in [#11570](https://github.com/GreptimeTeam/greptimedb/pull/11570)
* perf(mito2): prune Narthex reads by multiple table IDs by [@discord9](https://github.com/discord9) in [#11370](https://github.com/GreptimeTeam/greptimedb/pull/11370)
* perf(query): push partial aggregates into discovered metric scans by [@discord9](https://github.com/discord9) in [#11285](https://github.com/GreptimeTeam/greptimedb/pull/11285)
* perf(promql): share one series scan across compatible metrics by [@discord9](https://github.com/discord9) in [#11331](https://github.com/GreptimeTeam/greptimedb/pull/11331)
* perf(mito2): trim spare block capacity in Narthex bulk parts by [@discord9](https://github.com/discord9) in [#11571](https://github.com/GreptimeTeam/greptimedb/pull/11571)
* perf(mito2): append histogram chunks to the Narthex block buffer by [@discord9](https://github.com/discord9) in [#11572](https://github.com/GreptimeTeam/greptimedb/pull/11572)
* perf(common-cache): fix load pool collapse under many callers by [@killme2008](https://github.com/killme2008) in [#11598](https://github.com/GreptimeTeam/greptimedb/pull/11598)
* perf(promql): evaluate colocated vector matches in regions by [@discord9](https://github.com/discord9) in [#11299](https://github.com/GreptimeTeam/greptimedb/pull/11299)
* perf(mito2): drop Narthex row sequences outside unselected SSTs by [@killme2008](https://github.com/killme2008) in [#11593](https://github.com/GreptimeTeam/greptimedb/pull/11593)
* perf(query): prune fallback regions for covered hash equalities by [@discord9](https://github.com/discord9) in [#11592](https://github.com/GreptimeTeam/greptimedb/pull/11592)
* perf(mito2): cap Narthex sample blocks at 2048 rows by [@killme2008](https://github.com/killme2008) in [#11591](https://github.com/GreptimeTeam/greptimedb/pull/11591)
* perf(mito2): share Narthex label dictionaries across prepared scans by [@discord9](https://github.com/discord9) in [#11574](https://github.com/GreptimeTeam/greptimedb/pull/11574)
* perf(mito2): keep IPC page batches for tagged Narthex scans by [@discord9](https://github.com/discord9) in [#11573](https://github.com/GreptimeTeam/greptimedb/pull/11573)
* perf(mito2): convert small writes of a last_non_null batch together by [@fengjiachun](https://github.com/fengjiachun) in [#11604](https://github.com/GreptimeTeam/greptimedb/pull/11604)
* perf(promql): prune unused tags from Narthex aggregate scans by [@discord9](https://github.com/discord9) in [#11546](https://github.com/GreptimeTeam/greptimedb/pull/11546)
* perf(mito2): don't split memtable batches of short series before a merge by [@fengjiachun](https://github.com/fengjiachun) in [#11619](https://github.com/GreptimeTeam/greptimedb/pull/11619)
* perf(promql): select the last merged row for bounded native instants by [@discord9](https://github.com/discord9) in [#11549](https://github.com/GreptimeTeam/greptimedb/pull/11549)
* perf(query): size automatic scan parallelism from estimated range rows by [@discord9](https://github.com/discord9) in [#11581](https://github.com/GreptimeTeam/greptimedb/pull/11581)
* perf(mito2): drop Narthex row sequences in strict-window compaction by [@killme2008](https://github.com/killme2008) in [#11628](https://github.com/GreptimeTeam/greptimedb/pull/11628)
* perf(mito): skip older Narthex blocks and decode last-row tails by [@discord9](https://github.com/discord9) in [#11559](https://github.com/GreptimeTeam/greptimedb/pull/11559)
* perf(mito2): fit more Narthex metadata in the SST metadata cache by [@killme2008](https://github.com/killme2008) in [#11629](https://github.com/GreptimeTeam/greptimedb/pull/11629)
* perf(query): prune hash partitions for IN lists by [@killme2008](https://github.com/killme2008) in [#11610](https://github.com/GreptimeTeam/greptimedb/pull/11610)
* perf(mito2): skip Narthex mask caching for large IN lists by [@discord9](https://github.com/discord9) in [#11649](https://github.com/GreptimeTeam/greptimedb/pull/11649)
* perf(metric-engine): default Narthex data regions to a 12h compaction window by [@killme2008](https://github.com/killme2008) in [#11625](https://github.com/GreptimeTeam/greptimedb/pull/11625)
* perf(mito2): decode runs of single-byte varints eight at a time by [@killme2008](https://github.com/killme2008) in [#11663](https://github.com/GreptimeTeam/greptimedb/pull/11663)
* perf(query): reduce contention on the query memory pools by [@killme2008](https://github.com/killme2008) in [#11662](https://github.com/GreptimeTeam/greptimedb/pull/11662)
* perf(mito2): pick last rows before the merge when no file deletes them by [@killme2008](https://github.com/killme2008) in [#11680](https://github.com/GreptimeTeam/greptimedb/pull/11680)
* perf(promql): stop partitions from contending on shared label names by [@killme2008](https://github.com/killme2008) in [#11698](https://github.com/GreptimeTeam/greptimedb/pull/11698)
* perf(telemetry): skip the log level lock when entering spans by [@killme2008](https://github.com/killme2008) in [#11699](https://github.com/GreptimeTeam/greptimedb/pull/11699)
* perf(mito2): resolve projected Narthex tags by ordinal by [@discord9](https://github.com/discord9) in [#11686](https://github.com/GreptimeTeam/greptimedb/pull/11686)
* perf(promql): try the previous step's sample count for window boundaries by [@killme2008](https://github.com/killme2008) in [#11676](https://github.com/GreptimeTeam/greptimedb/pull/11676)
* perf(query): serve bounded pool reservations from per-thread stocks by [@killme2008](https://github.com/killme2008) in [#11705](https://github.com/GreptimeTeam/greptimedb/pull/11705)
* perf(mito2): register the sample block consumer once per stream by [@killme2008](https://github.com/killme2008) in [#11700](https://github.com/GreptimeTeam/greptimedb/pull/11700)

## New Contributors
* [@kingrose99](https://github.com/kingrose99) made their first contribution in [#11515](https://github.com/GreptimeTeam/greptimedb/pull/11515)
* [@ump45nose](https://github.com/ump45nose) made their first contribution in [#11054](https://github.com/GreptimeTeam/greptimedb/pull/11054)

## All Contributors

We would like to thank the following contributors from the GreptimeDB community:

[@Aumnertic](https://github.com/Aumnertic), [@MichaelScofield](https://github.com/MichaelScofield), [@SleepyChaos](https://github.com/SleepyChaos), [@WenyXu](https://github.com/WenyXu), [@daviderli614](https://github.com/daviderli614), [@dhruvxvaishnav](https://github.com/dhruvxvaishnav), [@discord9](https://github.com/discord9), [@evenyag](https://github.com/evenyag), [@fengjiachun](https://github.com/fengjiachun), [@killme2008](https://github.com/killme2008), [@kingrose99](https://github.com/kingrose99), [@lczllx](https://github.com/lczllx), [@paomian](https://github.com/paomian), [@pcbeingused33](https://github.com/pcbeingused33), [@shuiyisong](https://github.com/shuiyisong), [@sunng87](https://github.com/sunng87), [@ump45nose](https://github.com/ump45nose), [@v0y4g3r](https://github.com/v0y4g3r), [@xingzihai](https://github.com/xingzihai)

**Full changelog**: https://github.com/GreptimeTeam/greptimedb/compare/v1.4.0-beta.2...v1.4.0-beta.3
