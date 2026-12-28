---
keywords: [GreptimeDB upgrade, upgrade example]
description: Introduce how to upgrade GreptimeDB to the latest version, including some incompatible changes and specific upgrade steps.
---

# Upgrade

## Overview

This guide provides upgrade instructions for GreptimeDB, including compatibility information and breaking changes for each version. Before upgrading, ensure you review the relevant breaking changes for your upgrade path.

For each upgrade, review the changes introduced after your current version up
to and including your target version. Reviewing intermediate releases does not
mean you need to install each one; follow the supported upgrade paths below.

For complete version history and feature additions, see the [Release Notes](/release-notes/).

## Trying v1.4 from v1.3

Test v1.4 pre-releases on a separate copy of your data.
Review [the v1.4 changes](#upgrading-from-v13-to-v14) and the [upgrade checklist](#upgrade-checklist).
If you run an earlier v1.3 patch, also review the intervening patch releases.

## Upgrade Paths to v1.3

### From v1.2 to v1.3

If you are running v1.2, you can upgrade directly to v1.3.
Review [Upgrading from v1.2 to v1.3](#upgrading-from-v12-to-v13) and complete
the related checks in the [Upgrade Checklist](#upgrade-checklist) before the
rollout.

### From v1.1 or Earlier

If you are upgrading to v1.3 from v1.1 or an earlier release, first review the
[upgrade paths to v1.2](#upgrade-paths-to-v12) and then apply the
[v1.3 breaking changes](#upgrading-from-v12-to-v13).

## Upgrade Paths to v1.2

### From v1.0 or v1.1 to v1.2

If you are currently running v1.0 or v1.1, you can upgrade directly to v1.2.
Review [Upgrading from v1.0 or v1.1 to v1.2](#upgrading-from-v10-or-v11-to-v12)
and complete the related checks in the [Upgrade Checklist](#upgrade-checklist)
before the rollout.
If you are starting from v1.0, also review [Metric Engine changes in v1.1](/1.1/user-guide/deployments-administration/upgrade/#metric-engine-changes-in-v11).

### From v0.17 or Earlier

If you are upgrading to v1.2 from v0.17 or an earlier release, first review the
relevant v1.0 upgrade path below and then apply the
[v1.2 breaking changes](#upgrading-from-v10-or-v11-to-v12).

For Metric Engine, also review the [v1.0 compaction guidance](/1.0/user-guide/deployments-administration/upgrade/#metric-engine-compaction-changes-in-v10)
and [Metric Engine changes in v1.1](/1.1/user-guide/deployments-administration/upgrade/#metric-engine-changes-in-v11).

## Upgrade Paths to v1.0

### From v0.16 to v1.0

If you are currently running v0.16, you can upgrade directly to v1.0. See [Upgrading from v0.16 to v1.0](#upgrading-from-v016-to-v10) for all relevant breaking changes.

### From v0.17 to v1.0

If you are currently running v0.17, you can upgrade directly to v1.0. See [Upgrading from v0.17 to v1.0](#upgrading-from-v017-to-v10) for breaking changes.

### From Earlier Versions

**Important:** This guide only covers upgrades from v0.16 and later versions.

If you are running a version earlier than v0.16, you must first upgrade to v0.16 by following the upgrade documentation for your current version. Once you have successfully upgraded to v0.16, you can then use this guide to upgrade to v1.0.

## Breaking Changes by Version

<AnchorAlias id="unreleased-changes-after-v140-beta1" />

### Unreleased changes after v1.4.0-beta.2

- `matches()` matches whole terms and ignores case. `matches(message, 'error')` matches `ERROR retry` but not `terror alert`. Upgrade every Frontend to get consistent results across nodes.
- A native inverted index replaces the Tantivy backend of full-text indexes. Existing files remain readable. To restore index pruning on files that have a Tantivy index, run `ADMIN BUILD_INDEX('table_name')` or let compaction rewrite them. In queries on `information_schema.statistics`, replace `greptime_index_type = 'fulltext_tantivy'` with `fulltext_inverted`.
- Nested attributes of OTLP metrics are now kept as flattened labels, so you can filter and group by them. Update queries that expect the previous label set. Keep each attribute set (resource, scope or data point) within 256 labels. Data points above this limit are rejected.

### Upgrading from v1.4.0-beta.1

Follow these steps if you used Narthex tables or exemplars on v1.4.0-beta.1.

- The time series ID (`__tsid`) of Narthex tables is computed differently, and existing rows keep their old IDs. Write the data into a new table after the upgrade. Do not run v1.4.0-beta.1 nodes together with later versions while writing to Narthex tables.
- Narthex physical tables can be partitioned only by `__table_id`, or by `__table_id` and `__tsid`. Remove other columns from the partition rule when you create the new table.
- New exemplars use the same new ID, which differs from the `__tsid` of samples in tables that use other storage formats. To join exemplars with samples in SQL, use the logical table ID and the labels.

<AnchorAlias id="unreleased-nightly-changes" />

### Upgrading from v1.3 to v1.4

#### Migrate streaming flows

Check `SELECT flow_name, options FROM information_schema.flows` before upgrading. For each entry with `"flow_type":"streaming"`, save the output of `SHOW CREATE FLOW flow_name`. If you skip migration, Flownode starts but logs a warning when it fails to recover each streaming flow. The flow remains listed in `information_schema.flows`, but it stops updating its sink table.

Drop and [recreate these flows](/user-guide/flow-computation/manage-flow.md) with persisted sources. A source with `ttl='instant'` retains no history to replay. Start retaining data before switching over and use an upstream copy if you need to backfill earlier rows.

Add `EVAL INTERVAL` to SQL flows without a usable time window, including simple projections. Each evaluation can read the entire source. Check the query cost and how the sink handles repeated rows before restarting writes.

#### Check partition rules and sparse keys

- Inspect `SHOW CREATE TABLE` for deduplicating tables. Every partition column must be a primary key column or the `TIME INDEX`. Existing rules stay in place, so rows with the same key and timestamp can still land in different regions. Correct incompatible DDL before restoring schemas. In a distributed cluster, [repartition](/user-guide/deployments-administration/manage-data/repartition.md) on supported columns and check for duplicates.
- For sparse primary keys, including Metric Engine keys, check large label sets before resuming ingestion. New encodings stop before the first label that would exceed **16 MiB** and omit all subsequent labels. Previously stored keys retain their labels. Later writes to the same series can use a different key. Metric Engine computes `__tsid` from all labels before truncation. Series that differ only in omitted labels keep distinct keys, but their labels look identical in query results. Reduce oversized labels upstream. Pre-encoded keys over the limit are rejected.

#### Update clients and probes

- Before upgrading, move [Metasrv admin API](/contributor-guide/metasrv/admin-api.md) requests from the gRPC port (default `3002`) to the HTTP listener (default `4000`). Switch health, leader, node-lease and heartbeat probes to `GET`. Include credentials with admin permission if Metasrv has a `user_provider`.
- Use `Accept: text/plain` only for clients that read the old text responses from `/admin/health`, `/admin/leader` or `/admin/heartbeat/help`. For JSON responses, omit the header or request `application/json`.
- Send maintenance writes to the leader throughout a rolling upgrade. Replace `GET /admin/maintenance?enable=true` or `?enable=false` with `POST /admin/maintenance/enable` or `POST /admin/maintenance/disable`. On the HTTP listener, `GET` only reads the current mode. A v1.3.2 follower can apply a maintenance change and return HTTP `200`; verify the state on the leader. Only builds that enforce leader-only maintenance writes but predate the new `503` response reject those writes on a follower with HTTP `500`.
- If an upgraded follower rejects a leader-only request with HTTP `503` and code `1012`, retry against the leader's HTTP address. HTTP `500` with code `1006` for a drain already running on the same Datanode is not a signal to retry on another Metasrv.
- If you use a custom `UserProvider`, implement `authorize_catalog` before relying on catalog-level requests such as `GET /v1/dashboards` or `GET /v1/users/current`. It denies access by default. Resource permissions still apply. With a permission checker, metadata queries such as `SELECT * FROM information_schema.tables` now filter rows for the caller. Run inventory and migration checks with an account that can see all the objects you need.
- Check clients that use PostgreSQL extended-protocol Describe. The column names now match the results of execution. `SHOW CREATE TABLE` returns `Table` and `Create Table`. [`SHOW VARIABLES`](/reference/sql/show.md#show-variables) preserves the spelling of query options such as `query.parallelism` and uppercases other names (for example, `time_zone` becomes `TIME_ZONE`). In GreptimeDB Enterprise, `SHOW TRIGGERS` returns `Triggers`.
- For OTLP metrics, compare legacy names and schemas with the [Prometheus mapping](/user-guide/ingest-data/for-observability/opentelemetry.md#prometheus-compatibility). Update queries and dashboards or write to a new destination if schemas conflict. `otlp_metric_compat` no longer switches conversion modes. Existing data is unchanged.
- Check `RANGE ... ALIGN` queries in non-UTC sessions. The default origin is now local midnight on January 1, 1970. Specify `TO` explicitly if you need a fixed origin and recompute affected rollups.
- Looking up a valid procedure ID with no recorded state returns code `1013` (`ResourceNotFound`) instead of `1004`. Metasrv `GET /admin/procedure/status` returns HTTP `404`, gRPC returns `NotFound`, PostgreSQL clients receive SQLSTATE `42704`, and MySQL clients receive `ER_UNKNOWN_ERROR`. A malformed ID still returns `1004`. Update clients that check for `1004`. During a rolling upgrade, `ADMIN procedure_state` on an older Frontend shows `Internal error: 1003` for this case.
- `count(DISTINCT 1)` now returns `1`, or `0` if no row matches. Earlier versions counted distinct timestamps. To count distinct timestamps, use `count(DISTINCT *)`, and recreate existing views that contain it.
- Check the parameter types of MySQL and PostgreSQL prepared statements. A value that the target type cannot represent, such as `2.7` for an `INT` column, is now rejected. Earlier versions truncated it.
- Configure write clients to retry HTTP `503`. Writes to a Region that is closed, moved or not yet open previously returned `400`, and writes that could not reach a Datanode or Metasrv returned `500`. Both now return `503`. A retry can write the same rows twice into an append-only table.
- Prometheus Remote Write now treats a label with an empty value as absent. If a sender writes such labels, new rows store `NULL` in place of `''` and start a new series. Change SQL filters such as `zone = ''` to also cover `NULL`, and expect `rate` and `increase` to miss the increment across the upgrade.

#### Check startup and memory budgets

- Test the permissions of every remote storage provider on Datanodes and Standalone. The new [startup probe](/user-guide/deployments-administration/configuration.md#storage-options) can stop startup if access under `.greptime_probe/` is denied.
- Remove the top-level `experimental_metric_export` setting from Frontend and Standalone. To enable the experimental export for a single [`COPY DATABASE ... TO`](/reference/sql/copy.md#copy-database) statement, add `experimental_metric_export='true'` to its `WITH` options. For packed snapshots, use [`--pack-metric-data`](./disaster-recovery/export-import-v2.md#use-metric-packed-snapshots) with `export-v2 create`.
- Remove `mysql.runtime_size` and `postgres.runtime_size`. By default, the server logs unknown TOML keys at the `ERROR` level and ignores them. With `--strict`, these keys prevent startup. Remove `wal.create_index` and `wal.dump_index_interval` for Kafka WAL. If you enabled the old index, allow for more reads during replay. Existing index files are left in place.
- The default `region_engine.mito.scan_memory_limit` rises from `25%` to `30%`. Read-ahead reserves 15% of any enabled limit, including explicit limits. Review [scan memory](/user-guide/deployments-administration/configuration.md#scan-memory-accounting) and leave room for query and cache memory. Concurrent range scans may bypass a small `range_result_cache_size` more often because loads and results held by readers now count toward cache budgets.
- Remove obsolete Mito options from `[region_engine.mito]`. These include `scan_parallelism`, `experimental_series_scan_v2`, `experimental_enable_series_index`, `experimental_enable_range_index`, `experimental_series_index_max_size`, `experimental_series_index_bucket_width`, `experimental_manifest_keep_removed_file_count` and `experimental_manifest_keep_removed_file_ttl`.
- Eligible scalar `COUNT` queries now use SST metadata by default. Set `region_engine.mito.experimental_metadata_aggr = false` to opt out.
- If you set `max_in_flight_write_bytes`, retest peak ingestion. Decoder buffers and estimated conversion memory now count toward the quota. Reduce batch size or concurrency if writes are rejected.
- Monitor failed compactions. Compaction now fails if an input data file is missing. Earlier versions skipped the file. Restore the missing object from a backup.
- If region failover is enabled, set `failure_detector.min_std_deviation` to at least `1ms`. Metasrv does not start with a smaller value.
- If you use a GreptimeDB Operator version earlier than v0.6.0, set the environment variable `GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE=true` on every Metasrv. These versions send maintenance requests to the gRPC port.

#### Metric exemplar storage

If you stored exemplars on an earlier v1.4 Nightly before the per-protocol switches were introduced,
enable the [protocol options](/user-guide/deployments-administration/configuration.md#protocol-options)
you need on each Frontend or Standalone instance.

- For Prometheus Remote Write, set `prom_store.store_exemplars = true`.
- For OTLP metrics, set `otlp.store_exemplars = true`.

Both options default to `false` and require `prom_store.with_metric_engine = true`
to store new exemplars. Previously stored exemplars remain queryable.

### Upgrading to v1.3.2

#### Check clients and import jobs

- Add authentication to `/debug/*` requests if Frontend or Standalone uses `user_provider`.
- For server-side file exports, check that export accounts have write permission and read access to the source tables. Database imports check destination table permissions. Custom permission checkers for experimental metric exports must grant `copy.to` in place of `database.export`.
- Review stored external-table options and object-storage credentials against the [COPY requirements](/reference/sql/copy.md). Configure [remote storage access](/user-guide/deployments-administration/configuration.md#sql-access-to-remote-storage) on every Frontend and Datanode if SQL clients should have restricted access. The default host list is unrestricted and the default credential policy allows server credentials.
- Prometheus Remote Write 1.0 now replaces invalid UTF-8 in label values with U+FFFD in `unchecked` mode, as in `lossy` mode. Label names are validated separately. Remote Write 2.0 ignores `prom_validation_mode` and rejects invalid UTF-8 in its symbol table.
- Check source columns inferred as numeric for `DECIMAL` overflow. JSON imports and CSV imports with `SKIP_BAD_RECORDS=false` can now fail on values that previously produced NULL. Compare previously imported high-precision decimals and JSON unsigned integers with the source if exact values matter.

#### Check stored data and cluster versions

- SSTs written by v1.3.2 may contain inverted index segments spanning multiple row groups. Older readers can silently omit matching rows. Use v1.2.0 or newer for every reader, including during rollback.
- Finish upgrading Datanodes before merging partitions with a v1.3.2 Metasrv. Older Datanodes reject its ownership check. Follow the [repartition prerequisites](/user-guide/deployments-administration/manage-data/repartition.md#prerequisites) if a merge reports SSTs with missing or mismatched partition expressions.
- For tables altered with `ADD COLUMN`, compare the primary key order in `SHOW CREATE TABLE` with the intended definition. In a distributed deployment, if table metadata is wrong and all regions have consistent metadata with the correct key order, run [`ADMIN reconcile_table`](/user-guide/deployments-administration/maintenance/table-reconciliation.md#primary-key-order-after-adding-a-column). Reconciliation updates metadata only. Reads of SSTs with incompatible dense primary key order now fail with `primary key has different prefix`. Reconciliation cannot repair those files. Also check previously added columns for missing comments, which upgrading does not restore.
- On tables partitioned by a non-primary-key column, verify the rows targeted by earlier `DELETE` statements. A successful delete on an older version could leave rows in place. Recheck affected results before repeating a delete.
- Recompute saved results if they depended on field filters or deleted values on `last_non_null` tables, primary key or time filters or top-N queries on external tables, or time-index `IN` lists mixing literals and expressions. These queries could omit matching rows or return stale values before v1.3.2.

### Upgrading to v1.3.1

These changes apply from v1.3.1. Upgrades from v1.2 or earlier also require the v1.3 checks.

#### OTLP log tables

New auto-created log tables use `greptime_log_v1`; existing tables keep their mapping. After upgrading all ingestion Frontends, select a new table with `X-Greptime-Log-Table-Name` to adopt the [new schema](/user-guide/ingest-data/for-observability/opentelemetry.md#data-model-1). Avoid concurrent creation by old and new Frontends or by `CREATE TABLE`.

#### Prometheus Remote Read

Check tables for non-string label columns, which Remote Read rejects; timestamp and sample-value columns are exempt. Review selectors against the [full-string and empty-label matching rules](/user-guide/ingest-data/for-observability/prometheus.md#remote-read-label-matching).

#### Database selection and administration privileges

HTTP database overrides and MySQL/PostgreSQL database selection check access permissions. Review client database names and grants:

- MySQL returns error `1046` for statements requiring a database when no usable default is selected. Select an authorized database first.
- PostgreSQL `SET search_path` selects the first authorized, existing database, or clears the selection if none qualifies.
- Administration functions require `ADMIN` privileges, including through `SELECT`. Check permissions for scripts that call them.

#### JSON log parsing

Malformed JSON follows the `ignore_errors` policy; `skip_error` controls pipeline execution errors separately. Check ingestion error handling against the [log API](/reference/pipeline/write-log-api.md#request-parameters).

#### Distributed deployments and write retries

Keep Datanode clocks synchronized and stop an old process before reusing its node ID. Process fencing takes full effect after all Metasrv nodes are upgraded.

A write whose leader lease expires during WAL append can return a retryable error after being applied. Handle possible duplicates when retrying writes to append-only tables.

#### Manually configured sparse primary keys

Before upgrading, check tables using `primary_key_encoding = 'sparse'` or the legacy `memtable.partition_tree.primary_key_encoding = 'sparse'` against the [supported schema](https://github.com/GreptimeTeam/greptimedb/pull/10020). Nonconforming schemas can fail validation during schema changes or reopening. Test migration to a supported configuration before upgrading; data and primary-key encoding are not migrated automatically. Normally managed metric-engine tables and ordinary dense tables are unaffected.

#### Credential redaction

Diagnostic configuration and startup logs redact or omit credentials. Preserve the original configuration and secrets for recovery; diagnostic output is not a credential backup.

### Upgrading from v1.2 to v1.3

#### Cluster upgrade and rollback order

Keep Metasrv [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md) enabled throughout the rolling upgrade. Disable it after all components have been upgraded. Batch GC in v1.3 uses a packed protocol with no legacy fallback; maintenance mode prevents it from running with mixed Metasrv and Datanode versions.

Upgrade all Datanodes before Frontends. Roll back Frontends before Datanodes, including rollbacks managed by the Operator.
v1.3 Frontend write retries depend on per-entry Datanode results. Mixing them with old Datanodes can replay successful writes and duplicate rows in append-mode tables. v1.3 PromQL plans also use functions unavailable on old Datanodes.

#### Query and client compatibility

| Change | Pre-upgrade check |
| --- | --- |
| MySQL text output truncates timestamp fractional seconds to microseconds. Stored nanoseconds remain unchanged. | Use an explicit string or integer cast in SQL when clients require full nanosecond precision. |
| PromQL subqueries without a step use a fixed one-minute step. | Specify `[range:step]` for a different interval. |
| PromQL range queries reject a range-vector root expression. | Use an instant query or reduce the range vector to an instant vector. |
| `median`, `approx_median`, and `approx_percentile_cont` return floating-point results for integer inputs. Exact median interpolates even-sized inputs. | Check types in views, Flow sink tables, and other fixed-schema consumers. |
| `REPLACE(s, '', replacement)` returns the original string. Generated column names for struct `unnest` change. | Review empty search strings and give expanded columns explicit aliases. |
| PostgreSQL result metadata reports OID aliases such as `REGCLASS` and `REGTYPE`. | Check client handling of result types. |
| `json_get*` and JSON2 field access return errors for invalid JSONPath expressions. | Use `$` or an empty string for the root; replace invalid paths such as `.` and `$.`. `json_path_match` still returns NULL for invalid paths. |
| SQL expression depth above `128` fails planning. | Simplify deeply nested generated queries. |
| PromQL vector matching derives result labels from `on`, `ignoring`, `group_left`, and `group_right`. A query fails when a match group has more than one series on the side that must be unique, or when matching produces duplicate result series. Comparison operators without `bool` keep `__name__`, except one-to-one `on(...)` matches that do not list `__name__`. | Review vector-matching queries, recording rules, and alert label templates. |
| OTLP metrics with a nonempty `service.namespace` use `job="<service.namespace>/<service.name>"` instead of the `service.name` value. This also applies when `otlp.experimental_enable_resource_info` is disabled. Existing rows are not relabeled. | Update dashboard selectors and alert rules. Queries that span the upgrade may need to match both label values. |

#### Prometheus HTTP API sample strings

Prometheus HTTP API sample strings may change, for example from `"1"` to `"1.0"`,
while finite numeric values remain unchanged. Update clients and snapshot tests
that compare sample strings to compare parsed numeric values instead.

#### OTLP delta metrics and the reserved temporality label

Before upgrading, check OTLP attributes for conflicts with the reserved
`otlp_aggregation_temporality` label. For fixed-schema destinations, check the
[schema and label requirements](/user-guide/ingest-data/for-observability/opentelemetry.md#delta-metric-compatibility).

If existing float series already carry `otlp_aggregation_temporality="delta"`,
`rate()` and `increase()` will treat them as deltas after upgrading, including
non-OTLP data. Review their labels and queries before upgrading; changing future
writes does not change stored labels.

#### Type changes on partition columns

Review schema-change scripts that modify columns used in persisted partition
expressions. Type changes are rejected except for timestamp unit widening that
keeps all partition boundaries representable. Check both stored timestamps and
partition boundaries against the target unit's range. See
[Modify column type](/reference/sql/alter.md#modify-column-type) for the restrictions.

#### Write requests and JSON2

Prometheus Remote Read, Remote Write, and Loki protobuf/Snappy push requests return HTTP 400 when their decompressed bodies exceed 512 MiB. This decompression limit does not apply to the Loki JSON push path.
When `max_in_flight_write_bytes` is configured, HTTP admission also counts decoded bodies and streamed bytes beyond `Content-Length`. Quota exhaustion returns HTTP 429 or gRPC `RESOURCE_EXHAUSTED`.
Compressed gRPC requests reserve `max_recv_message_size` before decoding. Size client batches and server quotas for decompressed data.

JSON2 type hints no longer accept `nullable` or `default`. Hinted fields are nullable, and missing values return NULL.
Supported types are `STRING`, `BIGINT`, `BIGINT UNSIGNED`, `DOUBLE`, and `BOOLEAN`, with aliases `INT64`, `UINT64`, and `FLOAT64`. Remove the old options and replace unsupported types.
JSON2 uses flat SSTs; CREATE and ALTER reject incompatible SST formats.

Bulk inserts, including Arrow Flight `DoPut`, are checked against the region schema before WAL persistence. Batches with mismatched Arrow types, nulls in non-nullable columns, or duplicate or unknown columns are rejected.
Regions in the primary-key SST format previously converted some representations, such as `LargeUtf8` for a string field, `LargeBinary` for a binary field, or a timestamp with a time zone. These batches are now rejected. Send each column with the region's declared Arrow type.
Bulk inserts into JSON2 columns are not supported and are rejected before WAL persistence.

#### Flow mirror write limits

Flow mirroring has a pending budget of 1,000,000 rows. Copies sent to different Flownodes count separately.
When the budget is exhausted, ordinary table writes can succeed while their Flow mirror batches are dropped, leaving gaps in Flow output.
Instant-TTL writes are rejected before Datanode dispatch. Split any single batch that exceeds the budget.
Monitor `greptime_table_operator_mirror_pending_rows` and `greptime_operator_dist_mirror_dropped_rows`.

#### Configuration and indexes

- The Mito default `auto_flush_interval` changes from `30m` to `10m`. Explicit global and table-level settings remain unchanged.
- Remove obsolete native-histogram experimental switches. They are ignored, including values set to `false`. Move `prom_validation_mode` from `[http]` to `[prom_store]`, preserving its value. The old location is ignored and falls back to `strict`; writes previously accepted with `lossy` or `unchecked` can then be rejected.
- Streaming query analysis is enabled by default. Remove the ignored `experimental_enable_explain_analyze_stream` key.
- Duplicate region-engine configurations fail startup. Retain one configuration per engine type.
- Rebuild legacy fulltext bloom indexes through compaction or `ADMIN BUILD_INDEX`. Data remains readable, but legacy indexes do not prune scans until rebuilt. After a downgrade, v2 indexes also fall back to scans. Tantivy-backed `matches_term` uses a full scan; `matches()` is unchanged.

#### UDDSketch state compatibility

`uddsketch_state` and `uddsketch_merge` produce a new binary format. v1.3 reads legacy states, but v1.2.1 cannot read new states.
Preserve pre-upgrade state data if rollback is required, and do not send newly generated states to old readers.

#### VRL Host Access Is Now Disabled by Default

**Impact:** Pipelines that use restricted VRL functions or arguments

Starting with v1.3.0, `pipeline.allow_vrl_host_access` defaults to `false`.
Existing pipelines that use restricted functions or arguments fail compilation
when first loaded from storage after an upgrade. Ingestion requests that use
these pipelines fail as a result.

**Action Required:**

- Review existing pipelines for [restricted VRL functions and arguments](/reference/pipeline/pipeline-config.md#vrl-host-access).
- Remove the restricted calls or arguments before upgrading. If all pipeline
  authors are trusted, you can instead set `allow_vrl_host_access = true` in the
  `[pipeline]` configuration on every Frontend or the standalone server and
  restart the affected servers.
- Use `POST /v1/pipelines/_dryrun` to validate affected pipelines with the target
  version and intended server configuration before rolling out the upgrade.

#### Scan memory accounting changes

After upgrading to v1.3, queries can reach a memory limit and fail even if
your configuration is unchanged. Review these settings before upgrading:

| Existing configuration | Change and recommended action |
| --- | --- |
| `scan_memory_limit` omitted | The default changes from `unlimited` to `25%` of available memory, respecting container limits. Set it explicitly to `"unlimited"` to keep scan-memory enforcement disabled. |
| Explicit nonzero `scan_memory_limit` | The new `scan_memory_mode` defaults to `basic`. Use `extended` if you need to continue counting batches produced by scans, and test whether your limit is sufficient. |
| `scan_memory_on_exhausted = "wait"` or `"wait(<duration>)"` | Queries now fail immediately instead of waiting for memory. Replace these values with `"fail"` and review application error handling. |

`extended` does not exactly restore the previous behavior: the same limit can
reject queries that previously succeeded. Review `query.memory_pool_size` as
well, because queries may now reach that limit sooner.
Setting `scan_memory_limit` to `0` or `"unlimited"` still disables only the scan
limit; it does not disable the query-memory limit or file-count checks.

Before rolling out the upgrade, test representative queries at your expected
concurrency and review alerts using `greptime_mito_scan_memory_usage_bytes`.
This metric does not represent total process memory. See
[scan memory accounting](/user-guide/deployments-administration/configuration.md#scan-memory-accounting)
for configuration details.

### Upgrading from v1.0 or v1.1 to v1.2

#### Removed PromQL `holt_winters`

**Impact:** PromQL query parsing

The `holt_winters` name has been removed. It was an alias kept for backward
compatibility; the function itself is unchanged and remains available as
`double_exponential_smoothing`, which GreptimeDB supported before v1.2 as well.

**Action Required:**

- Search dashboards, recording rules, alert rules, and API callers for
  `holt_winters(`
- Rename each call to `double_exponential_smoothing(...)`. The arguments and
  the results are identical:

  ```promql
  # Before v1.2
  holt_winters(prom_series[10s], 0.5, 0.1)

  # v1.2 and later
  double_exponential_smoothing(prom_series[10s], 0.5, 0.1)
  ```

- Re-run the affected queries in a staging environment after the change

#### Rejected `fill`, `fill_left`, and `fill_right` PromQL Modifiers

**Impact:** PromQL compatibility tightening to avoid incorrect query plans

v1.2 upgrades the PromQL parser, which makes the binary-operator modifiers
`fill`, `fill_left`, and `fill_right` syntactically valid for the first time,
as in `metric_a + fill(0) metric_b`. GreptimeDB does not implement the
outer-join semantics they require, so it rejects them, whether used directly or
nested, rather than planning them as ordinary inner joins.

Earlier releases could not parse these modifiers at all, so no query that
worked before v1.2 is affected. This is also unrelated to the SQL
`RANGE ... FILL` clause, which is unchanged.

**Action Required:**

- Search PromQL expressions for `fill(`, `fill_left(`, and `fill_right(`
- Rewrite any affected query so it does not depend on these modifiers

#### Pipeline Integer Narrowing Now Uses `on_failure`

**Impact:** Pipeline type coercion correctness

When a pipeline converts an integral input or a numeric string into a declared
integer type that cannot represent it, the value no longer wraps with modulo
semantics. It now follows the transform's `on_failure` policy. Previously `-1`
written to `uint8` was stored as `255`, and `256` written to `int8` was stored
as `0`.

This applies to `int8`, `int16`, `int32`, `uint8`, `uint16`, and `uint32`, and
to cross-sign conversions into `int64` and `uint64`. Float-to-integer behavior
is unchanged in this release.

**Action Required:**

- Review pipelines that write into narrow integer targets, or that may write
  negative values into unsigned targets
- If those pipelines relied on wraparound behavior, widen the target type or
  configure an explicit `on_failure` policy before upgrading
- Use `POST /v1/pipelines/_dryrun` or representative staging data to verify
  that boundary values now produce the expected error, default, or null outcome

#### Local SQL File Access Is Now Sandboxed

**Impact:** `COPY` and external-table workflows that read or write local files

Standalone deployments now resolve local SQL file paths inside
`storage.copy_root` (default `<data_home>/copy`). Distributed deployments reject
local-file SQL access entirely.

**Action Required:**

- Identify `COPY` statements and external tables that reference local paths
- If you run standalone, move those files under the sandbox, set
  `storage.copy_root` to a dedicated directory, or switch the workflow to
  object storage
- If you run distributed services, migrate local-file workflows to S3, OSS,
  GCS, or AzBlob before upgrading
- Follow [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md)
  for the detailed migration procedure

#### Removed `sparse_primary_key_encoding` Configuration

**Impact:** Metric engine configuration cleanup

GreptimeDB now always uses sparse primary key encoding for metric tables, and
the `sparse_primary_key_encoding` option has been removed. A configuration file
that still sets the key loads without error; the key is ignored.

**Action Required:**

- Remove `sparse_primary_key_encoding` from the `[region_engine.metric]` block
  in your configuration files, Helm values, and automation templates. Drop the
  older `experimental_sparse_primary_key_encoding` key as well if it is still
  present.
- If you previously set `sparse_primary_key_encoding = false`, note that v1.2
  no longer provides an opt-out
- Restart a staging environment with the cleaned configuration to confirm your
  deployment no longer depends on the removed setting

### Upgrading from v1.0.x to v1.1.4

#### OSS credential precedence

**Impact:** OSS authentication can use a different RAM role after an upgrade.

When upgrading from v1.0.x to v1.1.4, OSS tries ECS RAM Role credentials before
OIDC credentials. If both are available and the ECS role lacks the required OSS
permissions, table creation or writes can fail with `403 PermissionDenied`.

**Action Required:**

If you need to use the OIDC role, set `ALIBABA_CLOUD_ECS_METADATA_DISABLED=true`
in the GreptimeDB process environment and restart the affected instances.
See [Aliyun OSS credentials](/user-guide/deployments-administration/configuration.md#aliyun-oss-credentials)
for the credential lookup order.

### Upgrading from v0.17 to v1.0

For Metric Engine tables, review the [compaction guidance](/1.0/user-guide/deployments-administration/upgrade/#metric-engine-compaction-changes-in-v10) before
upgrading from v0.17 to v1.0 or later.

#### Jaeger HTTP Header Removal

**Impact:** HTTP header deprecation

The HTTP header `x-greptime-jaeger-time-range-for-operations` has been deprecated and removed.

**Action Required:**

- If you configured this header in your Jaeger data source or proxy, remove it from your configuration
- The header will no longer have any effect

#### Metric Engine Default Sparse Primary Key Encoding

**Impact:** Default configuration change with performance improvements

Metric Engine now enables **sparse primary key encoding** by default to improve storage efficiency and query performance for metric scenarios.

**Configuration Changes:**

- **NEW default:** `sparse_primary_key_encoding = true`
- **DEPRECATED:** `experimental_sparse_primary_key_encoding` (use `sparse_primary_key_encoding` instead)

**Action Required:**

- This change does not cause data format compatibility issues
- All metric tables will automatically use sparse encoding by default
- If you want to continue using the old encoding method, explicitly set:
  ```toml
  [[region_engine]]
  [region_engine.metric]
  sparse_primary_key_encoding = false
  ```

#### `greptime_identity` Pipeline JSON Behavior Change

**Impact:** JSON processing logic change

The JSON processing logic in `greptime_identity` pipeline has changed significantly:

**New Behavior:**

- Nested JSON objects are automatically flattened into separate columns using dot notation (e.g., `object.a`, `object.b`)
- Arrays are stored as JSON strings instead of JSON objects
- The `flatten_json_object` parameter has been removed
- A new `max_nested_levels` parameter controls flattening depth (default: 10 levels)
- When the depth limit is exceeded, remaining nested structures are serialized as JSON strings

**Action Required:**

1. Review your pipeline configurations that use `greptime_identity`
2. Remove any usage of the deprecated `flatten_json_object` parameter
3. Adjust queries that reference nested JSON fields to use the new dot notation
4. If you have deeply nested JSON (>10 levels), consider setting `max_nested_levels` appropriately

**Example:**

Before (v0.17):

```json
{ "user": { "name": "Alice", "age": 30 } }
```

Stored as a single JSON column.

After (v1.0):

```
user.name = "Alice"
user.age = 30
```

Stored as separate columns.

#### Metric Engine TSID Generation Algorithm Change

**Impact:** Time Series ID generation optimization with query implications

The TSID (Time Series ID) generation algorithm has been optimized by replacing `mur3::Hasher128` with the higher-performance `fxhash::FxHasher`, including a fast-path for series without NULL labels.

**Performance Improvements:**

- Regular scenarios: 5-6x faster
- Scenarios with NULL labels: ~2.5x faster

**Breaking Change Impact:**

This is a **breaking change** that affects time series identification:

- **Before upgrade (time < t):** Data uses the old algorithm to generate TSIDs
- **After upgrade (time > t):** Data uses the new algorithm to generate TSIDs

**Query Behavior:**

- Queries with time ranges that **span the upgrade time `t`** may experience slight discrepancies in time series matching near time `t`
- Queries with time ranges that **do not include `t`** are not affected

**Action Required:**

Choose one of the following upgrade strategies:

1. **Direct Upgrade (Recommended for most users):**
   - Accept minor query discrepancies near the upgrade time
   - Suitable if approximate results near the upgrade time are acceptable

2. **Export-Upgrade-Import (For zero tolerance):**
   - If you cannot accept any discrepancies, use this fully compatible upgrade method:
     1. Export all data before upgrading
     2. Upgrade to v1.0
     3. Import data back into the new version
   - Refer to [Backup & Restore Documentation](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-data/)

### Upgrading from v0.16 to v1.0

If you are upgrading from v0.16, you need to review:

1. **All breaking changes from v0.17 to v1.0** (listed above)
2. **v0.17.0 breaking changes** (listed below)

This ensures you're aware of all changes that occurred between v0.16 and v1.0.

### v0.17.0 Breaking Changes

#### Ordered-Set Aggregate Functions

**Impact:** SQL syntax change

Ordered-set aggregate functions now require a `WITHIN GROUP (ORDER BY …)` clause.

**Before:**

```sql
SELECT approx_percentile_cont(latency, 0.95) FROM metrics;
```

**After:**

```sql
SELECT approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY latency) FROM metrics;
```

**Action Required:** Update all queries using ordered-set aggregate functions (`approx_percentile_cont`, `approx_percentile_cont_weight`, etc.) to include the `WITHIN GROUP (ORDER BY …)` clause.

#### MySQL Protocol Comment Styling

**Impact:** Comment syntax strictness

Incorrect comment styling is no longer allowed in MySQL protocol. Comments must start with `--` instead of `---`.

**Before:**

```sql
--- This is a comment
SELECT * FROM metrics;
```

**After:**

```sql
-- This is a comment
SELECT * FROM metrics;
```

**Action Required:** Update any SQL scripts or queries that use `---` style comments to use the standard `--` format.

## Additional v1.0 Changes (Non-Breaking)

### v1.0.0-beta.3

#### Cache Configuration Improvements

The cache architecture has been refactored for better performance:

**New Configuration:**

- `region_engine.mito.manifest_cache_size` (default: 256MB) - specialized manifest file cache

**Removed Configuration:**

- `storage.cache_path`
- `storage.enable_read_cache`
- `storage.cache_capacity`

**Action Required:** Update your configuration files to use the new `manifest_cache_size` setting and remove the deprecated storage cache options.

### v1.0.0-beta.2

#### Improved Database Compatibility

- Numeric type aliases aligned with PostgreSQL and MySQL standards
- Better PostgreSQL extended query support
- Improved MySQL binary protocol handling

**Action Required:** Test your applications to ensure compatibility with the improved behavior.

## Minimizing Business Impact During Upgrade

Before upgrading GreptimeDB, it is essential to perform a comprehensive backup of your data to safeguard against potential data loss. This backup acts as a safety measure in the event of any issues during the upgrade process.

### Best Practices

#### Rolling Upgrade

Utilize [rolling upgrades](https://kubernetes.io/docs/tutorials/kubernetes-basics/update/update-intro/) on Kubernetes to update GreptimeDB instances incrementally. This approach replaces old instances with new ones while maintaining service availability and minimizing downtime.

#### Automatic Retries

Configure client applications to enable automatic retries with exponential backoff. This helps handle temporary service interruptions gracefully.

#### Temporary Pause of Write Operations

For applications that can tolerate brief maintenance windows, consider pausing write operations during the upgrade to ensure data consistency.

#### Double Writing

Implement double writing to both the old and new versions of GreptimeDB, then switch to the new version once you have verified that it is functioning correctly. This allows you to verify data consistency and gradually redirect read traffic to the upgraded version.

## Upgrade Checklist

Before upgrading to your target version, complete the following checklist:

### Pre-Upgrade

- [ ] If using OSS, review the [credential precedence](#oss-credential-precedence) and disable ECS metadata if needed
- [ ] Review all breaking changes relevant to your upgrade path
- [ ] **Backup all data and configurations**
- [ ] If upgrading to v1.2, search PromQL assets for `holt_winters(`, `fill(`, `fill_left(`, and `fill_right(`
- [ ] If upgrading to v1.2, identify `COPY` workflows and external tables that reference local file paths
- [ ] If upgrading to v1.2, review pipelines that narrow values into `int8`/`int16`/`int32`/`uint8`/`uint16`/`uint32`, or that write negative values into unsigned targets
- [ ] If upgrading to v1.3, check pipelines for [restricted VRL functions and arguments](/reference/pipeline/pipeline-config.md#vrl-host-access)
- [ ] Identify queries using ordered-set aggregate functions (if upgrading from v0.16 or earlier)
- [ ] Identify pipelines using `greptime_identity` with JSON data
- [ ] Check for usage of deprecated Jaeger HTTP header (if upgrading from v0.17 or earlier)
- [ ] Review metric tables if using Metric Engine
- [ ] If upgrading from v0.17 to v1.0 or later, follow the [Metric Engine compaction guidance](/1.0/user-guide/deployments-administration/upgrade/#metric-engine-compaction-changes-in-v10) to choose a window and decide whether to run SWCS before upgrading
- [ ] If upgrading from a version earlier than v1.1 to v1.1 or later, review [Metric Engine changes in v1.1](/1.1/user-guide/deployments-administration/upgrade/#metric-engine-changes-in-v11)

### Configuration Updates

- [ ] Update configuration files (remove deprecated cache settings)
- [ ] If upgrading to v1.0, update metric engine configuration if needed (`sparse_primary_key_encoding`)
- [ ] If upgrading to v1.2, remove the now-ignored `sparse_primary_key_encoding` and `experimental_sparse_primary_key_encoding` overrides
- [ ] If upgrading to v1.3, review `scan_memory_limit`, `scan_memory_mode`, and `scan_memory_on_exhausted` as described in [Scan memory accounting changes](#scan-memory-accounting-changes)
- [ ] If upgrading to v1.3, move `prom_validation_mode` from `[http]` to `[prom_store]`
- [ ] Update pipeline configurations (remove `flatten_json_object`, add `max_nested_levels` if needed)
- [ ] If upgrading to v1.2 standalone deployments, set `storage.copy_root` if the default sandbox path does not fit your workflow

### Code Updates

- [ ] If upgrading to v1.2, rename PromQL `holt_winters(...)` calls to `double_exponential_smoothing(...)`
- [ ] If upgrading to v1.2, rewrite PromQL queries that use `fill`, `fill_left`, or `fill_right`
- [ ] If upgrading to v1.2, update pipelines that relied on integer wraparound and set an explicit `on_failure` policy when needed
- [ ] If upgrading to v1.3, update dashboard selectors and alert rules that match the OTLP `job` label for resources with `service.namespace`
- [ ] Update SQL queries with ordered-set aggregates to use `WITHIN GROUP (ORDER BY ...)`
- [ ] Update SQL scripts using `---` comments to use `--`
- [ ] Update queries that access nested JSON fields to use dot notation
- [ ] Remove Jaeger header configuration if present

### Testing & Deployment

- [ ] Test the upgrade in a non-production environment
- [ ] If upgrading from v0.17 to v1.0 or later, test with historical SSTs and monitor memory usage, compaction progress, and query failures
- [ ] If upgrading to v1.2, dry-run representative pipeline inputs that hit integer boundaries and verify the expected `on_failure` result
- [ ] If upgrading to v1.2, validate the updated PromQL queries in staging
- [ ] If upgrading to v1.2, verify local-file `COPY` and external-table workflows after moving them into the sandbox or object storage
- [ ] Verify query results, especially for:
  - Ordered-set aggregate functions
  - Nested JSON data access
  - Metric queries (if affected by TSID change)
- [ ] Plan for rolling upgrade or maintenance window
- [ ] If upgrading to v1.3, keep Metasrv maintenance mode enabled during the rollout and upgrade all Datanodes before Frontends, as described in [Cluster upgrade and rollback order](#cluster-upgrade-and-rollback-order)
- [ ] Prepare rollback plan in case of issues
- [ ] Monitor system behavior after upgrade

### Special Considerations for Metric Engine Users

If you cannot accept query discrepancies near the upgrade time due to TSID algorithm change:

- [ ] Plan for export-upgrade-import process
- [ ] Allocate sufficient time for data export and import
- [ ] Refer to [Backup & Restore Documentation](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-data/)
