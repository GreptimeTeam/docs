---
keywords: [release, GreptimeDB, changelog, v1.4.0-beta.1]
description: GreptimeDB v1.4.0-beta.1 Changelog
date: 2026-12-11
---
# v1.4.0-beta.1

Release date: December 11, 2026

GreptimeDB v1.4.0-beta.1 is the first preview of v1.4: it adds an experimental native PromQL engine with its own storage format, result caches for repeated dashboard queries, faster scans, and PostgreSQL `COPY FROM STDIN` ingestion in six formats. Try it on non-production data.

### 👍 Highlights

#### Native PromQL engine (experimental)

The native PromQL engine combines `narthex`, a series-oriented storage format, with a query engine that keeps data in series form from scan to result, including native aggregation and native histogram functions ([#10480](https://github.com/GreptimeTeam/greptimedb/pull/10480), [#10526](https://github.com/GreptimeTeam/greptimedb/pull/10526)). To try it, add `experimental_narthex=true` to the Prometheus Remote Write URL and to Prometheus query API requests, for example through the custom query parameters of a Grafana data source ([#11107](https://github.com/GreptimeTeam/greptimedb/pull/11107)):

```yaml
remote_write:
  - url: http://localhost:4000/v1/prometheus/write?db=narthex&experimental_narthex=true
```

A write with this parameter creates a `narthex` physical table and is rejected if its metrics already belong to a Parquet physical table, so start with a new database. The engine runs in standalone and distributed deployments.

PromQL compatibility against Prometheus 3.15, measured with [promql-compat](https://github.com/GreptimeTeam/promql-compat) (cases using native histograms or experimental functions excluded):

| Suite | Default engine | Native engine |
|---|---|---|
| Upstream promqltest corpus | 60.6% | 96.4% |
| prometheus/compliance queries | 62.9% | 100% |
| Generated queries | 70.1% | 97.3% |

A query the native engine does not support yet fails with an error instead of falling back to the default engine.

#### Result caches for dashboard queries (experimental)

Two caches serve the parts of a repeated query that have not changed, both off by default. `[promql_rollup_cache]` on the frontend caches PromQL range-query results ([#10798](https://github.com/GreptimeTeam/greptimedb/pull/10798)). Only range queries whose expressions are on the window allowlist are eligible. It checks freshness only by age: points newer than `tail` (default `5m`) are always computed, and a late write to an older point can stay invisible for up to `ttl` (default `30m`).

```toml
[promql_rollup_cache]
enable = true
```

`query.experimental_slice_agg_cache` on datanodes or standalone caches partial aggregation states per time slice, so an aggregation over a sliding window, such as a dashboard panel, scans only the slices that changed ([#10623](https://github.com/GreptimeTeam/greptimedb/pull/10623)). It can also be enabled per request with the `query.experimental_slice_agg_cache` query option. With the automatic slice width, windows shorter than one hour are not cached.

#### Faster queries

* **COUNT from file metadata, on by default.** An eligible `COUNT(*)` on Mito and metric-engine tables reads row counts from SST metadata and scans only recent or overlapping data ([#9891](https://github.com/GreptimeTeam/greptimedb/pull/9891), [#10140](https://github.com/GreptimeTeam/greptimedb/pull/10140), [#10141](https://github.com/GreptimeTeam/greptimedb/pull/10141)). A file is counted from metadata only when its rows are proven unique and the filters cover the whole file; to scan instead, set `region_engine.mito.experimental_metadata_aggr = false` ([#10889](https://github.com/GreptimeTeam/greptimedb/pull/10889)).
* **Cold reads from object storage.** Scans fetch the next Parquet row groups while decoding the current ones, and unordered scans skip the time index and internal columns they don't read. Nine log search queries on a 100M-row dataset took 12.66 s instead of 19.14 s cold ([#11122](https://github.com/GreptimeTeam/greptimedb/pull/11122), [#11126](https://github.com/GreptimeTeam/greptimedb/pull/11126)).
* **File and partition pruning.** Files are pruned by primary key range before their footers are read, which cut GET requests by 35–50% in a Kubernetes metrics benchmark ([#10564](https://github.com/GreptimeTeam/greptimedb/pull/10564)). Filters on `date_trunc` or `date_bin` of the time index prune by time range ([#10358](https://github.com/GreptimeTeam/greptimedb/pull/10358), [#10345](https://github.com/GreptimeTeam/greptimedb/pull/10345)), and `iceberg_hash` partitions are pruned on equality and across time ranges ([#10735](https://github.com/GreptimeTeam/greptimedb/pull/10735), [#10766](https://github.com/GreptimeTeam/greptimedb/pull/10766)).
* **Log search filters.** Fulltext indexes prune row groups for `OR` chains such as `matches_term(message, 'error') OR matches_term(message, 'fail')` and for regex filters with literal parts or an anchored prefix ([#11084](https://github.com/GreptimeTeam/greptimedb/pull/11084), [#11102](https://github.com/GreptimeTeam/greptimedb/pull/11102), [#11106](https://github.com/GreptimeTeam/greptimedb/pull/11106), [#11109](https://github.com/GreptimeTeam/greptimedb/pull/11109)). A regex predicate is compiled once per scan instead of once per batch ([#10517](https://github.com/GreptimeTeam/greptimedb/pull/10517)).
* **Parallel scans and TopK.** Files with disjoint primary keys split into parallel scan ranges; a full-table `count(md5(payload))` went from 10.4 s to 1.3 s, with higher peak memory ([#10561](https://github.com/GreptimeTeam/greptimedb/pull/10561)). `ORDER BY ... LIMIT` over a selective filter fills its TopK heap early and stops scanning sooner ([#10515](https://github.com/GreptimeTeam/greptimedb/pull/10515)).

#### Ingestion over PostgreSQL `COPY FROM STDIN`

Clients can stream CSV, JSONL, Arrow IPC, InfluxDB line protocol, OTLP, and Prometheus Remote Write payloads through any PostgreSQL driver ([#9297](https://github.com/GreptimeTeam/greptimedb/pull/9297), [#10109](https://github.com/GreptimeTeam/greptimedb/pull/10109), [#10470](https://github.com/GreptimeTeam/greptimedb/pull/10470), [#9982](https://github.com/GreptimeTeam/greptimedb/pull/9982), [#10050](https://github.com/GreptimeTeam/greptimedb/pull/10050), [#10092](https://github.com/GreptimeTeam/greptimedb/pull/10092)). In one benchmark with 1,000-row batches, COPY sustained 841,000 rows/s against 49,000 rows/s for `INSERT`. InfluxDB, OTLP, and Remote Write payloads create tables automatically:

```sql
COPY FROM STDIN WITH (FORMAT influxdb);
```

See [PostgreSQL COPY FROM STDIN](https://docs.greptime.com/nightly/user-guide/protocols/postgresql-copy-in) for formats and options.

#### Exemplars and native histograms

GreptimeDB can store exemplars from Prometheus Remote Write v1/v2 and OTLP metrics and serve them at `/v1/prometheus/api/v1/query_exemplars` ([#9922](https://github.com/GreptimeTeam/greptimedb/pull/9922), [#9923](https://github.com/GreptimeTeam/greptimedb/pull/9923), [#9924](https://github.com/GreptimeTeam/greptimedb/pull/9924)). Exemplar storage is off by default. To enable it, set `prom_store.store_exemplars = true` or `otlp.store_exemplars = true`; both require `prom_store.with_metric_engine = true` ([#10962](https://github.com/GreptimeTeam/greptimedb/pull/10962)). Native histograms are now returned by Prometheus remote read ([#9971](https://github.com/GreptimeTeam/greptimedb/pull/9971)) and included in auto-created metric-engine physical tables ([#11029](https://github.com/GreptimeTeam/greptimedb/pull/11029)).

#### Security hardening

The HTTP server of every component accepts a `[http.tls]` section with the same modes as gRPC. TLS is disabled by default ([#10775](https://github.com/GreptimeTeam/greptimedb/pull/10775)):

```toml
[http.tls]
mode = "require"
cert_path = "/path/to/server.crt"
key_path = "/path/to/server.key"
```

* **Metasrv admin API.** If you configure a `user_provider` for metasrv, its `/admin/*` endpoints require credentials with the admin permission; without a provider, admin access remains anonymous ([#10774](https://github.com/GreptimeTeam/greptimedb/pull/10774)). Followers reject admin changes ([#11116](https://github.com/GreptimeTeam/greptimedb/pull/11116)), and the admin routes leave the gRPC port; see [Upgrade and compatibility notes](#upgrade-and-compatibility-notes).
* **Browser access over gRPC-Web.** CORS on the frontend gRPC server is off by default. When `grpc.enable_cors = true`, `grpc.cors_allowed_origins` lists the allowed origins, and an empty list allows any origin ([#9374](https://github.com/GreptimeTeam/greptimedb/pull/9374)).
* **Input limits.** PostgreSQL `COPY FROM STDIN` checks the payload size against `postgres.max_copy_in_payload` before buffering it ([#10632](https://github.com/GreptimeTeam/greptimedb/pull/10632)). Long `UNION ALL` chains no longer overflow the stack and abort the process ([#10386](https://github.com/GreptimeTeam/greptimedb/pull/10386)), and an invalid `DECIMAL` precision or a `/0` CIDR mask returns an error instead of panicking ([#10736](https://github.com/GreptimeTeam/greptimedb/pull/10736), [#10733](https://github.com/GreptimeTeam/greptimedb/pull/10733)).

#### Dashboard v0.14.9

The bundled dashboard moves from v0.14.7 to v0.14.9. It adds a plan-first Explain view, column reordering in result grids, links between trace and log queries, an all-spans view for traces, and smoother refresh of Perses dashboards ([#10778](https://github.com/GreptimeTeam/greptimedb/pull/10778), [#10990](https://github.com/GreptimeTeam/greptimedb/pull/10990)).

#### Other new features

* Datanode drain through the metasrv HTTP API, with batched migrations and configurable parallelism ([#9961](https://github.com/GreptimeTeam/greptimedb/pull/9961), [#10083](https://github.com/GreptimeTeam/greptimedb/pull/10083), [#10218](https://github.com/GreptimeTeam/greptimedb/pull/10218)).
* Query endpoints for Jaeger UI v2 ([#9409](https://github.com/GreptimeTeam/greptimedb/pull/9409)).
* `iceberg_hash` in partition rules, and the `iceberg_hash` and `iceberg_hash_bounds` SQL functions ([#9693](https://github.com/GreptimeTeam/greptimedb/pull/9693), [#10361](https://github.com/GreptimeTeam/greptimedb/pull/10361)).
* Per-column `COMPRESSION` and encoding options for SST columns ([#9426](https://github.com/GreptimeTeam/greptimedb/pull/9426), [#9629](https://github.com/GreptimeTeam/greptimedb/pull/9629)).
* `information_schema.compaction_tasks`, and cancelling a compaction by task ID ([#10173](https://github.com/GreptimeTeam/greptimedb/pull/10173), [#10229](https://github.com/GreptimeTeam/greptimedb/pull/10229)).
* JSON2 columns support inverted, fulltext, and skipping indexes and can be used in non-append-only tables; JSON columns support dot access ([#9324](https://github.com/GreptimeTeam/greptimedb/pull/9324), [#10064](https://github.com/GreptimeTeam/greptimedb/pull/10064), [#9967](https://github.com/GreptimeTeam/greptimedb/pull/9967), [#9985](https://github.com/GreptimeTeam/greptimedb/pull/9985), [#9775](https://github.com/GreptimeTeam/greptimedb/pull/9775)).
* A `logfmt` processor for pipelines ([#9586](https://github.com/GreptimeTeam/greptimedb/pull/9586)).
* Wait and timeout options for `TRUNCATE TABLE` ([#9753](https://github.com/GreptimeTeam/greptimedb/pull/9753)).
* Connection pool options for the MySQL and PostgreSQL metadata backends of metasrv ([#11077](https://github.com/GreptimeTeam/greptimedb/pull/11077)).

### Upgrade and compatibility notes

* **Breaking: every partition column of a deduplicating table must be a primary key column or the time index.** For Mito tables without `append_mode` and for metric-engine tables, `CREATE TABLE` rejects partition rules on other columns. To move an existing table to a valid rule, use `ALTER TABLE ... PARTITION ON COLUMNS` ([#11066](https://github.com/GreptimeTeam/greptimedb/pull/11066)).
* **Breaking: metasrv admin HTTP API moved to the HTTP port.** Metasrv no longer serves `/admin/*`, health, leader, and maintenance routes on the gRPC port (default `3002`). Point clients at the HTTP port (default `4000`); responses are JSON, and follower-side failures return `503` with status code `1012` ([#11129](https://github.com/GreptimeTeam/greptimedb/pull/11129)).
* **Breaking: OTLP metrics always use Prometheus-compatible naming.** The legacy conversion is removed, and `otlp_metric_compat` has no effect. If you query legacy metric names or schemas, migrate to the Prometheus-compatible ones ([#9754](https://github.com/GreptimeTeam/greptimedb/pull/9754)).
* **Breaking: sparse primary keys are capped at 16 MiB.** Labels past the cap are left out of newly encoded keys, so such a write can land in a different series. Pre-encoded keys over 16 MiB are rejected, and stored keys are unaffected ([#10814](https://github.com/GreptimeTeam/greptimedb/pull/10814)).
* **PostgreSQL Describe returns the executed schema.** For `SHOW CREATE`, `SHOW TRIGGERS`, and `SHOW VARIABLES`, extended-protocol clients see the same column names as MySQL and simple-protocol clients. The `mysql.runtime_size` and `postgres.runtime_size` options are removed and ignored if set ([#10859](https://github.com/GreptimeTeam/greptimedb/pull/10859)).
* **The Kafka WAL index is removed.** `wal.create_index` and `wal.dump_index_interval` are ignored. If you enabled the index, replay may read more from Kafka ([#9563](https://github.com/GreptimeTeam/greptimedb/pull/9563)).
* **`scan_memory_limit` defaults to 30% of memory, up from 25%.** Read-ahead takes 15% of the limit, so required scan memory gets 85% of the default or of an explicit value ([#11122](https://github.com/GreptimeTeam/greptimedb/pull/11122)).
* **Datanodes probe remote object storage at startup.** The probe writes and deletes an object under `.greptime_probe/` at the storage root, and a failed probe stops startup. If the credentials cover only a narrower prefix, set `storage.probe_on_startup = false` ([#9954](https://github.com/GreptimeTeam/greptimedb/pull/9954)).
* **`max_in_flight_write_bytes` counts more memory.** If you set it, the quota also covers decoder buffers and estimated protobuf-to-Arrow conversion memory, so the same value admits fewer concurrent writes ([#10363](https://github.com/GreptimeTeam/greptimedb/pull/10363)).

### Try it

* Docker: `docker pull greptime/greptimedb:v1.4.0-beta.1`. Binaries are attached to this release.
* Feedback: [GitHub issues](https://github.com/GreptimeTeam/greptimedb/issues) or [Slack](https://greptime.com/slack).
* Defaults and behavior may change before v1.4.0.

### 🚀 Features

* feat(datanode): wire the object store WAL into the datanode and standalone by [@fengjiachun](https://github.com/fengjiachun) in [#9386](https://github.com/GreptimeTeam/greptimedb/pull/9386)
* feat(mito): wait for WAL durability before publishing a manifest watermark by [@fengjiachun](https://github.com/fengjiachun) in [#9410](https://github.com/GreptimeTeam/greptimedb/pull/9410)
* feat: add CORS support for gRPC-Web on the frontend gRPC server by [@lczllx](https://github.com/lczllx) in [#9374](https://github.com/GreptimeTeam/greptimedb/pull/9374)
* feat(log-store): skip corrupted object store WAL segments per region by [@fengjiachun](https://github.com/fengjiachun) in [#9425](https://github.com/GreptimeTeam/greptimedb/pull/9425)
* feat: add bounded Metric logical-table batch DDL by [@fengjiachun](https://github.com/fengjiachun) in [#9427](https://github.com/GreptimeTeam/greptimedb/pull/9427)
* feat: batch logical table DDL during import-v2 by [@fengjiachun](https://github.com/fengjiachun) in [#9467](https://github.com/GreptimeTeam/greptimedb/pull/9467)
* feat(log-store): collect object store WAL objects below a persisted reclaim boundary by [@fengjiachun](https://github.com/fengjiachun) in [#9471](https://github.com/GreptimeTeam/greptimedb/pull/9471)
* feat(log-store): add object store WAL metrics and the conditional-create fault matrix by [@fengjiachun](https://github.com/fengjiachun) in [#9475](https://github.com/GreptimeTeam/greptimedb/pull/9475)
* feat(datanode): execute nested MergeScan plans on the datanode by [@discord9](https://github.com/discord9) in [#9206](https://github.com/GreptimeTeam/greptimedb/pull/9206)
* feat(jaeger): add query endpoints for Jaeger UI v2 by [@killme2008](https://github.com/killme2008) in [#9409](https://github.com/GreptimeTeam/greptimedb/pull/9409)
* feat(cli): simplify packed metric exports with a boolean flag by [@fengjiachun](https://github.com/fengjiachun) in [#9531](https://github.com/GreptimeTeam/greptimedb/pull/9531)
* feat: remove the server-side Metric export gate by [@fengjiachun](https://github.com/fengjiachun) in [#9547](https://github.com/GreptimeTeam/greptimedb/pull/9547)
* feat: add per-column COMPRESSION option for SST columns by [@killme2008](https://github.com/killme2008) in [#9426](https://github.com/GreptimeTeam/greptimedb/pull/9426)
* feat: support compaction options in HTTP hints by [@v0y4g3r](https://github.com/v0y4g3r) in [#9560](https://github.com/GreptimeTeam/greptimedb/pull/9560)
* feat(mito): decouple compaction unit execution and publication by [@v0y4g3r](https://github.com/v0y4g3r) in [#9131](https://github.com/GreptimeTeam/greptimedb/pull/9131)
* feat(meta): add affinity hooks by [@WenyXu](https://github.com/WenyXu) in [#9596](https://github.com/GreptimeTeam/greptimedb/pull/9596)
* feat(meta): apply affinity to failover and repartition by [@WenyXu](https://github.com/WenyXu) in [#9604](https://github.com/GreptimeTeam/greptimedb/pull/9604)
* feat(servers): accept application/x-json-stream for log ingestion by [@dxqlovestudy](https://github.com/dxqlovestudy) in [#9581](https://github.com/GreptimeTeam/greptimedb/pull/9581)
* feat(auth): expose public authentication config by [@v0y4g3r](https://github.com/v0y4g3r) in [#9626](https://github.com/GreptimeTeam/greptimedb/pull/9626)
* feat: unify query options across SQL, HTTP and gRPC by [@discord9](https://github.com/discord9) in [#9494](https://github.com/GreptimeTeam/greptimedb/pull/9494)
* feat: add column encoding option and use it for trace span ids by [@killme2008](https://github.com/killme2008) in [#9629](https://github.com/GreptimeTeam/greptimedb/pull/9629)
* feat: support dot access for JSON columns by [@MichaelScofield](https://github.com/MichaelScofield) in [#9775](https://github.com/GreptimeTeam/greptimedb/pull/9775)
* feat: support wait and timeout options for TRUNCATE TABLE by [@Alorun](https://github.com/Alorun) in [#9753](https://github.com/GreptimeTeam/greptimedb/pull/9753)
* feat: use pgwire auth mechanisms API to simplify startuphandler by [@sunng87](https://github.com/sunng87) in [#9634](https://github.com/GreptimeTeam/greptimedb/pull/9634)
* feat(json2): support inverted index  by [@fengys1996](https://github.com/fengys1996) in [#9324](https://github.com/GreptimeTeam/greptimedb/pull/9324)
* feat(config): support overriding region engine options from env by [@NightG1owZ](https://github.com/NightG1owZ) in [#9700](https://github.com/GreptimeTeam/greptimedb/pull/9700)
* feat(meta): track per-node scheduling state and fence region placement by [@WenyXu](https://github.com/WenyXu) in [#9884](https://github.com/GreptimeTeam/greptimedb/pull/9884)
* feat: COPY FROM STDIN for postgres interface by [@sunng87](https://github.com/sunng87) in [#9297](https://github.com/GreptimeTeam/greptimedb/pull/9297)
* feat(datanode): expose ingest task panic and cancellation metrics by [@dhruvxvaishnav](https://github.com/dhruvxvaishnav) in [#9830](https://github.com/GreptimeTeam/greptimedb/pull/9830)
* feat(catalog): add public-global information schema scope by [@shuiyisong](https://github.com/shuiyisong) in [#9957](https://github.com/GreptimeTeam/greptimedb/pull/9957)
* feat(meta): fence a draining datanode and plan the drain by [@WenyXu](https://github.com/WenyXu) in [#9960](https://github.com/GreptimeTeam/greptimedb/pull/9960)
* feat: support native histograms in sampled remote read by [@shuiyisong](https://github.com/shuiyisong) in [#9971](https://github.com/GreptimeTeam/greptimedb/pull/9971)
* feat: Support procedure_state() using the last procedure ID by [@Alorun](https://github.com/Alorun) in [#9876](https://github.com/GreptimeTeam/greptimedb/pull/9876)
* feat(partition): support iceberg_hash in partition rules by [@killme2008](https://github.com/killme2008) in [#9693](https://github.com/GreptimeTeam/greptimedb/pull/9693)
* feat: enable JSON2 columns on non-append-only tables by [@MichaelScofield](https://github.com/MichaelScofield) in [#9985](https://github.com/GreptimeTeam/greptimedb/pull/9985)
* feat: Add last_sequence for max allocated sequence and add tests for … by [@Alorun](https://github.com/Alorun) in [#9951](https://github.com/GreptimeTeam/greptimedb/pull/9951)
* feat(procedure): support detached subprocedure recovery by [@WenyXu](https://github.com/WenyXu) in [#10009](https://github.com/GreptimeTeam/greptimedb/pull/10009)
* feat(postgres): influxdb line protocol ingest via COPY FROM STDIN by [@sunng87](https://github.com/sunng87) in [#9982](https://github.com/GreptimeTeam/greptimedb/pull/9982)
* feat: add shared asynchronous cache primitives by [@WenyXu](https://github.com/WenyXu) in [#9790](https://github.com/GreptimeTeam/greptimedb/pull/9790)
* feat(pipeline): add logfmt processor by [@BootstrapperSBL](https://github.com/BootstrapperSBL) in [#9586](https://github.com/GreptimeTeam/greptimedb/pull/9586)
* feat: add reusable paged byte cache by [@WenyXu](https://github.com/WenyXu) in [#9791](https://github.com/GreptimeTeam/greptimedb/pull/9791)
* feat(datanode): probe object storage at startup by [@lczllx](https://github.com/lczllx) in [#9954](https://github.com/GreptimeTeam/greptimedb/pull/9954)
* feat(mito): preserve ordinary sparse keys across writes and schema changes by [@shuiyisong](https://github.com/shuiyisong) in [#9920](https://github.com/GreptimeTeam/greptimedb/pull/9920)
* feat(meta): add drain migration batch operations by [@WenyXu](https://github.com/WenyXu) in [#10035](https://github.com/GreptimeTeam/greptimedb/pull/10035)
* feat: share concurrent SST metadata loads by [@WenyXu](https://github.com/WenyXu) in [#9729](https://github.com/GreptimeTeam/greptimedb/pull/9729)
* feat(json2): support skipping indexes by [@fengys1996](https://github.com/fengys1996) in [#9967](https://github.com/GreptimeTeam/greptimedb/pull/9967)
* feat(meta): orchestrate datanode draining with detached migrations by [@WenyXu](https://github.com/WenyXu) in [#9961](https://github.com/GreptimeTeam/greptimedb/pull/9961)
* feat: add relational region engine skeleton and registration by [@tian1220A](https://github.com/tian1220A) in [#9953](https://github.com/GreptimeTeam/greptimedb/pull/9953)
* feat: share Puffin metadata and index page loads by [@WenyXu](https://github.com/WenyXu) in [#9792](https://github.com/GreptimeTeam/greptimedb/pull/9792)
* feat(ingest): report confirmed progress for batched writes by [@shuiyisong](https://github.com/shuiyisong) in [#9921](https://github.com/GreptimeTeam/greptimedb/pull/9921)
* feat(mito2): track per-region flushed Parquet bytes by [@WenyXu](https://github.com/WenyXu) in [#10070](https://github.com/GreptimeTeam/greptimedb/pull/10070)
* feat(postgres): OTLP binary payload ingest via COPY FROM STDIN (metrics, traces, logs) by [@sunng87](https://github.com/sunng87) in [#10050](https://github.com/GreptimeTeam/greptimedb/pull/10050)
* feat: share Parquet byte page loads by [@WenyXu](https://github.com/WenyXu) in [#9793](https://github.com/GreptimeTeam/greptimedb/pull/9793)
* feat: share streaming range results across scans by [@WenyXu](https://github.com/WenyXu) in [#9794](https://github.com/GreptimeTeam/greptimedb/pull/9794)
* feat(prometheus): store Remote Write v1 and v2 exemplars by [@shuiyisong](https://github.com/shuiyisong) in [#9922](https://github.com/GreptimeTeam/greptimedb/pull/9922)
* feat(otlp): store validated metric exemplars by [@shuiyisong](https://github.com/shuiyisong) in [#9923](https://github.com/GreptimeTeam/greptimedb/pull/9923)
* feat(meta): stream and batch datanode drain migrations by [@WenyXu](https://github.com/WenyXu) in [#10131](https://github.com/GreptimeTeam/greptimedb/pull/10131)
* feat(flow): support caller-owned fenced incremental deltas by [@discord9](https://github.com/discord9) in [#9996](https://github.com/GreptimeTeam/greptimedb/pull/9996)
* feat(mito2): add lossless multi-region compaction workers by [@v0y4g3r](https://github.com/v0y4g3r) in [#10104](https://github.com/GreptimeTeam/greptimedb/pull/10104)
* feat(meta): expose datanode drain and scheduling HTTP APIs by [@WenyXu](https://github.com/WenyXu) in [#10083](https://github.com/GreptimeTeam/greptimedb/pull/10083)
* feat: update dashboard to v0.14.3 by [@sunchanglong](https://github.com/sunchanglong) in [#10186](https://github.com/GreptimeTeam/greptimedb/pull/10186)
* feat(mito): expose manifest size metrics above a threshold by [@WenyXu](https://github.com/WenyXu) in [#10143](https://github.com/GreptimeTeam/greptimedb/pull/10143)
* feat(mito2): expose live compaction task state by [@WenyXu](https://github.com/WenyXu) in [#10172](https://github.com/GreptimeTeam/greptimedb/pull/10172)
* feat(flow): support optional timezone in frontend SQL requests by [@fengys1996](https://github.com/fengys1996) in [#10210](https://github.com/GreptimeTeam/greptimedb/pull/10210)
* feat(mito2): schedule compaction units fairly across regions by [@v0y4g3r](https://github.com/v0y4g3r) in [#9947](https://github.com/GreptimeTeam/greptimedb/pull/9947)
* feat(meta-srv): expose leader cache backend by [@WenyXu](https://github.com/WenyXu) in [#10217](https://github.com/GreptimeTeam/greptimedb/pull/10217)
* feat(json2): support fulltext indexes on JSON paths by [@fengys1996](https://github.com/fengys1996) in [#10064](https://github.com/GreptimeTeam/greptimedb/pull/10064)
* feat(meta): configure drain parallelism and strategy over HTTP by [@WenyXu](https://github.com/WenyXu) in [#10218](https://github.com/GreptimeTeam/greptimedb/pull/10218)
* feat: add information_schema.compaction_tasks by [@WenyXu](https://github.com/WenyXu) in [#10173](https://github.com/GreptimeTeam/greptimedb/pull/10173)
* feat(log-store): add a read-only object store WAL reader by [@WenyXu](https://github.com/WenyXu) in [#10269](https://github.com/GreptimeTeam/greptimedb/pull/10269)
* feat(mito2): add shared SST storage and reclamation foundations by [@v0y4g3r](https://github.com/v0y4g3r) in [#10256](https://github.com/GreptimeTeam/greptimedb/pull/10256)
* feat: support cancelling compaction tasks by task ID by [@WenyXu](https://github.com/WenyXu) in [#10229](https://github.com/GreptimeTeam/greptimedb/pull/10229)
* feat(prometheus): query persisted metric exemplars by [@shuiyisong](https://github.com/shuiyisong) in [#9924](https://github.com/GreptimeTeam/greptimedb/pull/9924)
* feat(mito2): add column sketch options and index metadata by [@WenyXu](https://github.com/WenyXu) in [#10295](https://github.com/GreptimeTeam/greptimedb/pull/10295)
* feat(mito2): record pending WAL tails in region manifests by [@fengjiachun](https://github.com/fengjiachun) in [#10308](https://github.com/GreptimeTeam/greptimedb/pull/10308)
* feat(mito2): support extension index providers and input reuse by [@WenyXu](https://github.com/WenyXu) in [#10297](https://github.com/GreptimeTeam/greptimedb/pull/10297)
* feat: flush regions under object store WAL retention pressure by [@WenyXu](https://github.com/WenyXu) in [#10309](https://github.com/GreptimeTeam/greptimedb/pull/10309)
* feat(mito2): publish table compaction results conditionally by [@v0y4g3r](https://github.com/v0y4g3r) in [#10310](https://github.com/GreptimeTeam/greptimedb/pull/10310)
* feat(function): expose iceberg_hash and iceberg_hash_bounds SQL functions by [@v0y4g3r](https://github.com/v0y4g3r) in [#10361](https://github.com/GreptimeTeam/greptimedb/pull/10361)
* feat(mito2): replay pending WAL tails in the background by [@fengjiachun](https://github.com/fengjiachun) in [#10342](https://github.com/GreptimeTeam/greptimedb/pull/10342)
* feat(common-meta): make RDS metadata backends closable by [@WenyXu](https://github.com/WenyXu) in [#10417](https://github.com/GreptimeTeam/greptimedb/pull/10417)
* feat: persist bounded WAL releases on region close by [@WenyXu](https://github.com/WenyXu) in [#10329](https://github.com/GreptimeTeam/greptimedb/pull/10329)
* feat(postgres): Prometheus Remote Write protobuf ingest via COPY FROM STDIN by [@sunng87](https://github.com/sunng87) in [#10092](https://github.com/GreptimeTeam/greptimedb/pull/10092)
* feat(mito2): support index plugins in region creation and rebuilds by [@WenyXu](https://github.com/WenyXu) in [#10298](https://github.com/GreptimeTeam/greptimedb/pull/10298)
* feat(mito2): bound tail replay resources and recover from failed rounds by [@fengjiachun](https://github.com/fengjiachun) in [#10444](https://github.com/GreptimeTeam/greptimedb/pull/10444)
* feat(ingestion): configurable time index unit for auto-created physical metric tables by [@sunng87](https://github.com/sunng87) in [#10189](https://github.com/GreptimeTeam/greptimedb/pull/10189)
* feat(meta-srv): bind candidate region leases to the migration's registration by [@fengjiachun](https://github.com/fengjiachun) in [#10440](https://github.com/GreptimeTeam/greptimedb/pull/10440)
* feat: support trigger cache invalidation through frontend plugins by [@fengys1996](https://github.com/fengys1996) in [#10460](https://github.com/GreptimeTeam/greptimedb/pull/10460)
* feat(mito2): support index plugins in compaction by [@WenyXu](https://github.com/WenyXu) in [#10333](https://github.com/GreptimeTeam/greptimedb/pull/10333)
* feat(log-store): fence object store WAL I/O with node leases by [@WenyXu](https://github.com/WenyXu) in [#10438](https://github.com/GreptimeTeam/greptimedb/pull/10438)
* feat(postgres): support Arrow IPC COPY via Flight bulk ingestion by [@sunng87](https://github.com/sunng87) in [#10470](https://github.com/GreptimeTeam/greptimedb/pull/10470)
* feat(promql): native PromQL execution path (off by default) by [@discord9](https://github.com/discord9) in [#10480](https://github.com/GreptimeTeam/greptimedb/pull/10480)
* feat(meta-srv): add enterprise-gated object store WAL configuration by [@WenyXu](https://github.com/WenyXu) in [#10475](https://github.com/GreptimeTeam/greptimedb/pull/10475)
* feat(meta): add object-store authority head storage by [@Alorun](https://github.com/Alorun) in [#10465](https://github.com/GreptimeTeam/greptimedb/pull/10465)
* feat: infer remote table schema for relational external tables by [@tian1220A](https://github.com/tian1220A) in [#10200](https://github.com/GreptimeTeam/greptimedb/pull/10200)
* feat(postgres): support COPY targets for OTLP logs and traces by [@sunng87](https://github.com/sunng87) in [#10449](https://github.com/GreptimeTeam/greptimedb/pull/10449)
* feat(mito): track authoritative Narthex metadata and artifact lifetimes by [@evenyag](https://github.com/evenyag) in [#10507](https://github.com/GreptimeTeam/greptimedb/pull/10507)
* feat: add an admin function to discard pending WAL tails by [@fengjiachun](https://github.com/fengjiachun) in [#10477](https://github.com/GreptimeTeam/greptimedb/pull/10477)
* feat(meta): add shared batch lookups for table metadata caches by [@WenyXu](https://github.com/WenyXu) in [#10527](https://github.com/GreptimeTeam/greptimedb/pull/10527)
* feat(meta-srv): check pending WAL tails before a repartition starts by [@fengjiachun](https://github.com/fengjiachun) in [#10504](https://github.com/GreptimeTeam/greptimedb/pull/10504)
* feat(query): opt-in experimental factorized join aggregation rewrite (WIP) by [@discord9](https://github.com/discord9) in [#9546](https://github.com/GreptimeTeam/greptimedb/pull/9546)
* feat(postgres): jsonl COPY FROM STDIN via the arrow-json engine by [@sunng87](https://github.com/sunng87) in [#10109](https://github.com/GreptimeTeam/greptimedb/pull/10109)
* feat(mito): integrate opt-in authoritative Narthex storage by [@evenyag](https://github.com/evenyag) in [#10526](https://github.com/GreptimeTeam/greptimedb/pull/10526)
* feat(promql): read the quantile parameter at every grid point by [@discord9](https://github.com/discord9) in [#10509](https://github.com/GreptimeTeam/greptimedb/pull/10509)
* feat: hand a region over to the object store WAL during catchup by [@fengjiachun](https://github.com/fengjiachun) in [#10589](https://github.com/GreptimeTeam/greptimedb/pull/10589)
* feat(meta): add object-store authority state machine and single writer by [@Alorun](https://github.com/Alorun) in [#10588](https://github.com/GreptimeTeam/greptimedb/pull/10588)
* feat(promql): answer the shapes the native route refused for want of a rule by [@discord9](https://github.com/discord9) in [#10611](https://github.com/GreptimeTeam/greptimedb/pull/10611)
* feat(mito): build native series indexes with certified time-window coverage by [@evenyag](https://github.com/evenyag) in [#10615](https://github.com/GreptimeTeam/greptimedb/pull/10615)
* feat(mito): compact native series indexes within a coverage window by [@evenyag](https://github.com/evenyag) in [#10649](https://github.com/GreptimeTeam/greptimedb/pull/10649)
* feat(mito2): hand a region over from its source without replaying in catchup by [@fengjiachun](https://github.com/fengjiachun) in [#10641](https://github.com/GreptimeTeam/greptimedb/pull/10641)
* feat(mito): store native histograms in narthex samples by [@killme2008](https://github.com/killme2008) in [#10667](https://github.com/GreptimeTeam/greptimedb/pull/10667)
* feat(log-store): list the regions that hold unreleased object store WAL entries by [@fengjiachun](https://github.com/fengjiachun) in [#10687](https://github.com/GreptimeTeam/greptimedb/pull/10687)
* feat(mito2): show SST levels in verbose analyze output by [@evenyag](https://github.com/evenyag) in [#10713](https://github.com/GreptimeTeam/greptimedb/pull/10713)
* feat(index): align MG capacity with KLL and add indexed Puffin blob lookups by [@WenyXu](https://github.com/WenyXu) in [#10711](https://github.com/GreptimeTeam/greptimedb/pull/10711)
* feat(mito2): group Narthex sample blocks within physical parts by [@evenyag](https://github.com/evenyag) in [#10712](https://github.com/GreptimeTeam/greptimedb/pull/10712)
* feat(promql): apply OTLP delta math per series in native rate and increase by [@killme2008](https://github.com/killme2008) in [#10673](https://github.com/GreptimeTeam/greptimedb/pull/10673)
* feat(promql): fold native histograms over multi-input trees natively by [@killme2008](https://github.com/killme2008) in [#10677](https://github.com/GreptimeTeam/greptimedb/pull/10677)
* feat: answer scalar COUNT on Mito from SST metadata by [@Aumnertic](https://github.com/Aumnertic) in [#9891](https://github.com/GreptimeTeam/greptimedb/pull/9891)
* feat(promql): answer integer fields natively as Float64 by [@killme2008](https://github.com/killme2008) in [#10668](https://github.com/GreptimeTeam/greptimedb/pull/10668)
* feat(auth): make table permission checks schema-aware and guard flow … by [@shuiyisong](https://github.com/shuiyisong) in [#10708](https://github.com/GreptimeTeam/greptimedb/pull/10708)
* feat(query): prune iceberg_hash partitions on literal equality by [@v0y4g3r](https://github.com/v0y4g3r) in [#10735](https://github.com/GreptimeTeam/greptimedb/pull/10735)
* feat(promql): split rankings and rewrites above a fold, refuse an empty count_values destination by [@discord9](https://github.com/discord9) in [#10720](https://github.com/GreptimeTeam/greptimedb/pull/10720)
* feat(promql): rate delta-marked native histograms natively by [@killme2008](https://github.com/killme2008) in [#10676](https://github.com/GreptimeTeam/greptimedb/pull/10676)
* feat(promql): let TQL discover metrics on the native route by [@killme2008](https://github.com/killme2008) in [#10674](https://github.com/GreptimeTeam/greptimedb/pull/10674)
* feat(promql): answer aliased TQL statements natively by [@killme2008](https://github.com/killme2008) in [#10669](https://github.com/GreptimeTeam/greptimedb/pull/10669)
* feat(promql): answer timestamp() over multi-field tables natively by [@killme2008](https://github.com/killme2008) in [#10670](https://github.com/GreptimeTeam/greptimedb/pull/10670)
* feat: read the object store WAL release bound of a region from its manifest by [@fengjiachun](https://github.com/fengjiachun) in [#10730](https://github.com/GreptimeTeam/greptimedb/pull/10730)
* feat(promql): run native PromQL over file-engine tables by [@killme2008](https://github.com/killme2008) in [#10680](https://github.com/GreptimeTeam/greptimedb/pull/10680)
* feat(promql): segment native histogram folds above a split by [@killme2008](https://github.com/killme2008) in [#10675](https://github.com/GreptimeTeam/greptimedb/pull/10675)
* feat(promql): read second, microsecond and nanosecond time indexes natively by [@killme2008](https://github.com/killme2008) in [#10671](https://github.com/GreptimeTeam/greptimedb/pull/10671)
* feat(mito2): take a region over from a source that reported no entry by [@fengjiachun](https://github.com/fengjiachun) in [#10761](https://github.com/GreptimeTeam/greptimedb/pull/10761)
* feat(promql): answer an append-mode table, and any k for limitk by [@discord9](https://github.com/discord9) in [#10650](https://github.com/GreptimeTeam/greptimedb/pull/10650)
* feat(meta-srv): add follower migration hooks for the migrate RPC and datanode drain by [@WenyXu](https://github.com/WenyXu) in [#10770](https://github.com/GreptimeTeam/greptimedb/pull/10770)
* feat: update dashboard to v0.14.8 by [@sunchanglong](https://github.com/sunchanglong) in [#10778](https://github.com/GreptimeTeam/greptimedb/pull/10778)
* feat(promql): run native PromQL over metric-engine physical tables by [@killme2008](https://github.com/killme2008) in [#10678](https://github.com/GreptimeTeam/greptimedb/pull/10678)
* feat(mito2): support direct flush of encoded Narthex parts by [@evenyag](https://github.com/evenyag) in [#10731](https://github.com/GreptimeTeam/greptimedb/pull/10731)
* feat(promql): answer an instant query of a range selector natively by [@killme2008](https://github.com/killme2008) in [#10672](https://github.com/GreptimeTeam/greptimedb/pull/10672)
* feat(promql): read sub-millisecond file-engine time indexes natively by [@killme2008](https://github.com/killme2008) in [#10703](https://github.com/GreptimeTeam/greptimedb/pull/10703)
* feat(query): add windowed PromQL evaluation by [@discord9](https://github.com/discord9) in [#10797](https://github.com/GreptimeTeam/greptimedb/pull/10797)
* feat: count exact files from metadata in partial COUNT scans by [@Aumnertic](https://github.com/Aumnertic) in [#10140](https://github.com/GreptimeTeam/greptimedb/pull/10140)
* feat(frontend): add TTL-based PromQL range cache by [@discord9](https://github.com/discord9) in [#10798](https://github.com/GreptimeTeam/greptimedb/pull/10798)
* feat(promql): narrow a __field__ scan, and declare the kind a broadcast answers by [@discord9](https://github.com/discord9) in [#10655](https://github.com/GreptimeTeam/greptimedb/pull/10655)
* feat(mito2): state on each SST whether it keeps its source rows' own sequences by [@discord9](https://github.com/discord9) in [#10822](https://github.com/GreptimeTeam/greptimedb/pull/10822)
* feat: report a downgraded region's last entry once durable and roll back for skip-WAL rows by [@fengjiachun](https://github.com/fengjiachun) in [#10765](https://github.com/GreptimeTeam/greptimedb/pull/10765)
* feat: merge metadata COUNT rows into the partial COUNT over a residual scan by [@Aumnertic](https://github.com/Aumnertic) in [#10447](https://github.com/GreptimeTeam/greptimedb/pull/10447)
* feat(http): support TLS for HTTP servers by [@WenyXu](https://github.com/WenyXu) in [#10775](https://github.com/GreptimeTeam/greptimedb/pull/10775)
* feat(mito): render scan details in tree explain plans by [@MichaelScofield](https://github.com/MichaelScofield) in [#10926](https://github.com/GreptimeTeam/greptimedb/pull/10926)
* feat(mito2): build Narthex series indexes eagerly by [@evenyag](https://github.com/evenyag) in [#10884](https://github.com/GreptimeTeam/greptimedb/pull/10884)
* feat: add streaming scan for relational external tables by [@tian1220A](https://github.com/tian1220A) in [#10617](https://github.com/GreptimeTeam/greptimedb/pull/10617)
* feat(mito2): recover a metric metadata region from its source before it is writable by [@fengjiachun](https://github.com/fengjiachun) in [#10905](https://github.com/GreptimeTeam/greptimedb/pull/10905)
* feat: answer metadata COUNT on metric engine logical regions by [@Aumnertic](https://github.com/Aumnertic) in [#10141](https://github.com/GreptimeTeam/greptimedb/pull/10141)
* feat(flow): remove the streaming executor and the dual-engine router by [@discord9](https://github.com/discord9) in [#9742](https://github.com/GreptimeTeam/greptimedb/pull/9742)
* feat(flow): per-flow query memory budget by [@discord9](https://github.com/discord9) in [#10266](https://github.com/GreptimeTeam/greptimedb/pull/10266)
* feat(query): allow a prepared Substrait payload on region requests by [@discord9](https://github.com/discord9) in [#10890](https://github.com/GreptimeTeam/greptimedb/pull/10890)
* feat(store-api): expose region index snapshots by [@WenyXu](https://github.com/WenyXu) in [#10882](https://github.com/GreptimeTeam/greptimedb/pull/10882)
* feat(flow): expose the flownode's query engine by [@discord9](https://github.com/discord9) in [#11004](https://github.com/GreptimeTeam/greptimedb/pull/11004)
* feat: update dashboard to v0.14.9 by [@sunchanglong](https://github.com/sunchanglong) in [#10990](https://github.com/GreptimeTeam/greptimedb/pull/10990)
* feat(meta): integrate object-store leader election and candidate discovery by [@Alorun](https://github.com/Alorun) in [#10760](https://github.com/GreptimeTeam/greptimedb/pull/10760)
* feat(metric-engine): include native histogram field in auto-created physical tables by [@shuiyisong](https://github.com/shuiyisong) in [#11029](https://github.com/GreptimeTeam/greptimedb/pull/11029)
* feat(mito2): enable metadata COUNT by default by [@Aumnertic](https://github.com/Aumnertic) in [#10889](https://github.com/GreptimeTeam/greptimedb/pull/10889)
* feat(store-api): fingerprint the rows a region scanner reads in a time range by [@killme2008](https://github.com/killme2008) in [#10638](https://github.com/GreptimeTeam/greptimedb/pull/10638)
* feat: add per-protocol options to store exemplars, disabled by default by [@shuiyisong](https://github.com/shuiyisong) in [#10962](https://github.com/GreptimeTeam/greptimedb/pull/10962)
* feat(sql): support CREATE and ALTER for HLL, KLL, and MG indexes by [@WenyXu](https://github.com/WenyXu) in [#11031](https://github.com/GreptimeTeam/greptimedb/pull/11031)
* feat(operator): replace flow row mirrors with dirty-window markers by [@discord9](https://github.com/discord9) in [#9476](https://github.com/GreptimeTeam/greptimedb/pull/9476)
* feat(query): cache partial aggregate states per time slice by [@killme2008](https://github.com/killme2008) in [#10623](https://github.com/GreptimeTeam/greptimedb/pull/10623)
* feat(mito2): inline the Narthex series index catalog by [@evenyag](https://github.com/evenyag) in [#10963](https://github.com/GreptimeTeam/greptimedb/pull/10963)
* feat(mito2): prune row groups for OR of fulltext term probes by [@discord9](https://github.com/discord9) in [#11084](https://github.com/GreptimeTeam/greptimedb/pull/11084)
* feat(query): collect the statistics of a distributed broadcast join by [@discord9](https://github.com/discord9) in [#10891](https://github.com/GreptimeTeam/greptimedb/pull/10891)
* feat: add a dedicated status code for schema type mismatches by [@dhruvxvaishnav](https://github.com/dhruvxvaishnav) in [#11032](https://github.com/GreptimeTeam/greptimedb/pull/11032)
* feat(meta-srv): make MySQL/PostgreSQL metadata pool options configurable by [@v0y4g3r](https://github.com/v0y4g3r) in [#11077](https://github.com/GreptimeTeam/greptimedb/pull/11077)
* feat(mito2): allow a conjunction branch in a fulltext OR chain by [@discord9](https://github.com/discord9) in [#11102](https://github.com/GreptimeTeam/greptimedb/pull/11102)
* feat(mito): account for region-local SST ingestion by [@WenyXu](https://github.com/WenyXu) in [#11096](https://github.com/GreptimeTeam/greptimedb/pull/11096)
* feat(table): prune row groups from an anchored regex prefix by [@discord9](https://github.com/discord9) in [#11109](https://github.com/GreptimeTeam/greptimedb/pull/11109)
* feat: add experimental_narthex to Prometheus endpoints and trim options by [@killme2008](https://github.com/killme2008) in [#11107](https://github.com/GreptimeTeam/greptimedb/pull/11107)
* feat(grafana): show remote compaction metrics and logs by [@WenyXu](https://github.com/WenyXu) in [#11099](https://github.com/GreptimeTeam/greptimedb/pull/11099)
* feat(repartition): accept multiple columns in repartition hints by [@WenyXu](https://github.com/WenyXu) in [#11112](https://github.com/GreptimeTeam/greptimedb/pull/11112)
* feat(mito2): prune fulltext row groups from regex literals by [@discord9](https://github.com/discord9) in [#11106](https://github.com/GreptimeTeam/greptimedb/pull/11106)
* feat(query): materialize the broadcast build in a physical stage by [@discord9](https://github.com/discord9) in [#10895](https://github.com/GreptimeTeam/greptimedb/pull/10895)
* feat(auth): filter catalog metadata by caller and authorize catalog-scoped routes without a schema by [@v0y4g3r](https://github.com/v0y4g3r) in [#11118](https://github.com/GreptimeTeam/greptimedb/pull/11118)
* feat(mito2): publish Narthex series indexes with samples by [@evenyag](https://github.com/evenyag) in [#11061](https://github.com/GreptimeTeam/greptimedb/pull/11061)
* feat(query): fall back to the frontend join when the broadcast materialization fails by [@discord9](https://github.com/discord9) in [#10896](https://github.com/GreptimeTeam/greptimedb/pull/10896)
* feat(mito2): query persisted column sketches through Region.Handle by [@WenyXu](https://github.com/WenyXu) in [#10296](https://github.com/GreptimeTeam/greptimedb/pull/10296)
* feat(mito2): tighten exact row-count statistics for Mito scans by [@Aumnertic](https://github.com/Aumnertic) in [#10933](https://github.com/GreptimeTeam/greptimedb/pull/10933)
* refactor!: remove datanode remote WAL index by [@WenyXu](https://github.com/WenyXu) in [#9563](https://github.com/GreptimeTeam/greptimedb/pull/9563)
* feat(otlp)!: support raw delta exponential histograms by [@shuiyisong](https://github.com/shuiyisong) in [#9754](https://github.com/GreptimeTeam/greptimedb/pull/9754)
* feat(mito2)!: add short-series IPC storage for Narthex by [@evenyag](https://github.com/evenyag) in [#10814](https://github.com/GreptimeTeam/greptimedb/pull/10814)
* feat(meta)!: negotiate admin responses and remove gRPC-port admin routes by [@WenyXu](https://github.com/WenyXu) in [#11129](https://github.com/GreptimeTeam/greptimedb/pull/11129)

### 🐛 Bug Fixes

* fix(session): respect supported read preferences in wire tests by [@WenyXu](https://github.com/WenyXu) in [#9550](https://github.com/GreptimeTeam/greptimedb/pull/9550)
* fix(log-store): keep the enqueued backlog on permanent object store errors by [@fengjiachun](https://github.com/fengjiachun) in [#9558](https://github.com/GreptimeTeam/greptimedb/pull/9558)
* fix(log-store): persist object store WAL region releases by [@fengjiachun](https://github.com/fengjiachun) in [#9579](https://github.com/GreptimeTeam/greptimedb/pull/9579)
* fix(flow): retain tracked write completion across transient failures by [@discord9](https://github.com/discord9) in [#9525](https://github.com/GreptimeTeam/greptimedb/pull/9525)
* fix(log-store): refuse to open object store WAL regions whose history is missing by [@fengjiachun](https://github.com/fengjiachun) in [#9561](https://github.com/GreptimeTeam/greptimedb/pull/9561)
* fix(meta): allow affinity fallback during failover by [@WenyXu](https://github.com/WenyXu) in [#9641](https://github.com/GreptimeTeam/greptimedb/pull/9641)
* fix(datanode): stop the object store WAL before the region server by [@fengjiachun](https://github.com/fengjiachun) in [#9639](https://github.com/GreptimeTeam/greptimedb/pull/9639)
* fix(log-store): refuse an object store that ignores conditional create by [@fengjiachun](https://github.com/fengjiachun) in [#9909](https://github.com/GreptimeTeam/greptimedb/pull/9909)
* fix(log-store): accept a retried first create of the conditional create probe by [@fengjiachun](https://github.com/fengjiachun) in [#10034](https://github.com/GreptimeTeam/greptimedb/pull/10034)
* fix: optimize Prometheus remote write v2 ingestion by [@shuiyisong](https://github.com/shuiyisong) in [#9928](https://github.com/GreptimeTeam/greptimedb/pull/9928)
* fix(meta): forward flushed Parquet bytes in region statistics by [@WenyXu](https://github.com/WenyXu) in [#10100](https://github.com/GreptimeTeam/greptimedb/pull/10100)
* fix(mito-codec): return the first field from dense decode_leftmost by [@Aumnertic](https://github.com/Aumnertic) in [#10090](https://github.com/GreptimeTeam/greptimedb/pull/10090)
* fix(mito2): prevent automatic compaction candidate starvation by [@v0y4g3r](https://github.com/v0y4g3r) in [#9946](https://github.com/GreptimeTeam/greptimedb/pull/9946)
* fix(grafana): correct autopilot counters and show baseline reasons by [@WenyXu](https://github.com/WenyXu) in [#10160](https://github.com/GreptimeTeam/greptimedb/pull/10160)
* fix(mito2): suppress redundant leader conversion warnings by [@WenyXu](https://github.com/WenyXu) in [#10213](https://github.com/GreptimeTeam/greptimedb/pull/10213)
* fix(mito2): publish manifest deltas by conditional create under a lease by [@fengjiachun](https://github.com/fengjiachun) in [#10234](https://github.com/GreptimeTeam/greptimedb/pull/10234)
* fix(mito2): check the lease before manifest commits and reload regions after conflicts by [@fengjiachun](https://github.com/fengjiachun) in [#10311](https://github.com/GreptimeTeam/greptimedb/pull/10311)
* fix(meta-srv): stop failing over regions that are still opening by [@WenyXu](https://github.com/WenyXu) in [#10290](https://github.com/GreptimeTeam/greptimedb/pull/10290)
* fix(log-store): close raft-engine engines on shutdown by [@AbstractBike](https://github.com/AbstractBike) in [#9518](https://github.com/GreptimeTeam/greptimedb/pull/9518)
* fix: honor the pipeline version header and URL parameter in Elasticsearch _bulk by [@fengyue-xve](https://github.com/fengyue-xve) in [#9452](https://github.com/GreptimeTeam/greptimedb/pull/9452)
* fix(log-store): skip objects collected below the boundary in WAL reads by [@fengjiachun](https://github.com/fengjiachun) in [#10343](https://github.com/GreptimeTeam/greptimedb/pull/10343)
* fix(datanode): keep flush task error status code and retry hint by [@WenyXu](https://github.com/WenyXu) in [#10360](https://github.com/GreptimeTeam/greptimedb/pull/10360)
* fix(meta): skip metric engine identity columns when merging partition columns by [@WenyXu](https://github.com/WenyXu) in [#10368](https://github.com/GreptimeTeam/greptimedb/pull/10368)
* fix(mito2): commit staging edits once when staging ends by [@fengjiachun](https://github.com/fengjiachun) in [#10322](https://github.com/GreptimeTeam/greptimedb/pull/10322)
* fix(build): restrict dashboard tokens to the GitHub origin by [@killme2008](https://github.com/killme2008) in [#10379](https://github.com/GreptimeTeam/greptimedb/pull/10379)
* fix(frontend): check table permissions for COPY FROM STDIN by [@killme2008](https://github.com/killme2008) in [#10374](https://github.com/GreptimeTeam/greptimedb/pull/10374)
* fix(mito2): notify flush waiters after failure cleanup by [@WenyXu](https://github.com/WenyXu) in [#10398](https://github.com/GreptimeTeam/greptimedb/pull/10398)
* fix(metric-engine): reuse existing column ids when adding columns is retried by [@WenyXu](https://github.com/WenyXu) in [#10372](https://github.com/GreptimeTeam/greptimedb/pull/10372)
* fix(mito2): coordinate region edits with repartition lifecycle requests by [@WenyXu](https://github.com/WenyXu) in [#10354](https://github.com/GreptimeTeam/greptimedb/pull/10354)
* fix(mito2): avoid unrelated sparse tag expansion during compaction by [@evenyag](https://github.com/evenyag) in [#10414](https://github.com/GreptimeTeam/greptimedb/pull/10414)
* fix(telemetry): avoid spurious log directory error on first start by [@shuxiachai](https://github.com/shuxiachai) in [#10446](https://github.com/GreptimeTeam/greptimedb/pull/10446)
* fix(mito2): cancel compaction merges at batch boundaries by [@WenyXu](https://github.com/WenyXu) in [#10411](https://github.com/GreptimeTeam/greptimedb/pull/10411)
* fix(mito2): wait for a stopped region's checkpoint before reopening it by [@fengjiachun](https://github.com/fengjiachun) in [#10376](https://github.com/GreptimeTeam/greptimedb/pull/10376)
* fix: improve exemplar handling and batch memory admission by [@shuiyisong](https://github.com/shuiyisong) in [#10363](https://github.com/GreptimeTeam/greptimedb/pull/10363)
* fix(postgres): account for buffered InfluxDB and OTLP COPY bodies by [@sunng87](https://github.com/sunng87) in [#10450](https://github.com/GreptimeTeam/greptimedb/pull/10450)
* fix(mito2): release the manifest lock while a downgrade waits for the checkpoint by [@fengjiachun](https://github.com/fengjiachun) in [#10468](https://github.com/GreptimeTeam/greptimedb/pull/10468)
* fix: return file logging initialization errors instead of panicking by [@WenyXu](https://github.com/WenyXu) in [#10478](https://github.com/GreptimeTeam/greptimedb/pull/10478)
* fix: avoid stack overflow on long UNION ALL chains by [@dayan02dev](https://github.com/dayan02dev) in [#10386](https://github.com/GreptimeTeam/greptimedb/pull/10386)
* fix: reject unsafe local COPY output filenames by [@fengjiachun](https://github.com/fengjiachun) in [#10462](https://github.com/GreptimeTeam/greptimedb/pull/10462)
* fix(datanode): keep remote dynamic filter registrations that race with query state removal by [@fengjiachun](https://github.com/fengjiachun) in [#10467](https://github.com/GreptimeTeam/greptimedb/pull/10467)
* fix(meta-srv): treat a missing region in the downgrade reply as a failure by [@fengjiachun](https://github.com/fengjiachun) in [#10485](https://github.com/GreptimeTeam/greptimedb/pull/10485)
* fix(operator): apply metric ingest TTL hints to physical tables by [@Tyagiquamar](https://github.com/Tyagiquamar) in [#9057](https://github.com/GreptimeTeam/greptimedb/pull/9057)
* fix: chunk RDS batch operations within parameter limits by [@WenyXu](https://github.com/WenyXu) in [#10489](https://github.com/GreptimeTeam/greptimedb/pull/10489)
* fix(metric): route logical table writes by internal table id by [@WenyXu](https://github.com/WenyXu) in [#10366](https://github.com/GreptimeTeam/greptimedb/pull/10366)
* fix(metasrv): reserve repartition region numbers before creating regions by [@WenyXu](https://github.com/WenyXu) in [#10524](https://github.com/GreptimeTeam/greptimedb/pull/10524)
* fix(meta-srv): skip upgraded regions on retry and recheck routes in region migration by [@fengjiachun](https://github.com/fengjiachun) in [#10498](https://github.com/GreptimeTeam/greptimedb/pull/10498)
* fix(mito-codec): align sparse metric rows with physical region fields by [@WenyXu](https://github.com/WenyXu) in [#10543](https://github.com/GreptimeTeam/greptimedb/pull/10543)
* fix(mito2): wait for a Leader lease before committing after a catchup by [@fengjiachun](https://github.com/fengjiachun) in [#10544](https://github.com/GreptimeTeam/greptimedb/pull/10544)
* fix(otlp): reject malformed cumulative histogram points by [@shuiyisong](https://github.com/shuiyisong) in [#10552](https://github.com/GreptimeTeam/greptimedb/pull/10552)
* fix(repartition): pause metadata compaction and clean up copied SSTs during sync by [@WenyXu](https://github.com/WenyXu) in [#10541](https://github.com/GreptimeTeam/greptimedb/pull/10541)
* fix: catch up a writable region that still awaits its Leader lease by [@fengjiachun](https://github.com/fengjiachun) in [#10559](https://github.com/GreptimeTeam/greptimedb/pull/10559)
* fix(promql): plan absent_over_time over a nameless multi-metric selector by [@discord9](https://github.com/discord9) in [#10512](https://github.com/GreptimeTeam/greptimedb/pull/10512)
* fix: reject JSON integers outside the u64/i64 range instead of rounding them by [@dayan02dev](https://github.com/dayan02dev) in [#10481](https://github.com/GreptimeTeam/greptimedb/pull/10481)
* fix(query): stop reporting CTEs as missing tables in range queries by [@dayan02dev](https://github.com/dayan02dev) in [#10397](https://github.com/GreptimeTeam/greptimedb/pull/10397)
* fix(function): align INSERT negative len handling with MySQL by [@boaz2026](https://github.com/boaz2026) in [#10519](https://github.com/GreptimeTeam/greptimedb/pull/10519)
* fix(deps): upgrade url to 2.5.9 by [@fengys1996](https://github.com/fengys1996) in [#10596](https://github.com/GreptimeTeam/greptimedb/pull/10596)
* fix(promql): answer a named selector over a missing table with the empty vector by [@discord9](https://github.com/discord9) in [#10472](https://github.com/GreptimeTeam/greptimedb/pull/10472)
* fix(mito2): keep a caught-up region writable on candidate leases by [@fengjiachun](https://github.com/fengjiachun) in [#10590](https://github.com/GreptimeTeam/greptimedb/pull/10590)
* fix(meta): persist segmented procedure checkpoints atomically on RDS by [@WenyXu](https://github.com/WenyXu) in [#10604](https://github.com/GreptimeTeam/greptimedb/pull/10604)
* fix(mito2): decouple table compaction upload and Arrow budgets by [@v0y4g3r](https://github.com/v0y4g3r) in [#10607](https://github.com/GreptimeTeam/greptimedb/pull/10607)
* fix: reject primary key encoding options on logical metric tables by [@shuiyisong](https://github.com/shuiyisong) in [#10624](https://github.com/GreptimeTeam/greptimedb/pull/10624)
* fix(mito2): estimate compaction memory per output by [@killme2008](https://github.com/killme2008) in [#10566](https://github.com/GreptimeTeam/greptimedb/pull/10566)
* fix(mito2): release write buffer memory that bulk memtable encoding saves by [@killme2008](https://github.com/killme2008) in [#10565](https://github.com/GreptimeTeam/greptimedb/pull/10565)
* fix: skip inactive datanodes during inspection and expire stale registrations by [@WenyXu](https://github.com/WenyXu) in [#10630](https://github.com/GreptimeTeam/greptimedb/pull/10630)
* fix: honor LIMIT when copying a table to a file by [@pcbeingused33](https://github.com/pcbeingused33) in [#10639](https://github.com/GreptimeTeam/greptimedb/pull/10639)
* fix(mito2): run the work held back by the Leader lease wait once the region can run it by [@fengjiachun](https://github.com/fengjiachun) in [#10618](https://github.com/GreptimeTeam/greptimedb/pull/10618)
* fix(query): prune logical metric scans by table ID by [@evenyag](https://github.com/evenyag) in [#10645](https://github.com/GreptimeTeam/greptimedb/pull/10645)
* fix(mito2): make table compaction publication retries idempotent by [@WenyXu](https://github.com/WenyXu) in [#10651](https://github.com/GreptimeTeam/greptimedb/pull/10651)
* fix(procedure): recover from the last readable checkpoint by [@WenyXu](https://github.com/WenyXu) in [#10612](https://github.com/GreptimeTeam/greptimedb/pull/10612)
* fix(mito2): allow table compaction publication after adding nullable sparse tags by [@WenyXu](https://github.com/WenyXu) in [#10681](https://github.com/GreptimeTeam/greptimedb/pull/10681)
* fix(meta): check for a follower on the migration target before opening the candidate by [@fengjiachun](https://github.com/fengjiachun) in [#10684](https://github.com/GreptimeTeam/greptimedb/pull/10684)
* fix(promql): treat equal histogram start timestamps as no reset by [@killme2008](https://github.com/killme2008) in [#10660](https://github.com/GreptimeTeam/greptimedb/pull/10660)
* fix(promql): plan a float function over a split native histogram sum by [@killme2008](https://github.com/killme2008) in [#10663](https://github.com/GreptimeTeam/greptimedb/pull/10663)
* fix(mito2): apply time predicates before last-row selection on narthex reads by [@killme2008](https://github.com/killme2008) in [#10664](https://github.com/GreptimeTeam/greptimedb/pull/10664)
* fix(mito2): read narthex tables partitioned on a non-tag column by [@killme2008](https://github.com/killme2008) in [#10665](https://github.com/GreptimeTeam/greptimedb/pull/10665)
* fix(promql): publish legacy columns for native TQL in CTEs and flows by [@killme2008](https://github.com/killme2008) in [#10666](https://github.com/GreptimeTeam/greptimedb/pull/10666)
* fix(mito2): keep a region open when a flush-on-close cannot flush it by [@fengjiachun](https://github.com/fengjiachun) in [#10689](https://github.com/GreptimeTeam/greptimedb/pull/10689)
* fix: parse csv numbers from text for BIGINT UNSIGNED and with skip_bad_records in COPY FROM by [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) in [#10643](https://github.com/GreptimeTeam/greptimedb/pull/10643)
* fix: pre-encode sparse primary keys for exemplar and SQL writes by [@shuiyisong](https://github.com/shuiyisong) in [#10625](https://github.com/GreptimeTeam/greptimedb/pull/10625)
* fix(mito2): read committed compaction inputs during edit and alter by [@WenyXu](https://github.com/WenyXu) in [#10706](https://github.com/GreptimeTeam/greptimedb/pull/10706)
* fix(mito2): hand a follower over while an earlier instance's tail replay runs by [@fengjiachun](https://github.com/fengjiachun) in [#10699](https://github.com/GreptimeTeam/greptimedb/pull/10699)
* fix(promql): preserve precision in native histogram range sums and av… by [@shuiyisong](https://github.com/shuiyisong) in [#10657](https://github.com/GreptimeTeam/greptimedb/pull/10657)
* fix(promql): widen the regression intercept so a far horizon stops overflowing by [@discord9](https://github.com/discord9) in [#10724](https://github.com/GreptimeTeam/greptimedb/pull/10724)
* fix(flow): preserve time index column names in batching queries by [@QuakeWang](https://github.com/QuakeWang) in [#10751](https://github.com/GreptimeTeam/greptimedb/pull/10751)
* fix(operator): reconcile inserts with auto-created tables by [@dayan02dev](https://github.com/dayan02dev) in [#10718](https://github.com/GreptimeTeam/greptimedb/pull/10718)
* fix(function): handle mask 0 and panic in ipv4_to_cidr/ipv6_to_cidr by [@boaz2026](https://github.com/boaz2026) in [#10733](https://github.com/GreptimeTeam/greptimedb/pull/10733)
* fix(mito2): hand over WAL tails even when skip_wal is set by [@fengjiachun](https://github.com/fengjiachun) in [#10781](https://github.com/GreptimeTeam/greptimedb/pull/10781)
* fix(promql): pull native input while a dynamic scalar is pending by [@killme2008](https://github.com/killme2008) in [#10755](https://github.com/GreptimeTeam/greptimedb/pull/10755)
* fix(servers): reject repeated and reserved label names in remote write v1 by [@killme2008](https://github.com/killme2008) in [#10790](https://github.com/GreptimeTeam/greptimedb/pull/10790)
* fix(servers): map NaN OTLP log attributes to null and clamp v0 span durations by [@killme2008](https://github.com/killme2008) in [#10789](https://github.com/GreptimeTeam/greptimedb/pull/10789)
* fix(promql): keep NULL rows of native instant selectors by [@killme2008](https://github.com/killme2008) in [#10762](https://github.com/GreptimeTeam/greptimedb/pull/10762)
* fix(servers): reject out-of-range PG timestamp params and multi-statement parse by [@killme2008](https://github.com/killme2008) in [#10792](https://github.com/GreptimeTeam/greptimedb/pull/10792)
* fix(servers): reject out-of-range MySQL integer params and fix TIME param unit by [@killme2008](https://github.com/killme2008) in [#10791](https://github.com/GreptimeTeam/greptimedb/pull/10791)
* fix(postgres): account CSV and JSONL COPY memory by [@sunng87](https://github.com/sunng87) in [#10493](https://github.com/GreptimeTeam/greptimedb/pull/10493)
* fix(meta): honor user providers for admin endpoints by [@WenyXu](https://github.com/WenyXu) in [#10774](https://github.com/GreptimeTeam/greptimedb/pull/10774)
* fix(servers): mask internal errors in Prometheus HTTP API responses by [@killme2008](https://github.com/killme2008) in [#10793](https://github.com/GreptimeTeam/greptimedb/pull/10793)
* fix(mito2): hand over a region awaiting the Leader lease of another migration by [@fengjiachun](https://github.com/fengjiachun) in [#10796](https://github.com/GreptimeTeam/greptimedb/pull/10796)
* fix(postgres): check the COPY FROM STDIN payload bound first and make it configurable by [@sunng87](https://github.com/sunng87) in [#10632](https://github.com/GreptimeTeam/greptimedb/pull/10632)
* fix: use local midnight as the default range ALIGN TO origin by [@vishalkotak](https://github.com/vishalkotak) in [#10795](https://github.com/GreptimeTeam/greptimedb/pull/10795)
* fix(promql): report a zero subquery step inside range functions as such by [@killme2008](https://github.com/killme2008) in [#10828](https://github.com/GreptimeTeam/greptimedb/pull/10828)
* fix(mito2): count written bytes of single-part bulk inserts by [@killme2008](https://github.com/killme2008) in [#10824](https://github.com/GreptimeTeam/greptimedb/pull/10824)
* fix(servers): spell Prometheus infinities as +Inf and keep Jaeger tags per trace by [@killme2008](https://github.com/killme2008) in [#10823](https://github.com/GreptimeTeam/greptimedb/pull/10823)
* fix: drop protobuf 2.x from the dependency graph (RUSTSEC-2024-0437) by [@sunng87](https://github.com/sunng87) in [#10821](https://github.com/GreptimeTeam/greptimedb/pull/10821)
* fix(mito2): reopen a stale Follower candidate whose rows the manifest covers during handover by [@fengjiachun](https://github.com/fengjiachun) in [#10863](https://github.com/GreptimeTeam/greptimedb/pull/10863)
* fix(promql): move the start of a native delta histogram with its reported time by [@killme2008](https://github.com/killme2008) in [#10849](https://github.com/GreptimeTeam/greptimedb/pull/10849)
* fix(frontend): honor disabled auto-create in Prometheus write batching by [@killme2008](https://github.com/killme2008) in [#10857](https://github.com/GreptimeTeam/greptimedb/pull/10857)
* fix(query): scope JSON2 type hints to individual scans by [@MichaelScofield](https://github.com/MichaelScofield) in [#10893](https://github.com/GreptimeTeam/greptimedb/pull/10893)
* fix(mito2): track a memtable SST before it is created by [@fengjiachun](https://github.com/fengjiachun) in [#10912](https://github.com/GreptimeTeam/greptimedb/pull/10912)
* fix: return an error instead of panicking on an invalid DECIMAL precision or scale by [@dayan02dev](https://github.com/dayan02dev) in [#10736](https://github.com/GreptimeTeam/greptimedb/pull/10736)
* fix(mito2): keep the staging session when dropping a staging region fails by [@killme2008](https://github.com/killme2008) in [#10932](https://github.com/GreptimeTeam/greptimedb/pull/10932)
* fix(operator): fill partition column defaults before routing inserts by [@killme2008](https://github.com/killme2008) in [#10917](https://github.com/GreptimeTeam/greptimedb/pull/10917)
* fix: bound the error copied into each procedure event row by [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) in [#10850](https://github.com/GreptimeTeam/greptimedb/pull/10850)
* fix(repartition): settle only the regions a merge refusal names by [@discord9](https://github.com/discord9) in [#10931](https://github.com/GreptimeTeam/greptimedb/pull/10931)
* fix(mito2): defer GC deletion when the manifest snapshot changes by [@v0y4g3r](https://github.com/v0y4g3r) in [#10950](https://github.com/GreptimeTeam/greptimedb/pull/10950)
* fix(meta): honor the configured selector when draining datanodes by [@WenyXu](https://github.com/WenyXu) in [#10915](https://github.com/GreptimeTeam/greptimedb/pull/10915)
* fix: return a mailbox reply that arrives together with the stream close by [@fengjiachun](https://github.com/fengjiachun) in [#10911](https://github.com/GreptimeTeam/greptimedb/pull/10911)
* fix(meta-srv): lock the target regions of a repartition group by [@killme2008](https://github.com/killme2008) in [#10936](https://github.com/GreptimeTeam/greptimedb/pull/10936)
* fix(mito): stop deleting narthex parts GC never judged by [@discord9](https://github.com/discord9) in [#10628](https://github.com/GreptimeTeam/greptimedb/pull/10628)
* fix(operator): keep table names paired with ids in DROP TABLE IF EXISTS by [@killme2008](https://github.com/killme2008) in [#10918](https://github.com/GreptimeTeam/greptimedb/pull/10918)
* fix(meta-srv): invalidate leader cache when non-txn writes fail by [@killme2008](https://github.com/killme2008) in [#10919](https://github.com/GreptimeTeam/greptimedb/pull/10919)
* fix(meta): prevent skip-WAL alters from deadlocking with repartition by [@WenyXu](https://github.com/WenyXu) in [#10955](https://github.com/GreptimeTeam/greptimedb/pull/10955)
* fix: report a panicked stream task instead of ending the query early by [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) in [#10907](https://github.com/GreptimeTeam/greptimedb/pull/10907)
* fix(auth): scope pipeline and dashboard checks and authorize prepared… by [@shuiyisong](https://github.com/shuiyisong) in [#10930](https://github.com/GreptimeTeam/greptimedb/pull/10930)
* fix(servers): record actual status code in gRPC RequestTimer by [@fengjiachun](https://github.com/fengjiachun) in [#10807](https://github.com/GreptimeTeam/greptimedb/pull/10807)
* fix(mito2): fail stalled writes when dropping a region by [@fengjiachun](https://github.com/fengjiachun) in [#10806](https://github.com/GreptimeTeam/greptimedb/pull/10806)
* fix(servers): close and drain logical table batcher worker before exit by [@fengjiachun](https://github.com/fengjiachun) in [#10808](https://github.com/GreptimeTeam/greptimedb/pull/10808)
* fix: keep the column's precision for MySQL datetime params by [@vishalkotak](https://github.com/vishalkotak) in [#10979](https://github.com/GreptimeTeam/greptimedb/pull/10979)
* fix: drop a downgrade whose caller gave up before it fences the region by [@fengjiachun](https://github.com/fengjiachun) in [#10903](https://github.com/GreptimeTeam/greptimedb/pull/10903)
* fix(servers): encode MySQL TIME result columns in binary protocol by [@fengjiachun](https://github.com/fengjiachun) in [#10876](https://github.com/GreptimeTeam/greptimedb/pull/10876)
* fix: roll back a migration whose source did not confirm it stopped writes by [@fengjiachun](https://github.com/fengjiachun) in [#10904](https://github.com/GreptimeTeam/greptimedb/pull/10904)
* fix(operator): validate vector dimensions on every column and reject short rows by [@killme2008](https://github.com/killme2008) in [#10923](https://github.com/GreptimeTeam/greptimedb/pull/10923)
* fix(metric-engine): drop cached logical metadata when recovering region state by [@killme2008](https://github.com/killme2008) in [#10921](https://github.com/GreptimeTeam/greptimedb/pull/10921)
* fix(flow): stop extrapolating calendar time windows from one probed width by [@killme2008](https://github.com/killme2008) in [#10922](https://github.com/GreptimeTeam/greptimedb/pull/10922)
* fix(mito2): keep null-count pruning exact after lossy column type changes by [@xingzihai](https://github.com/xingzihai) in [#11040](https://github.com/GreptimeTeam/greptimedb/pull/11040)
* fix(meta): join table lock key components with a slash by [@discord9](https://github.com/discord9) in [#11017](https://github.com/GreptimeTeam/greptimedb/pull/11017)
* fix(query): put pre-1970 microsecond and nanosecond rows in the right RANGE slots by [@dayan02dev](https://github.com/dayan02dev) in [#10908](https://github.com/GreptimeTeam/greptimedb/pull/10908)
* fix: don't prune with old stats when a type change breaks their order by [@vishalkotak](https://github.com/vishalkotak) in [#10862](https://github.com/GreptimeTeam/greptimedb/pull/10862)
* fix(mito2): drop a catchup whose caller gave up before it makes the region writable by [@fengjiachun](https://github.com/fengjiachun) in [#11063](https://github.com/GreptimeTeam/greptimedb/pull/11063)
* fix(operator): anchor COPY DATABASE FROM suffix filter and skip non-files by [@fengjiachun](https://github.com/fengjiachun) in [#11041](https://github.com/GreptimeTeam/greptimedb/pull/11041)
* fix(sql): honor IF NOT EXISTS in CREATE TABLE ... LIKE by [@fengjiachun](https://github.com/fengjiachun) in [#11044](https://github.com/GreptimeTeam/greptimedb/pull/11044)
* fix(query): reject invalid PromQL lookback values, default non-positive ones like Prometheus by [@boaz2026](https://github.com/boaz2026) in [#11056](https://github.com/GreptimeTeam/greptimedb/pull/11056)
* fix(meta): use byte ranges for RDS key prefixes by [@v0y4g3r](https://github.com/v0y4g3r) in [#11068](https://github.com/GreptimeTeam/greptimedb/pull/11068)
* fix(function): return NULL for a NULL k or pos in H3 functions by [@dayan02dev](https://github.com/dayan02dev) in [#11051](https://github.com/GreptimeTeam/greptimedb/pull/11051)
* fix(operator): accommodate existing schema and validate writes when auto-create is disabled by [@fengjiachun](https://github.com/fengjiachun) in [#11042](https://github.com/GreptimeTeam/greptimedb/pull/11042)
* fix(meta-srv): run keep-lease handlers after leader start by [@fengjiachun](https://github.com/fengjiachun) in [#11043](https://github.com/GreptimeTeam/greptimedb/pull/11043)
* fix(meta-srv): start and stop leadership listeners when election is disabled by [@fengjiachun](https://github.com/fengjiachun) in [#11045](https://github.com/GreptimeTeam/greptimedb/pull/11045)
* fix(metric-engine): preserve response extensions on physical region alter by [@HeartyYF](https://github.com/HeartyYF) in [#10832](https://github.com/GreptimeTeam/greptimedb/pull/10832)
* fix: reference stored column names verbatim in compaction and planners by [@discord9](https://github.com/discord9) in [#10976](https://github.com/GreptimeTeam/greptimedb/pull/10976)
* fix: quote a rendered DDL name only when it needs quoting by [@discord9](https://github.com/discord9) in [#10980](https://github.com/GreptimeTeam/greptimedb/pull/10980)
* fix: compare stored names exactly when altering or selecting objects by [@discord9](https://github.com/discord9) in [#10995](https://github.com/GreptimeTeam/greptimedb/pull/10995)
* fix: preserve JSON path indexes during SST index rebuilds by [@fengys1996](https://github.com/fengys1996) in [#10580](https://github.com/GreptimeTeam/greptimedb/pull/10580)
* fix(promql): read sample values in date functions with an argument by [@fengyue-xve](https://github.com/fengyue-xve) in [#9484](https://github.com/GreptimeTeam/greptimedb/pull/9484)
* fix(mito2): ignore Leader leases sent before a region entered staging by [@killme2008](https://github.com/killme2008) in [#10935](https://github.com/GreptimeTeam/greptimedb/pull/10935)
* fix(meta-srv): retire repartition sources when their group exits staging by [@killme2008](https://github.com/killme2008) in [#10944](https://github.com/GreptimeTeam/greptimedb/pull/10944)
* fix(promql): match set operators across unequal label schemas by [@discord9](https://github.com/discord9) in [#9396](https://github.com/GreptimeTeam/greptimedb/pull/9396)
* fix(datanode): log a rejected region write once by [@v0y4g3r](https://github.com/v0y4g3r) in [#11071](https://github.com/GreptimeTeam/greptimedb/pull/11071)
* fix(mito2): accept left-deep OR chains in the inverted index by [@discord9](https://github.com/discord9) in [#11088](https://github.com/GreptimeTeam/greptimedb/pull/11088)
* fix(mito2): move Narthex series indexes into the index directory by [@evenyag](https://github.com/evenyag) in [#11047](https://github.com/GreptimeTeam/greptimedb/pull/11047)
* fix(index): treat an empty bloom predicate list as no constraint by [@discord9](https://github.com/discord9) in [#11103](https://github.com/GreptimeTeam/greptimedb/pull/11103)
* fix(mito2): preserve remote compaction output after a schema alter by [@WenyXu](https://github.com/WenyXu) in [#10914](https://github.com/GreptimeTeam/greptimedb/pull/10914)
* fix(config): warn unknown keys in server TOML files by [@v0y4g3r](https://github.com/v0y4g3r) in [#11069](https://github.com/GreptimeTeam/greptimedb/pull/11069)
* fix(operator): fill omitted partition columns before routing Flight bulk inserts by [@killme2008](https://github.com/killme2008) in [#11114](https://github.com/GreptimeTeam/greptimedb/pull/11114)
* fix(flow): reject a negative EXPIRE AFTER by [@killme2008](https://github.com/killme2008) in [#11115](https://github.com/GreptimeTeam/greptimedb/pull/11115)
* fix(meta-srv): reject admin changes on a follower by [@killme2008](https://github.com/killme2008) in [#11116](https://github.com/GreptimeTeam/greptimedb/pull/11116)
* fix(servers): acknowledge discarded exemplars in remote write v2 by [@shuiyisong](https://github.com/shuiyisong) in [#11073](https://github.com/GreptimeTeam/greptimedb/pull/11073)
* fix: skip GC tables whose route can't be read and unstick one-window flow retries by [@killme2008](https://github.com/killme2008) in [#11133](https://github.com/GreptimeTeam/greptimedb/pull/11133)
* fix(operator): reject out-of-range PostgreSQL statement_timeout values by [@fengjiachun](https://github.com/fengjiachun) in [#11079](https://github.com/GreptimeTeam/greptimedb/pull/11079)
* fix(meta-srv): check procedure manager readiness before admitting region migrations by [@fengjiachun](https://github.com/fengjiachun) in [#11080](https://github.com/GreptimeTeam/greptimedb/pull/11080)
* fix(operator): record bulk insert rows in write progress by [@fengjiachun](https://github.com/fengjiachun) in [#11081](https://github.com/GreptimeTeam/greptimedb/pull/11081)
* fix(metric-engine): keep region count gauges in sync with engine state by [@fengjiachun](https://github.com/fengjiachun) in [#11083](https://github.com/GreptimeTeam/greptimedb/pull/11083)
* fix(operator): report target schema on ALTER DATABASE read-only error and return InvalidArguments for invalid DDL names by [@fengjiachun](https://github.com/fengjiachun) in [#11082](https://github.com/GreptimeTeam/greptimedb/pull/11082)
* fix(mito2): keep encoded SSTs after ambiguous flush commits by [@evenyag](https://github.com/evenyag) in [#11125](https://github.com/GreptimeTeam/greptimedb/pull/11125)
* fix!: drop unused MySQL/PG runtime_size and fix PG Describe column names by [@killme2008](https://github.com/killme2008) in [#10859](https://github.com/GreptimeTeam/greptimedb/pull/10859)
* fix(operator)!: require partition columns in the primary key for deduplicating tables by [@v0y4g3r](https://github.com/v0y4g3r) in [#11066](https://github.com/GreptimeTeam/greptimedb/pull/11066)

### ⚡ Performance

* perf: batch schema export requests by [@fengjiachun](https://github.com/fengjiachun) in [#9408](https://github.com/GreptimeTeam/greptimedb/pull/9408)
* perf: cache OTLP trace service and operation writes by [@shuiyisong](https://github.com/shuiyisong) in [#9432](https://github.com/GreptimeTeam/greptimedb/pull/9432)
* perf(log-store): fetch object store WAL replay segments concurrently by [@fengjiachun](https://github.com/fengjiachun) in [#9555](https://github.com/GreptimeTeam/greptimedb/pull/9555)
* perf(otlp): chunk trace spans across resource groups by [@killme2008](https://github.com/killme2008) in [#9621](https://github.com/GreptimeTeam/greptimedb/pull/9621)
* perf(log-store): reuse the release records the object store WAL recovery already read by [@fengjiachun](https://github.com/fengjiachun) in [#9645](https://github.com/GreptimeTeam/greptimedb/pull/9645)
* perf(log-store): keep the object store WAL reclaim boundary independent of the region count by [@fengjiachun](https://github.com/fengjiachun) in [#9644](https://github.com/GreptimeTeam/greptimedb/pull/9644)
* perf(mito2): keep short series unsplit in compaction merges by [@v0y4g3r](https://github.com/v0y4g3r) in [#9706](https://github.com/GreptimeTeam/greptimedb/pull/9706)
* perf(datanode): send the mito puts of one request to each worker at once by [@fengjiachun](https://github.com/fengjiachun) in [#9692](https://github.com/GreptimeTeam/greptimedb/pull/9692)
* perf: avoid duplicate OTLP histogram conversion by [@shuiyisong](https://github.com/shuiyisong) in [#9880](https://github.com/GreptimeTeam/greptimedb/pull/9880)
* perf(log-store): read object store WAL footers while the recovery listing goes on by [@fengjiachun](https://github.com/fengjiachun) in [#9889](https://github.com/GreptimeTeam/greptimedb/pull/9889)
* perf(mito2): pipeline compaction and parallelize decoding and encoding by [@v0y4g3r](https://github.com/v0y4g3r) in [#9945](https://github.com/GreptimeTeam/greptimedb/pull/9945)
* perf(mito2): read compaction input footers concurrently by [@v0y4g3r](https://github.com/v0y4g3r) in [#10000](https://github.com/GreptimeTeam/greptimedb/pull/10000)
* perf: push down COUNT and SUM for SST manifest queries by [@WenyXu](https://github.com/WenyXu) in [#9949](https://github.com/GreptimeTeam/greptimedb/pull/9949)
* perf: narrow remote read scans using time hints by [@fengys1996](https://github.com/fengys1996) in [#10180](https://github.com/GreptimeTeam/greptimedb/pull/10180)
* perf(puffin): reuse reader metadata and scoped cache keys by [@WenyXu](https://github.com/WenyXu) in [#10294](https://github.com/GreptimeTeam/greptimedb/pull/10294)
* perf(mito): reduce SST metadata memory overhead by [@WenyXu](https://github.com/WenyXu) in [#10356](https://github.com/GreptimeTeam/greptimedb/pull/10356)
* perf: batch logical table cleanup when dropping databases by [@WenyXu](https://github.com/WenyXu) in [#10461](https://github.com/GreptimeTeam/greptimedb/pull/10461)
* perf(table): prune by time range for filters on date_bin of the time index by [@florissmit10](https://github.com/florissmit10) in [#10345](https://github.com/GreptimeTeam/greptimedb/pull/10345)
* perf(query): fill TopK heaps early over filtered region scans by [@killme2008](https://github.com/killme2008) in [#10515](https://github.com/GreptimeTeam/greptimedb/pull/10515)
* perf(metric-engine): share logical column metadata by physical table by [@WenyXu](https://github.com/WenyXu) in [#10536](https://github.com/GreptimeTeam/greptimedb/pull/10536)
* perf(metric-engine): stream metadata copies during repartition by [@WenyXu](https://github.com/WenyXu) in [#10535](https://github.com/GreptimeTeam/greptimedb/pull/10535)
* perf(catalog): batch cached metadata reads for information schema scans by [@WenyXu](https://github.com/WenyXu) in [#10542](https://github.com/GreptimeTeam/greptimedb/pull/10542)
* perf(table): compile a regex predicate once per scan instead of once per batch by [@discord9](https://github.com/discord9) in [#10517](https://github.com/GreptimeTeam/greptimedb/pull/10517)
* perf(auth): skip unnecessary catalog lookups for table permissions by [@shuiyisong](https://github.com/shuiyisong) in [#10539](https://github.com/GreptimeTeam/greptimedb/pull/10539)
* perf(mito2): box file range streams to reduce state copies by [@killme2008](https://github.com/killme2008) in [#10235](https://github.com/GreptimeTeam/greptimedb/pull/10235)
* perf(mito2): prune files by their primary key range before reading footers by [@killme2008](https://github.com/killme2008) in [#10564](https://github.com/GreptimeTeam/greptimedb/pull/10564)
* perf(promql): hand series chunks between native operators in process by [@discord9](https://github.com/discord9) in [#10506](https://github.com/GreptimeTeam/greptimedb/pull/10506)
* perf(mito2): split seq scan ranges of files with disjoint primary keys by [@killme2008](https://github.com/killme2008) in [#10561](https://github.com/GreptimeTeam/greptimedb/pull/10561)
* perf(promql): return a fixed plan-metrics set instead of cloning the live one by [@discord9](https://github.com/discord9) in [#10525](https://github.com/GreptimeTeam/greptimedb/pull/10525)
* perf(promql): stop building label-set tables where they cannot collide by [@discord9](https://github.com/discord9) in [#10514](https://github.com/GreptimeTeam/greptimedb/pull/10514)
* perf(promql): look the routed identity up once per message by [@discord9](https://github.com/discord9) in [#10549](https://github.com/GreptimeTeam/greptimedb/pull/10549)
* perf(mito-codec): write dense string fields directly into the key buffer by [@g4lb](https://github.com/g4lb) in [#10728](https://github.com/GreptimeTeam/greptimedb/pull/10728)
* perf(mito): share SST caches with Narthex series and samples by [@evenyag](https://github.com/evenyag) in [#10659](https://github.com/GreptimeTeam/greptimedb/pull/10659)
* perf(query): prune iceberg_hash buckets across timestamp ranges by [@v0y4g3r](https://github.com/v0y4g3r) in [#10766](https://github.com/GreptimeTeam/greptimedb/pull/10766)
* perf(mito2): apply safe sequence overrides to Narthex SSTs by [@evenyag](https://github.com/evenyag) in [#10833](https://github.com/GreptimeTeam/greptimedb/pull/10833)
* perf(sketch): pick up upstream weighted KLL updates by [@WenyXu](https://github.com/WenyXu) in [#10888](https://github.com/GreptimeTeam/greptimedb/pull/10888)
* perf(mito2): reuse Arrow operation buffers in dense Narthex reads by [@evenyag](https://github.com/evenyag) in [#10818](https://github.com/GreptimeTeam/greptimedb/pull/10818)
* perf(query): push matching labels into native PromQL scans by [@evenyag](https://github.com/evenyag) in [#10834](https://github.com/GreptimeTeam/greptimedb/pull/10834)
* perf(mito2): reuse SST timestamp clipping in prepared scans by [@evenyag](https://github.com/evenyag) in [#10819](https://github.com/GreptimeTeam/greptimedb/pull/10819)
* perf(mito2): add byte-shuffled Zstd encoding for dense Float64 samples by [@evenyag](https://github.com/evenyag) in [#10817](https://github.com/GreptimeTeam/greptimedb/pull/10817)
* perf(mito2): index dense read-ahead windows by ordered offsets by [@evenyag](https://github.com/evenyag) in [#10831](https://github.com/GreptimeTeam/greptimedb/pull/10831)
* perf(promql): batch remaining windows of complete float series by [@evenyag](https://github.com/evenyag) in [#10829](https://github.com/GreptimeTeam/greptimedb/pull/10829)
* perf(mito2): reuse discovery keys when reading sample blocks by [@evenyag](https://github.com/evenyag) in [#10847](https://github.com/GreptimeTeam/greptimedb/pull/10847)
* perf(promql): locate duplicate grid points with an adjacent scan by [@evenyag](https://github.com/evenyag) in [#10827](https://github.com/GreptimeTeam/greptimedb/pull/10827)
* perf(mito2): cache decoded series indexes and prefetch discovery by [@evenyag](https://github.com/evenyag) in [#10836](https://github.com/GreptimeTeam/greptimedb/pull/10836)
* perf(query): port the native query fast-path bundle by [@evenyag](https://github.com/evenyag) in [#10835](https://github.com/GreptimeTeam/greptimedb/pull/10835)
* perf(table): prune by time range for date_trunc filters by [@discord9](https://github.com/discord9) in [#10358](https://github.com/GreptimeTeam/greptimedb/pull/10358)
* perf(mito2): schedule independent TWCS groups as remote jobs by [@v0y4g3r](https://github.com/v0y4g3r) in [#10782](https://github.com/GreptimeTeam/greptimedb/pull/10782)
* perf(mito2): read dense Narthex blocks with row sequences by [@evenyag](https://github.com/evenyag) in [#10953](https://github.com/GreptimeTeam/greptimedb/pull/10953)
* perf(promql): fold dense aggregate input in grid runs by [@evenyag](https://github.com/evenyag) in [#10958](https://github.com/GreptimeTeam/greptimedb/pull/10958)
* perf(promql): count evaluated samples from validity metadata by [@evenyag](https://github.com/evenyag) in [#10957](https://github.com/GreptimeTeam/greptimedb/pull/10957)
* perf(promql): gather dense instant output by grid run by [@evenyag](https://github.com/evenyag) in [#10960](https://github.com/GreptimeTeam/greptimedb/pull/10960)
* perf(promql): batch ready float range windows and output by [@evenyag](https://github.com/evenyag) in [#10961](https://github.com/GreptimeTeam/greptimedb/pull/10961)
* perf(mito2): filter sparse series keys before decoding labels by [@evenyag](https://github.com/evenyag) in [#10954](https://github.com/GreptimeTeam/greptimedb/pull/10954)
* perf: collect heartbeat SST statistics in one pass on the blocking pool by [@WenyXu](https://github.com/WenyXu) in [#10972](https://github.com/GreptimeTeam/greptimedb/pull/10972)
* perf: consolidate approved Narthex and native PromQL optimizations by [@evenyag](https://github.com/evenyag) in [#11030](https://github.com/GreptimeTeam/greptimedb/pull/11030)
* perf(mito2): coalesce small unordered bulk parts on write by [@killme2008](https://github.com/killme2008) in [#10965](https://github.com/GreptimeTeam/greptimedb/pull/10965)
* perf(query): reuse cached parsed partitions for region pruning by [@summer-boythink](https://github.com/summer-boythink) in [#10729](https://github.com/GreptimeTeam/greptimedb/pull/10729)
* perf(datanode): decouple region storage scans from heartbeat sends by [@WenyXu](https://github.com/WenyXu) in [#11072](https://github.com/GreptimeTeam/greptimedb/pull/11072)
* perf(query): take slices from the time bucket an aggregation groups by by [@killme2008](https://github.com/killme2008) in [#10653](https://github.com/GreptimeTeam/greptimedb/pull/10653)
* perf(mito2): refill idle remote compaction slots with L0 units by [@WenyXu](https://github.com/WenyXu) in [#10839](https://github.com/GreptimeTeam/greptimedb/pull/10839)
* perf(query): choose the slice width from the window span by [@killme2008](https://github.com/killme2008) in [#10658](https://github.com/GreptimeTeam/greptimedb/pull/10658)
* perf(frontend): key the rollup cache on the span an execution covered by [@discord9](https://github.com/discord9) in [#10906](https://github.com/GreptimeTeam/greptimedb/pull/10906)
* perf: skip unread time index and internal columns in unordered scans by [@killme2008](https://github.com/killme2008) in [#11126](https://github.com/GreptimeTeam/greptimedb/pull/11126)
* perf(mito2): overlap Parquet row group and Narthex sample reads by [@killme2008](https://github.com/killme2008) in [#11122](https://github.com/GreptimeTeam/greptimedb/pull/11122)

**Full changelog**: https://github.com/GreptimeTeam/greptimedb/compare/v1.3.2...v1.4.0-beta.1

## New Contributors

* [@Aumnertic](https://github.com/Aumnertic) made their first contribution in [#10933](https://github.com/GreptimeTeam/greptimedb/pull/10933)
* [@fengyue-xve](https://github.com/fengyue-xve) made their first contribution in [#9484](https://github.com/GreptimeTeam/greptimedb/pull/9484)
* [@HeartyYF](https://github.com/HeartyYF) made their first contribution in [#10832](https://github.com/GreptimeTeam/greptimedb/pull/10832)
* [@summer-boythink](https://github.com/summer-boythink) made their first contribution in [#10729](https://github.com/GreptimeTeam/greptimedb/pull/10729)
* [@dayan02dev](https://github.com/dayan02dev) made their first contribution in [#11051](https://github.com/GreptimeTeam/greptimedb/pull/11051)
* [@boaz2026](https://github.com/boaz2026) made their first contribution in [#11056](https://github.com/GreptimeTeam/greptimedb/pull/11056)
* [@vishalkotak](https://github.com/vishalkotak) made their first contribution in [#10862](https://github.com/GreptimeTeam/greptimedb/pull/10862)
* [@xingzihai](https://github.com/xingzihai) made their first contribution in [#11040](https://github.com/GreptimeTeam/greptimedb/pull/11040)
* [@Alorun](https://github.com/Alorun) made their first contribution in [#10760](https://github.com/GreptimeTeam/greptimedb/pull/10760)
* [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL) made their first contribution in [#10907](https://github.com/GreptimeTeam/greptimedb/pull/10907)
* [@g4lb](https://github.com/g4lb) made their first contribution in [#10728](https://github.com/GreptimeTeam/greptimedb/pull/10728)
* [@lczllx](https://github.com/lczllx) made their first contribution in [#10045](https://github.com/GreptimeTeam/greptimedb/pull/10045)
* [@pcbeingused33](https://github.com/pcbeingused33) made their first contribution in [#10639](https://github.com/GreptimeTeam/greptimedb/pull/10639)
* [@shuxiachai](https://github.com/shuxiachai) made their first contribution in [#10458](https://github.com/GreptimeTeam/greptimedb/pull/10458)
* [@florissmit10](https://github.com/florissmit10) made their first contribution in [#10345](https://github.com/GreptimeTeam/greptimedb/pull/10345)
* [@AbstractBike](https://github.com/AbstractBike) made their first contribution in [#9518](https://github.com/GreptimeTeam/greptimedb/pull/9518)
* [@NightG1owZ](https://github.com/NightG1owZ) made their first contribution in [#9700](https://github.com/GreptimeTeam/greptimedb/pull/9700)
* [@dxqlovestudy](https://github.com/dxqlovestudy) made their first contribution in [#9581](https://github.com/GreptimeTeam/greptimedb/pull/9581)

## All Contributors

We would like to thank the following contributors from the GreptimeDB community:

[@AbstractBike](https://github.com/AbstractBike), [@Alorun](https://github.com/Alorun), [@Aumnertic](https://github.com/Aumnertic), [@boaz2026](https://github.com/boaz2026), [@BootstrapperSBL](https://github.com/BootstrapperSBL), [@Byte-Naut](https://github.com/Byte-Naut), [@daviderli614](https://github.com/daviderli614), [@dayan02dev](https://github.com/dayan02dev), [@dhruvxvaishnav](https://github.com/dhruvxvaishnav), [@discord9](https://github.com/discord9), [@dxqlovestudy](https://github.com/dxqlovestudy), [@evenyag](https://github.com/evenyag), [@fengjiachun](https://github.com/fengjiachun), [@fengys1996](https://github.com/fengys1996), [@fengyue-xve](https://github.com/fengyue-xve), [@florissmit10](https://github.com/florissmit10), [@g4lb](https://github.com/g4lb), [@HeartyYF](https://github.com/HeartyYF), [@killme2008](https://github.com/killme2008), [@lczllx](https://github.com/lczllx), [@MichaelScofield](https://github.com/MichaelScofield), [@NightG1owZ](https://github.com/NightG1owZ), [@pcbeingused33](https://github.com/pcbeingused33), [@QuakeWang](https://github.com/QuakeWang), [@SAMARTHJAISWAL](https://github.com/SAMARTHJAISWAL), [@shuiyisong](https://github.com/shuiyisong), [@shuxiachai](https://github.com/shuxiachai), [@summer-boythink](https://github.com/summer-boythink), [@sunchanglong](https://github.com/sunchanglong), [@sunng87](https://github.com/sunng87), [@tian1220A](https://github.com/tian1220A), [@Tyagiquamar](https://github.com/Tyagiquamar), [@v0y4g3r](https://github.com/v0y4g3r), [@vishalkotak](https://github.com/vishalkotak), [@WenyXu](https://github.com/WenyXu), [@xingzihai](https://github.com/xingzihai), [@yihong0618](https://github.com/yihong0618)
