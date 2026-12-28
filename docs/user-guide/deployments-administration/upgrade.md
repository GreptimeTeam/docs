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

For the commands, the order of the components, verification, and rollback, see [Upgrade Procedure](/user-guide/deployments-administration/upgrade-procedure.md).

For complete version history and feature additions, see the [Release Notes](/release-notes/).

## Trying v1.4 from v1.3

Test v1.4 pre-releases on a separate copy of your data.
Review [the v1.4 changes](#upgrading-from-v13-to-v14) and the [upgrade checklist](#upgrade-checklist).
If you run an earlier v1.3 patch, also review the intervening patch releases.

<AnchorAlias id="from-v12-to-v13" />

<AnchorAlias id="from-v11-or-earlier" />

## Upgrade Paths to v1.3

v1.2 can upgrade directly to v1.3. From v1.1 or earlier, review the [upgrade paths to v1.2](#upgrade-paths-to-v12) first. See [Upgrade to v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#upgrade-paths-to-v13).

<AnchorAlias id="from-v10-or-v11-to-v12" />

<AnchorAlias id="from-v017-or-earlier" />

## Upgrade Paths to v1.2

v1.0 and v1.1 can upgrade directly to v1.2. From v0.17 or earlier, review the [upgrade paths to v1.0](#upgrade-paths-to-v10) first. See [Upgrade to v1.1 or v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#upgrade-paths-to-v12).

<AnchorAlias id="from-v016-to-v10" />

<AnchorAlias id="from-v017-to-v10" />

<AnchorAlias id="from-earlier-versions" />

## Upgrade Paths to v1.0

v0.16 and v0.17 can upgrade directly to v1.0. Upgrade earlier versions to v0.16 first. See [Upgrade to v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#upgrade-paths-to-v10).

## Breaking Changes by Version

<AnchorAlias id="unreleased-changes-after-v140-beta1" />

### Unreleased changes after v1.4.0-beta.2

- `matches()` matches whole terms and ignores case. `matches(message, 'error')` matches `ERROR retry` but not `terror alert`. Upgrade every Frontend to get consistent results across nodes.
- A native inverted index replaces the Tantivy backend of full-text indexes. Existing files remain readable. To restore index pruning on files that have a Tantivy index, run `ADMIN BUILD_INDEX('table_name')` or let compaction rewrite them. In queries on `information_schema.statistics`, replace `greptime_index_type = 'fulltext_tantivy'` with `fulltext_inverted`.
- Nested attributes of OTLP metrics are now kept as flattened labels, so you can filter and group by them. Update queries that expect the previous label set. Keep each attribute within 64 labels and each attribute set (resource, scope, or data point) within 256 labels. Data points above either limit are rejected.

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
- For OTLP metrics, compare legacy names and schemas with the [Prometheus mapping](/user-guide/ingest-data/for-observability/opentelemetry-metrics.md#prometheus-compatibility). Update queries and dashboards or write to a new destination if schemas conflict. `otlp_metric_compat` no longer switches conversion modes. Existing data is unchanged.
- Check `RANGE ... ALIGN` queries in non-UTC sessions. The default origin is now local midnight on January 1, 1970. Specify `TO` explicitly if you need a fixed origin and recompute affected rollups.
- Looking up a valid procedure ID with no recorded state returns code `1013` (`ResourceNotFound`) instead of `1004`. Metasrv `GET /admin/procedure/status` returns HTTP `404`, gRPC returns `NotFound`, PostgreSQL clients receive SQLSTATE `42704`, and MySQL clients receive `ER_UNKNOWN_ERROR`. A malformed ID still returns `1004`. Update clients that check for `1004`. During a rolling upgrade, `ADMIN procedure_state` on an older Frontend shows `Internal error: 1003` for this case.
- `count(DISTINCT 1)` now returns `1`, or `0` if no row matches. Earlier versions counted distinct timestamps. To count distinct timestamps, use `count(DISTINCT *)`, and recreate existing views that contain it.
- Check the parameter types of MySQL and PostgreSQL prepared statements. A value that the target type cannot represent, such as `2.7` for an `INT` column, is now rejected. Earlier versions truncated it.
- Configure write clients to retry HTTP `503`. Writes to a Region that is closed, moved or not yet open previously returned `400`, and writes that could not reach a Datanode or Metasrv returned `500`. Both now return `503`. A retry can write the same rows twice into an append-only table.
- Prometheus Remote Write now treats a label with an empty value as absent. If a sender writes such labels, new rows store `NULL` in place of `''` and start a new series. Change SQL filters such as `zone = ''` to also cover `NULL`, and expect `rate` and `increase` to miss the increment across the upgrade.

#### Check startup and memory budgets

- Test the permissions of every remote storage provider on Datanodes and Standalone. The new [startup probe](/user-guide/deployments-administration/configuration/storage.md) can stop startup if access under `.greptime_probe/` is denied.
- Remove the top-level `experimental_metric_export` setting from Frontend and Standalone. To enable the experimental export for a single [`COPY DATABASE ... TO`](/reference/sql/copy.md#copy-database) statement, add `experimental_metric_export='true'` to its `WITH` options. For packed snapshots, use [`--pack-metric-data`](./disaster-recovery/export-import-v2.md#use-metric-packed-snapshots) with `export-v2 create`.
- Remove `mysql.runtime_size` and `postgres.runtime_size`. By default, the server logs unknown TOML keys at the `ERROR` level and ignores them. With `--strict`, these keys prevent startup. Remove `wal.create_index` and `wal.dump_index_interval` for Kafka WAL. If you enabled the old index, allow for more reads during replay. Existing index files are left in place.
- The default `region_engine.mito.scan_memory_limit` rises from `25%` to `30%`. Read-ahead reserves 15% of any enabled limit, including explicit limits. Review [scan memory](/user-guide/deployments-administration/configuration/region-engine.md#scan-memory-accounting) and leave room for query and cache memory. Concurrent range scans may bypass a small `range_result_cache_size` more often because loads and results held by readers now count toward cache budgets.
- Remove obsolete Mito options from `[region_engine.mito]`. These include `scan_parallelism`, `experimental_series_scan_v2`, `experimental_enable_series_index`, `experimental_enable_range_index`, `experimental_series_index_max_size`, `experimental_series_index_bucket_width`, `experimental_manifest_keep_removed_file_count` and `experimental_manifest_keep_removed_file_ttl`.
- Eligible scalar `COUNT` queries now use SST metadata by default. Set `region_engine.mito.experimental_metadata_aggr = false` to opt out.
- If you set `max_in_flight_write_bytes`, retest peak ingestion. Decoder buffers and estimated conversion memory now count toward the quota. Reduce batch size or concurrency if writes are rejected.
- Monitor failed compactions. Compaction now fails if an input data file is missing. Earlier versions skipped the file. Restore the missing object from a backup.
- If region failover is enabled, set `failure_detector.min_std_deviation` to at least `1ms`. Metasrv does not start with a smaller value.
- If you use a GreptimeDB Operator version earlier than v0.6.0, set the environment variable `GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE=true` on every Metasrv. These versions send maintenance requests to the gRPC port.

#### Metric exemplar storage

If you stored exemplars on an earlier v1.4 Nightly before the per-protocol switches were introduced,
enable the [protocol options](/user-guide/deployments-administration/configuration/protocols.md)
you need on each Frontend or Standalone instance.

- For Prometheus Remote Write, set `prom_store.store_exemplars = true`.
- For OTLP metrics, set `otlp.store_exemplars = true`.

Both options default to `false` and require `prom_store.with_metric_engine = true`
to store new exemplars. Previously stored exemplars remain queryable.

### Upgrading to v1.3.2

Review these changes in [Upgrade to v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#upgrading-to-v132):

- <AnchorAlias id="check-clients-and-import-jobs" />[Check clients and import jobs](/user-guide/deployments-administration/upgrade/v1-3.md#check-clients-and-import-jobs)
- <AnchorAlias id="check-stored-data-and-cluster-versions" />[Check stored data and cluster versions](/user-guide/deployments-administration/upgrade/v1-3.md#check-stored-data-and-cluster-versions)

### Upgrading to v1.3.1

Review these changes in [Upgrade to v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#upgrading-to-v131):

- <AnchorAlias id="otlp-log-tables" />[OTLP log tables](/user-guide/deployments-administration/upgrade/v1-3.md#otlp-log-tables)
- <AnchorAlias id="prometheus-remote-read" />[Prometheus Remote Read](/user-guide/deployments-administration/upgrade/v1-3.md#prometheus-remote-read)
- <AnchorAlias id="database-selection-and-administration-privileges" />[Database selection and administration privileges](/user-guide/deployments-administration/upgrade/v1-3.md#database-selection-and-administration-privileges)
- <AnchorAlias id="json-log-parsing" />[JSON log parsing](/user-guide/deployments-administration/upgrade/v1-3.md#json-log-parsing)
- <AnchorAlias id="distributed-deployments-and-write-retries" />[Distributed deployments and write retries](/user-guide/deployments-administration/upgrade/v1-3.md#distributed-deployments-and-write-retries)
- <AnchorAlias id="manually-configured-sparse-primary-keys" />[Manually configured sparse primary keys](/user-guide/deployments-administration/upgrade/v1-3.md#manually-configured-sparse-primary-keys)
- <AnchorAlias id="credential-redaction" />[Credential redaction](/user-guide/deployments-administration/upgrade/v1-3.md#credential-redaction)

### Upgrading from v1.2 to v1.3

Review these changes in [Upgrade to v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#upgrading-from-v12-to-v13):

- <AnchorAlias id="cluster-upgrade-and-rollback-order" />[Cluster upgrade and rollback order](/user-guide/deployments-administration/upgrade/v1-3.md#cluster-upgrade-and-rollback-order)
- <AnchorAlias id="query-and-client-compatibility" />[Query and client compatibility](/user-guide/deployments-administration/upgrade/v1-3.md#query-and-client-compatibility)
- <AnchorAlias id="prometheus-http-api-sample-strings" />[Prometheus HTTP API sample strings](/user-guide/deployments-administration/upgrade/v1-3.md#prometheus-http-api-sample-strings)
- <AnchorAlias id="otlp-delta-metrics-and-the-reserved-temporality-label" />[OTLP delta metrics and the reserved temporality label](/user-guide/deployments-administration/upgrade/v1-3.md#otlp-delta-metrics-and-the-reserved-temporality-label)
- <AnchorAlias id="type-changes-on-partition-columns" />[Type changes on partition columns](/user-guide/deployments-administration/upgrade/v1-3.md#type-changes-on-partition-columns)
- <AnchorAlias id="write-requests-and-json2" />[Write requests and JSON2](/user-guide/deployments-administration/upgrade/v1-3.md#write-requests-and-json2)
- <AnchorAlias id="flow-mirror-write-limits" />[Flow mirror write limits](/user-guide/deployments-administration/upgrade/v1-3.md#flow-mirror-write-limits)
- <AnchorAlias id="configuration-and-indexes" />[Configuration and indexes](/user-guide/deployments-administration/upgrade/v1-3.md#configuration-and-indexes)
- <AnchorAlias id="uddsketch-state-compatibility" />[UDDSketch state compatibility](/user-guide/deployments-administration/upgrade/v1-3.md#uddsketch-state-compatibility)
- <AnchorAlias id="vrl-host-access-is-now-disabled-by-default" />[VRL Host Access Is Now Disabled by Default](/user-guide/deployments-administration/upgrade/v1-3.md#vrl-host-access-is-now-disabled-by-default)
- <AnchorAlias id="scan-memory-accounting-changes" />[Scan memory accounting changes](/user-guide/deployments-administration/upgrade/v1-3.md#scan-memory-accounting-changes)

### Upgrading from v1.0 or v1.1 to v1.2

Review these changes in [Upgrade to v1.1 or v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#upgrading-from-v10-or-v11-to-v12):

- <AnchorAlias id="removed-promql-holt_winters" />[Removed PromQL `holt_winters`](/user-guide/deployments-administration/upgrade/v1-2.md#removed-promql-holt_winters)
- <AnchorAlias id="rejected-fill-fill_left-and-fill_right-promql-modifiers" />[Rejected `fill`, `fill_left`, and `fill_right` PromQL Modifiers](/user-guide/deployments-administration/upgrade/v1-2.md#rejected-fill-fill_left-and-fill_right-promql-modifiers)
- <AnchorAlias id="pipeline-integer-narrowing-now-uses-on_failure" />[Pipeline Integer Narrowing Now Uses `on_failure`](/user-guide/deployments-administration/upgrade/v1-2.md#pipeline-integer-narrowing-now-uses-on_failure)
- <AnchorAlias id="local-sql-file-access-is-now-sandboxed" />[Local SQL File Access Is Now Sandboxed](/user-guide/deployments-administration/upgrade/v1-2.md#local-sql-file-access-is-now-sandboxed)
- <AnchorAlias id="removed-sparse_primary_key_encoding-configuration" />[Removed `sparse_primary_key_encoding` Configuration](/user-guide/deployments-administration/upgrade/v1-2.md#removed-sparse_primary_key_encoding-configuration)

### Upgrading from v1.0.x to v1.1.4

Review these changes in [Upgrade to v1.1 or v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#upgrading-from-v10x-to-v114):

- <AnchorAlias id="oss-credential-precedence" />[OSS credential precedence](/user-guide/deployments-administration/upgrade/v1-2.md#oss-credential-precedence)

### Upgrading from v0.17 to v1.0

Review these changes in [Upgrade to v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#upgrading-from-v017-to-v10):

- <AnchorAlias id="jaeger-http-header-removal" />[Jaeger HTTP Header Removal](/user-guide/deployments-administration/upgrade/v1-0.md#jaeger-http-header-removal)
- <AnchorAlias id="metric-engine-default-sparse-primary-key-encoding" />[Metric Engine Default Sparse Primary Key Encoding](/user-guide/deployments-administration/upgrade/v1-0.md#metric-engine-default-sparse-primary-key-encoding)
- <AnchorAlias id="greptime_identity-pipeline-json-behavior-change" />[`greptime_identity` Pipeline JSON Behavior Change](/user-guide/deployments-administration/upgrade/v1-0.md#greptime_identity-pipeline-json-behavior-change)
- <AnchorAlias id="metric-engine-tsid-generation-algorithm-change" />[Metric Engine TSID Generation Algorithm Change](/user-guide/deployments-administration/upgrade/v1-0.md#metric-engine-tsid-generation-algorithm-change)

### Upgrading from v0.16 to v1.0

Review both the v1.0 and v0.17.0 changes in [Upgrade to v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#upgrading-from-v016-to-v10).

### v0.17.0 Breaking Changes

Review these changes in [Upgrade to v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#v0170-breaking-changes):

- <AnchorAlias id="ordered-set-aggregate-functions" />[Ordered-Set Aggregate Functions](/user-guide/deployments-administration/upgrade/v1-0.md#ordered-set-aggregate-functions)
- <AnchorAlias id="mysql-protocol-comment-styling" />[MySQL Protocol Comment Styling](/user-guide/deployments-administration/upgrade/v1-0.md#mysql-protocol-comment-styling)

<AnchorAlias id="v100-beta3" />

<AnchorAlias id="cache-configuration-improvements" />

<AnchorAlias id="v100-beta2" />

<AnchorAlias id="improved-database-compatibility" />

## Additional v1.0 Changes (Non-Breaking)

Cache options and compatibility changes introduced in the v1.0 beta releases. See [Upgrade to v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#additional-v10-changes-non-breaking).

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

<AnchorAlias id="configuration-updates" />

<AnchorAlias id="code-updates" />

<AnchorAlias id="special-considerations-for-metric-engine-users" />

### Pre-Upgrade

- [ ] Review all breaking changes relevant to your upgrade path
- [ ] **Backup all data and configurations**
- [ ] Complete the checklist for each release on your upgrade path: [v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#checklist), [v1.1 and v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#checklist), [v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#checklist)

### Testing & Deployment

- [ ] Test the upgrade in a non-production environment
- [ ] Verify query results
- [ ] Plan for rolling upgrade or maintenance window
- [ ] Prepare rollback plan in case of issues
- [ ] Monitor system behavior after upgrade
