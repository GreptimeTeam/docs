---
keywords: [system metadata, database names, table names, column data types, INFORMATION_SCHEMA]
description: Provides access to system metadata, such as database or table names, column data types, and INFORMATION_SCHEMA tables for querying GreptimeDB system metadata.
---

# INFORMATION_SCHEMA

`INFORMATION_SCHEMA` provides access to metadata such as database and table names and column data types. GreptimeDB also provides custom `INFORMATION_SCHEMA` tables for system, cluster, and runtime metadata.

Many `INFORMATION_SCHEMA` tables have a corresponding `SHOW` command. Unlike `SHOW`, `INFORMATION_SCHEMA` tables can be filtered, projected, and joined in SQL queries.

The tables below distinguish implemented metadata tables from compatibility tables that return no rows or are not supported.

## Tables for MySQL compatibility

| Table Name | Description |
| --- | --- |
| [`CHARACTER_SETS`](./character-sets.md) | provides information about available character sets. |
| `CHECK_CONSTRAINTS`| Not implemented. Returns zero rows. |
| [`COLLATIONS`](./collations.md) | Provides a list of collations that the server supports. |
| [`COLLATION_CHARACTER_SET_APPLICABILITY`](./collation-character-set-applicability.md) | Explains which collations apply to which character sets. |
| [`COLUMNS`](./columns.md) | Provides a list of columns for all tables. |
| `COLUMN_PRIVILEGES` | Not implemented. Returns zero rows. |
| `COLUMN_STATISTICS` | Not implemented. Returns zero rows. |
| [`ENGINES`](./engines.md) | Provides a list of supported storage engines. |
| `EVENTS` | Not implemented. Returns zero rows. |
| `FILES` | Not implemented. Returns zero rows. |
| `GLOBAL_STATUS` | Not implemented. Returns zero rows. |
| `GLOBAL_VARIABLES` | Not supported. |
| [`KEY_COLUMN_USAGE`](./key-column-usage.md) | Describes the key constraints of the columns, such as the primary key, and time index constraint. |
| `OPTIMIZER_TRACE` | Not implemented. Returns zero rows. |
| `PARAMETERS` | Not implemented. Returns zero rows. |
| [`PARTITIONS`](./partitions.md) | Provides a list of table partitions. |
| `PLUGINS` | Not implemented. Returns zero rows. |
| `PROCESSLIST` | Not implemented. Returns zero rows. |
| `PROFILING` | Not implemented. Returns zero rows. |
| `REFERENTIAL_CONSTRAINTS` | Not implemented. Returns zero rows. |
| `ROUTINES` | Not implemented. Returns zero rows. |
| [`SCHEMATA`](./schemata.md) | Provides similar information to `SHOW DATABASES`. |
| `SCHEMA_PRIVILEGES` | Not implemented. Returns zero rows. |
| `SESSION_STATUS` | Not implemented. Returns zero rows. |
| `SESSION_VARIABLES` | Provides the variables in effect for the current session. |
| [`STATISTICS`](./statistics.md) | Provides index metadata in a MySQL-compatible shape. |
| [`TABLES`](./tables.md) | Provides a list of tables that the current user has visibility of. Similar to `SHOW TABLES`. |
| `TABLESPACES` | Not supported. |
| `TABLE_PRIVILEGES` | Not implemented. Returns zero rows. |
| `TRIGGERS` | Not supported. GreptimeDB Enterprise provides a differently shaped [`TRIGGERS`](./triggers.md) table. |
| `USER_ATTRIBUTES` | Not supported. |
| `USER_PRIVILEGES` | Not implemented. Returns zero rows. |
| `VARIABLES_INFO` | Not supported. |
| [`VIEWS`](./views.md)| Provides a list of views that the current user has visibility of. Similar to running `SHOW FULL TABLES WHERE table_type = 'VIEW'` |
| [`TABLE_CONSTRAINTS`](./table-constraints.md) | Provides time-index and primary-key constraint metadata. |

## Tables that GreptimeDB provides

| Table Name | Description |
| --- | --- |
| [`BUILD_INFO`](./build-info.md) | Provides the system build info. |
| [`CACHES`](./caches.md) | Shows capacity and usage for each enabled Mito cache on each node. |
| [`COMPACTION_PROGRESS`](./compaction-progress.md) | Provides the share of data that has reached level 1 in each region and time window. |
| [`COMPACTION_TASKS`](./compaction-tasks.md) | Provides the state, phase, and parameters of current compaction tasks. |
| [`REGION_PEERS`](./region-peers.md) | Provides details about where regions are stored. |
| [`REGION_INFO`](./region-info.md) | Provides Region runtime and manifest metadata, such as role and state, sequences, manifest version, Region options, SST format, and node ownership. |
| [`REGION_STATISTICS`](./region-statistics.md) | Provides details about region statistics info, such as disk size, etc. |
| [`CLUSTER_INFO`](./cluster-info.md)| Provides the topology information of the cluster.|
| [`FLOWS`](./flows.md) | Provides the flow information.|
| [`FLOW_STATISTICS`](./flow-statistics.md) | Provides runtime statistics for flows.|
| [`PROCEDURE_INFO`](./procedure-info.md) | Procedure information.|
| [`PROCESS_LIST`](./process-list.md) | Running queries information.|
| [`RECYCLE_BIN`](./recycle-bin.md) | Available in GreptimeDB Enterprise. Provides soft-dropped tables that are still eligible for restore. |
| [`TABLE_SEMANTICS`](./table-semantics.md) | Provides an experimental view over table semantic metadata. |
| [`SSTS_INDEX_META`](./ssts-index-meta.md) | Provides SST index metadata including inverted indexes, fulltext indexes, and bloom filters.|
| [`SSTS_CACHE`](./ssts-cache.md) | Shows how many bytes of each SST file and its index are currently cached on disk by node and Region. |
| [`SSTS_MANIFEST`](./ssts-manifest.md) | Provides SST file information from the manifest including file paths, sizes, time ranges, row counts, and encoded primary key ranges.|
| [`SSTS_STORAGE`](./ssts-storage.md) | Provides SST file information from the storage layer for verification and debugging.|
| [`TRIGGERS`](./triggers.md) | Available in GreptimeDB Enterprise. Provides the trigger information. |
| [`ALERTS`](./alerts.md) | Available in GreptimeDB Enterprise. Provides the alert information. |
