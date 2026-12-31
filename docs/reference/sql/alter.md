---
keywords: [ALTER statement, SQL, modify database, modify table, alter column, table options]
description: Describes the `ALTER` statement used to modify database options, table options, or metadata, including syntax and examples for altering databases and tables.
---

# ALTER

`ALTER` can be used to modify any database options, table options or metadata of the table, including:

- Modify database options
- Add/Drop/Modify a column
- Set/Drop column default values
- Drop column default values
- Rename a table
- Modify table options

## ALTER DATABASE

`ALTER DATABASE` statements can be used to modify the options of databases.

### Syntax

```sql no-run
ALTER DATABASE db
   [SET <option_name>=<option_value> [, ...]
    | UNSET <option_name> [, ...]
   ]
```

Currently following options are supported:

- `ttl`: Specifies the default retention time for data in the database. Data exceeding this retention period will be deleted asynchronously.
  - If `ttl` was not previously set, defining a new `ttl` using `ALTER` will result in the deletion of data that exceeds the specified retention time.
  - If `ttl` was already set, modifying it via `ALTER` will enforce the updated retention time immediately, removing data that exceeds the new retention threshold.
  - If `ttl` was previously set and is unset using `ALTER`, new data will no longer be deleted. However, data that was previously deleted due to the retention policy cannot be restored.
- `compaction.twcs.time_window`: the time window parameter of TWCS compaction strategy. The value should be a [time duration string](/reference/time-durations.md) of at least `1s`. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.max_output_file_size`: the maximum allowed output file size of TWCS compaction strategy. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.active_window.trigger_file_num`: the number of L0 files in the active time window to trigger a compaction. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.trigger_file_num`: alias of `compaction.twcs.active_window.trigger_file_num`. Specifying both options with different values returns an error. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.active_window.l1_merge_trigger`: the number of L1 files in the active time window to trigger a compaction of those L1 files. The value must be at least 2. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.inactive_window.trigger_file_num`: the number of files in an inactive time window to trigger a compaction. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.inactive_window.l1_merge_trigger`: the number of L1 files in an inactive time window to trigger a compaction. The value must be at least 2. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.
- `compaction.twcs.experimental_max_groups_per_window`: experimental. The maximum number of independent file groups compacted from one time window in a compaction round. Changes to this option will immediately affect all tables that don't have their own explicit compaction settings.

### Examples

#### Modify default retention time of data in database

Change the default retention time of data in the database to 1 day:

```sql
ALTER DATABASE db SET 'ttl'='1d';
```

Remove the default retention time of data in the database:

```sql
ALTER DATABASE db UNSET 'ttl';
```

#### Modify compaction options of database

Database-level compaction options are dynamically resolved at compaction scheduling time. When you modify these options, the changes will immediately affect all tables in the database that don't have their own explicit compaction settings, similar to how TTL works.

Change the compaction time window for the database:

```sql
ALTER DATABASE db SET 'compaction.twcs.time_window'='2h';
```

Change the maximum output file size for compaction:

```sql
ALTER DATABASE db SET 'compaction.twcs.max_output_file_size'='500MB';
```

Change the trigger file number for compaction:

```sql
ALTER DATABASE db SET 'compaction.twcs.trigger_file_num'='8';
```

Remove compaction options:

```sql
ALTER DATABASE db UNSET 'compaction.twcs.time_window';
```

## ALTER TABLE

### Syntax

```sql no-run
ALTER TABLE [db.]table
   [ADD COLUMN [IF NOT EXISTS] name1 type1 [options], ADD COLUMN [IF NOT EXISTS] name2 type2 [options], ...
    | DROP COLUMN name
    | MODIFY COLUMN name type
    | MODIFY COLUMN name SET DEFAULT value
    | MODIFY COLUMN name DROP DEFAULT
    | MODIFY COLUMN name SET {FULLTEXT | INVERTED | SKIPPING} INDEX [WITH <options>]
    | MODIFY COLUMN name UNSET {FULLTEXT | INVERTED | SKIPPING} INDEX
    | PARTITION ON COLUMNS (<column_list>) (<expr_list>)
    | SPLIT PARTITION (<expr>) [ON COLUMNS (<column_list>)] INTO (<expr_list>)
    | MERGE PARTITION (<expr_list>)
    | RENAME name
    | SET <option_name>=<option_value> [, ...]
    | UNSET <option_name>[, ...]
    ]
```

### Add column

Adds a new column to the table:

```sql
ALTER TABLE monitor ADD COLUMN load_15 double;
```

Definition of column is the same as in [CREATE](./create.md).

Also, we can add multiple columns to the table at the same time:

```sql
ALTER TABLE monitor ADD COLUMN disk_usage double, ADD COLUMN disk_free double;
```

Use `IF NOT EXISTS` to skip a column that already exists instead of returning an error:

```sql
ALTER TABLE monitor ADD COLUMN IF NOT EXISTS load_15 double;
```

We can set the new column's location. In first position for example:

```sql
ALTER TABLE monitor ADD COLUMN load_15 double FIRST;
```

After an existing column:

```sql
ALTER TABLE monitor ADD COLUMN load_15 double AFTER memory;
```

Adds a new column as a tag(primary key) with a default value:

```sql
ALTER TABLE monitor ADD COLUMN app STRING DEFAULT 'shop' PRIMARY KEY;
```

`ADD COLUMN` preserves the order of existing primary key columns and retains the new column’s `COMMENT`. New primary key columns are appended to the key in statement order, even when `FIRST` or `AFTER` changes their position in the table.

### Remove column

Removes a column from the table:

```sql
ALTER TABLE monitor DROP COLUMN load_15;
```

The removed column can't be retrieved immediately by all subsequent queries.

### Modify column type

Modify the date type of a column

```sql
ALTER TABLE monitor MODIFY COLUMN load_15 STRING;
```

A modified field column cannot be a tag (primary key), and it must be nullable to ensure that the data can be safely converted (returns `NULL` on cast failures).

The time index column is the exception: you can widen its timestamp unit to a finer one, for example, from `TIMESTAMP` (milliseconds) to `TIMESTAMP_US` (microseconds):

```sql
ALTER TABLE monitor MODIFY COLUMN ts TIMESTAMP_US;
```

Existing data is converted to the new unit on read without rewriting, and new writes can use the finer precision. Finer units have a smaller representable timestamp range: check that existing timestamps fit the target unit before widening, because overflowing values can read back as `NULL`. Narrowing the unit (for example, from microseconds back to milliseconds) or changing the time index to a non-timestamp type is not allowed. This operation is not supported on tables using the [metric engine](/reference/about-greptimedb-engines.md).

Since v1.3.0, a column referenced by a persisted partition expression cannot change type, except for timestamp unit widening that keeps every partition boundary representable when compared with the new column type. This restriction also rejects non-timestamp widening such as `INT` to `BIGINT`.

Before widening, check both stored timestamps and all partition boundaries. A year-3000 boundary fits milliseconds and microseconds but overflows nanoseconds, even if all stored timestamps are recent.

### Modify JSON2 settings

Use `ALTER TABLE ... MODIFY COLUMN` to change the type hints and
`max_auto_expanded_paths` of an existing JSON2 column. For example, add type
hints to the `attrs` column from the [JSON2 quick start](/user-guide/logs/json2.md#quick-start)
and increase the automatic path expansion limit:

```sql only=http,mysql
ALTER TABLE application_logs
    MODIFY COLUMN attrs JSON2 (
        max_auto_expanded_paths = 2000,
        trace_id STRING,
        user.id BIGINT,
        http.status BIGINT,
        latency_ms DOUBLE
    );
```

The new settings **replace all settings for the JSON2 column**;
they are not merged with the previous settings. Include every existing type hint
you want to retain in the new `MODIFY COLUMN` statement. Type hints omitted from
the new settings are removed.

Changing type hints may affect some historical data. If historical data is
rewritten during subsequent compaction, the new type hints apply, and field
values incompatible with the new types become `null`. For example, if `j.a`
previously stored strings, specifying a `BIGINT` type hint for it may cause
some historical field values to become `null`.

Omitting `max_auto_expanded_paths` resets it to its default of `100`.

For example, the following statement keeps only the `trace_id` type hint and
resets `max_auto_expanded_paths` to its default:

```sql only=http,mysql
ALTER TABLE application_logs
    MODIFY COLUMN attrs JSON2 (
        trace_id STRING
    );
```

The updated type hints validate subsequent writes and determine the types used
when querying the corresponding JSON paths.

### Set column default value

Set a default value for an existing column:

```sql
ALTER TABLE monitor MODIFY COLUMN load_15 SET DEFAULT 0.0;
```

Set a string default value:

```sql only=http,mysql
ALTER TABLE monitor MODIFY COLUMN `status` SET DEFAULT 'active';
```

The default value will be used for new rows when no explicit value is provided for the column during insertion.

Remove the default value from a column:

```sql
ALTER TABLE monitor MODIFY COLUMN load_15 DROP DEFAULT;
```

After dropping the default value, the column will use `NULL` as the default. The database only allow dropping defaults for nullable columns.

### Alter table options

`ALTER TABLE` statements can also be used to change the options of tables.

Currently following options are supported:

- `ttl`: the retention time of data in table.
- `append_mode`: whether the table is append-only. You can change it from `false` to `true`, but not from `true` to `false`.
- `compaction.twcs.time_window`: the time window parameter of TWCS compaction strategy. The value should be a [time duration string](/reference/time-durations.md) of at least `1s`.
- `compaction.twcs.max_output_file_size`: the maximum allowed output file size of TWCS compaction strategy.
- `compaction.twcs.active_window.trigger_file_num`: the number of L0 files in the active time window to trigger a compaction.
- `compaction.twcs.trigger_file_num`: alias of `compaction.twcs.active_window.trigger_file_num`. Specifying both options with different values returns an error.
- `compaction.twcs.active_window.l1_merge_trigger`: the number of L1 files in the active time window to trigger a compaction of those L1 files. The value must be at least 2.
- `compaction.twcs.inactive_window.trigger_file_num`: the number of files in an inactive time window to trigger a compaction.
- `compaction.twcs.inactive_window.l1_merge_trigger`: the number of L1 files in an inactive time window to trigger a compaction. The value must be at least 2.
- `compaction.twcs.experimental_max_groups_per_window`: experimental. The maximum number of independent file groups compacted from one time window in a compaction round. The value must be a positive integer. Has no effect on tables with `merge_mode = 'last_non_null'` or on strict window (SWCS) compaction.
- `compaction.twcs.remote_compaction`: whether to submit subsequent compactions of the table to [remote Compactors](/enterprise/deployments-administration/deploy-on-kubernetes/remote-compaction.md). The value is `true` or `false`, and the default is `false`. Compaction runs locally if [remote scheduling](/enterprise/deployments-administration/deploy-on-kubernetes/remote-compaction.md#enable-remote-scheduling) is not enabled, or if a remote submission is rejected and `compaction.twcs.fallback_to_local` is not `false`. Earlier versions reject this option, so upgrade all components first.
- `sst_format`: the SST format of the table. The value can be `flat` or `primary_key`. A table supports changing the format in both directions: `primary_key` to `flat` and `flat` to `primary_key`.
- `write_buffer_size`: the per-region write buffer stall threshold of the table. For a positive value such as `512MB`, GreptimeDB schedules a flush when mutable memtable usage reaches half the value, stalls writes at the value, and rejects writes at twice the value. The table option overrides `region_engine.mito.default_region_write_buffer_size`. Setting it to `0` explicitly disables the per-region limit even when the engine default is nonzero. Unsetting it removes the table override and falls back to the engine default.
- `auto_flush_interval`: how long a region of this table may go without a flush before one is triggered. The value is a [time duration string](/reference/time-durations.md) and must be greater than zero. The table option overrides the engine-wide `region_engine.mito.auto_flush_interval`.
- `skip_wal`: whether to disable Write-Ahead-Log for this table. When set to `'true'`, the data written to the table will not be persisted to the write-ahead log, which can improve write throughput. However, when the process restarts, any unflushed data will be lost. Please use this feature only when the data source itself can ensure reliability. Changing `skip_wal` does not switch the table's WAL provider. You can change it from `false` to `true`, but setting it back to `false` requires a RaftEngine or Kafka WAL provider. Tables using the Noop WAL provider cannot set it to `false`; for example, tables created with `skip_wal='true'` use Noop. `UNSET` is not supported. Changing this option affects subsequent writes only; rows written while WAL was disabled are not retroactively written to WAL. It is only supported on physical tables using the `mito` or `metric` engine, and it must be set on its own: combining `skip_wal` with other table options in the same `ALTER TABLE` is rejected.
- `max_row_group_row_count`: the maximum number of rows in a Parquet row group. The value must be from `1` through `10485760` (`10 * 1024 * 1024`); zero is rejected. Changing or unsetting this option flushes pending rows using the old row group size before applying the new value. The new value, or the default of `102400` (`100 * 1024`) after unsetting, applies to subsequently produced SSTs. The ALTER operation does not immediately rewrite existing SSTs; later compactions may rewrite them using the current row group size.

```sql
ALTER TABLE monitor SET 'ttl'='1d';

ALTER TABLE monitor SET 'append_mode'='true';

ALTER TABLE monitor SET 'compaction.twcs.time_window'='2h';

ALTER TABLE monitor SET 'compaction.twcs.max_output_file_size'='500MB';

ALTER TABLE monitor SET 'compaction.twcs.trigger_file_num'='8';

ALTER TABLE monitor SET 'sst_format'='flat';

ALTER TABLE monitor SET 'sst_format'='primary_key';

ALTER TABLE monitor SET 'write_buffer_size'='512MB';

ALTER TABLE monitor SET 'auto_flush_interval'='5m';

ALTER TABLE monitor SET 'skip_wal'='true';

ALTER TABLE monitor SET 'skip_wal'='false';

ALTER TABLE monitor SET 'max_row_group_row_count'='2048';
```

To drop the `auto_flush_interval` override and fall back to the engine-wide setting, set it
to `NULL`:

```sql
ALTER TABLE monitor SET 'auto_flush_interval' = NULL;
```

:::warning
`auto_flush_interval` does not support `UNSET`. `ALTER TABLE monitor UNSET 'auto_flush_interval'`
returns an error; use `SET ... = NULL` as shown above.
:::

### Unset table options

```sql
ALTER TABLE monitor UNSET 'ttl';

ALTER TABLE monitor UNSET 'write_buffer_size';

ALTER TABLE monitor UNSET 'max_row_group_row_count';
```

### Set ingestion rate limit

:::info Enterprise feature
This option is available in GreptimeDB Enterprise. For details, see [Ingestion Rate Limit](/enterprise/ingestion-rate-limit.md).
:::

Use `ALTER DATABASE` to change the database's target ingestion rate in rows per
second with `ingest_rows_rate_limit`. The limit applies to all tables in the
database. Changes do not require a server restart.

```sql
ALTER DATABASE logs SET 'ingest_rows_rate_limit' = '20000';
```

To restore unlimited ingestion, unset the option or set it to `0`:

```sql
ALTER DATABASE logs UNSET 'ingest_rows_rate_limit';
```

<AnchorAlias id="set-repartition-column-hint" />

### Set repartition hints

:::info Enterprise feature
This option is available in GreptimeDB Enterprise. For details, see [Auto Repartition](/enterprise/autopilot/auto-repartition.md).
:::

Set repartition hints in `CREATE TABLE ... WITH` or change them later with `ALTER TABLE`. They take effect during future planning and do not trigger an immediate split.

For an unpartitioned table, you can specify one or more columns for Auto Repartition:

```sql
ALTER TABLE table_name SET 'repartition.column.hint'='column_name';
```

For multiple columns, list distinct names in split order, for example, `'host,instance'`. You cannot specify the time index. Parquet physical tables accept a column hint. Narthex physical tables use built-in partition columns and reject this hint.

You can set a target partition count for future Auto Repartition planning. The value must be a positive integer within the `u32` range:

```sql
ALTER TABLE table_name SET 'repartition.partition.num.hint'=10;
```

To remove either hint:

```sql
ALTER TABLE table_name UNSET 'repartition.column.hint';
ALTER TABLE table_name UNSET 'repartition.partition.num.hint';
```

When using `ALTER TABLE`, repartition hints can be set or unset together, but separately from other table options.

<AnchorAlias id="split-or-merge-partitions" />

### Repartition, split, or merge partitions

GreptimeDB checks the **target** partition columns against the [CREATE TABLE constraints](/reference/sql/create.md#table-constraints). A deduplicating table can move from a rule that uses a field column to a rule based on primary key columns or the time index. A split that retains an invalid column fails.

For Narthex physical tables, the target partition columns must be `(__table_id)` or `(__table_id, __tsid)`, in that order. This restriction also applies in append mode. Partitioning a Metric Engine physical table by `__tsid` requires GreptimeDB Enterprise. If you omit `ON COLUMNS` when splitting a partition, GreptimeDB checks the inherited columns. For example, a split that inherits `host` from a legacy partition rule fails.

Use `PARTITION ON COLUMNS` to repartition an unpartitioned table into multiple partitions:

```sql
ALTER TABLE sensor_readings PARTITION ON COLUMNS (device_id, area) (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South',
  device_id >= 100 AND area <= 'East',
  device_id >= 100 AND area > 'East'
);
```

Use `SPLIT PARTITION` to split an existing partition into multiple partitions:

```sql
ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100
) INTO (
  device_id < 100 AND area < 'North',
  device_id < 100 AND area >= 'North'
);
```

To also introduce a new partition column during a split, add `ON COLUMNS`. In the following example, the table is currently partitioned only by `device_id`, and `ON COLUMNS (device_id, area)` introduces `area` as a new partition column:

```sql
ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100
) ON COLUMNS (device_id, area) INTO (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
);
```

When `ON COLUMNS` is omitted, the existing partition columns are preserved.

Use `MERGE PARTITION` to merge multiple partitions into one. The following example merges two partitions into a single partition covering `device_id < 100`:

```sql
ALTER TABLE sensor_readings MERGE PARTITION (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
);
```

You can provide DDL options after any repartition statement to control execution behavior:

```sql
ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100
) INTO (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
) WITH (
  TIMEOUT = '5m',
  WAIT = false
);
```

When `WAIT = false`, the statement returns a `procedure_id`. You can check the status with `ADMIN procedure_state(procedure_id)` (see [ADMIN](/reference/sql/admin.md)).
`TIMEOUT` controls the overall time limit for the operation, and it is enforced regardless of whether `WAIT` is `true` or `false`.

:::caution Note
Repartitioning operations are only supported in distributed clusters.
You must enable shared object storage and GC, and ensure all datanodes can access the same object store before running these statements.
:::

### Create an index for a column

Enable inverted index on a column:

```sql
ALTER TABLE monitor MODIFY COLUMN host SET INVERTED INDEX;
```

Enable fulltext index on a column:

```sql
ALTER TABLE monitor MODIFY COLUMN log_text SET FULLTEXT INDEX WITH (analyzer = 'Chinese', case_sensitive = 'false', backend = 'bloom', granularity = 1024, false_positive_rate = 0.01);
```

You can specify the following options using `FULLTEXT INDEX WITH` when enabling fulltext options:

- `analyzer`: Sets the language analyzer for the full-text index. Supported values are `English` and `Chinese`. Default is `English`.
- `case_sensitive`: Determines whether the full-text index is case-sensitive. Supported values are `true` and `false`. Default is `false`.
- `backend`: Sets the backend for the full-text index. Supported values are `bloom` and `inverted`. `tantivy` is accepted as another name for `inverted`. Default is `bloom`.
- `positions`: (For `inverted` backend) Whether the index records term positions, so that phrases are answered from the index. Supported values are `true` and `false`. Default is `false`. Requires `case_sensitive = 'false'`. Run `ADMIN BUILD_INDEX` to rebuild the indexes of existing SST files after turning it on.
- `granularity`: (For `bloom` backend) The size of data chunks covered by each filter. A smaller granularity improves filtering but increases index size. Default is `10240`.
- `false_positive_rate`: (For `bloom` backend) The probability of misidentifying a block. A lower rate improves accuracy (better filtering) but increases index size. Value is a float between `0` and `1`. Default is `0.01`.

For more information on full-text index configuration and performance comparison, refer to the [Full-Text Index Configuration Guide](/user-guide/manage-data/data-index.md#full-text-index).

If `WITH <options>` is not specified, `FULLTEXT INDEX` will use the default values.

Enable skipping index on a column:

```sql
ALTER TABLE monitor MODIFY COLUMN host SET SKIPPING INDEX WITH(granularity = 1024, type = 'BLOOM', false_positive_rate = 0.01);
```

The valid options for the skipping index include:

- `type`: The index type, only supports `BLOOM` type right now.
- `granularity`: (For `BLOOM` type) The size of data chunks covered by each filter. A smaller granularity improves filtering but increases index size. Default is `10240`.
- `false_positive_rate`: (For `BLOOM` type) The probability of misidentifying a block. A lower rate improves accuracy (better filtering) but increases index size. Value is a float between `0` and `1`. Default is `0.01`.

### Remove index on a column

The syntax is:

```sql no-run
ALTER TABLE [table] MODIFY COLUMN [column] UNSET [INVERTED | SKIPPING | FULLTEXT] INDEX;
```

For example, remove the inverted index:

```sql
ALTER TABLE monitor_pk MODIFY COLUMN host UNSET INVERTED INDEX;
```

Remove the skipping index:

```sql
ALTER TABLE monitor_pk MODIFY COLUMN host UNSET SKIPPING INDEX;
```

Remove the fulltext index:

```sql
ALTER TABLE monitor MODIFY COLUMN log_text UNSET FULLTEXT INDEX;
```

The column must be a string type to alter the fulltext index.

Choose `analyzer` and `case_sensitive` when you first enable the full-text index on a column. They stay fixed for that column. To change the other full-text options or the skipping index options, run `SET` again. To disable either index, use `UNSET`.

### Rename table

Renames the table:

```sql
ALTER TABLE monitor RENAME monitor_new;
```

This command only renames the table; it doesn't modify the data within the table.
