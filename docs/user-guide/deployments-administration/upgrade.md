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

<AnchorAlias id="trying-v14-from-v13" />

## Upgrade Paths to v1.4

v1.3 can upgrade directly to v1.4. From v1.2 or earlier, review the [upgrade paths to v1.3](#upgrade-paths-to-v13) first. See [Upgrade to v1.4](/user-guide/deployments-administration/upgrade/v1-4.md#upgrade-paths-to-v14).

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

<AnchorAlias id="unreleased-changes-after-v140-beta2" />

### Unreleased changes after v1.4.0-beta.3

These changes are not in beta.3. See [Unreleased changes after v1.4.0-beta.3](/user-guide/deployments-administration/upgrade/v1-4.md#unreleased-changes-after-v140-beta3).

### Upgrading to v1.4.0-beta.3

Review the [beta.3 compatibility changes](/user-guide/deployments-administration/upgrade/v1-4.md#upgrading-to-v140-beta3), including partition defaults, protocol changes, retries, and empty labels.

<AnchorAlias id="metric-exemplar-storage" />

<AnchorAlias id="upgrading-from-v140-beta1" />

### Upgrading from a v1.4 pre-release

If you used a v1.4 pre-release, see [Upgrading from a v1.4 pre-release](/user-guide/deployments-administration/upgrade/v1-4.md#upgrading-from-a-v14-pre-release), including Narthex and exemplar compatibility.

<AnchorAlias id="unreleased-nightly-changes" />

### Upgrading from v1.3 to v1.4

Review these changes in [Upgrade to v1.4](/user-guide/deployments-administration/upgrade/v1-4.md#upgrading-from-v13-to-v14):

- <AnchorAlias id="migrate-streaming-flows" />[Migrate streaming flows](/user-guide/deployments-administration/upgrade/v1-4.md#migrate-streaming-flows)
- <AnchorAlias id="check-partition-rules-and-sparse-keys" />[Check partition rules and sparse keys](/user-guide/deployments-administration/upgrade/v1-4.md#check-partition-rules-and-sparse-keys)
- <AnchorAlias id="update-clients-and-probes" />[Metasrv admin API and probes](/user-guide/deployments-administration/upgrade/v1-4.md#metasrv-admin-api-and-probes)
- [Queries and client protocols](/user-guide/deployments-administration/upgrade/v1-4.md#queries-and-client-protocols)
- [Prometheus and OpenTelemetry metrics](/user-guide/deployments-administration/upgrade/v1-4.md#prometheus-and-opentelemetry-metrics)
- [Writes](/user-guide/deployments-administration/upgrade/v1-4.md#writes)
- <AnchorAlias id="check-startup-and-memory-budgets" />[Configuration and startup](/user-guide/deployments-administration/upgrade/v1-4.md#configuration-and-startup)
- [Memory and compaction](/user-guide/deployments-administration/upgrade/v1-4.md#memory-and-compaction)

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
- [ ] Complete the checklist for each release on your upgrade path: [v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#checklist), [v1.1 and v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#checklist), [v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#checklist), [v1.4](/user-guide/deployments-administration/upgrade/v1-4.md#checklist)

### Testing & Deployment

- [ ] Test the upgrade in a non-production environment
- [ ] Verify query results
- [ ] Plan for rolling upgrade or maintenance window
- [ ] Prepare rollback plan in case of issues
- [ ] Monitor system behavior after upgrade
