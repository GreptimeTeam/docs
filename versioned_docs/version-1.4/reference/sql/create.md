---
keywords: [create statement, SQL, create database, create table, create view, create flow]
description: Explains the SQL CREATE statement for creating databases, tables, external tables, flows, and views in GreptimeDB, including syntax, table constraints, options, and examples.
---

# CREATE

`CREATE` is used to create new databases or tables.

## CREATE DATABASE

### Syntax

Creates a new database:

```sql no-run
CREATE DATABASE [IF NOT EXISTS] db_name [WITH <options>]
```

If the `db_name` database already exists, then GreptimeDB has the following behaviors:

- Doesn't create a new database.
- Doesn't return an error when the clause `IF NOT EXISTS` is presented.
- Otherwise, returns an error.

The database can also carry options similar to the `CREATE TABLE` statement by using the `WITH` keyword. The following options are available for databases:

- `ttl` - Time-To-Live for data in all tables within the database (cannot be set to `instant`)
- `memtable.type` - Type of memtable (`bulk`, `time_series`)
- `append_mode` - Whether tables in the database should be append-only (`true`/`false`)
- `merge_mode` - Strategy for merging duplicate rows (`last_row`, `last_non_null`)
- `skip_wal` - Whether to disable Write-Ahead-Log for tables in the database (`'true'`/`'false'`)
- `sst_format` - SST (Sorted String Table) file format for tables in the database (`flat`, `primary_key`)
- `storage` - Name of the storage provider for tables in the database, see [storage engine provider](/user-guide/deployments-administration/configuration/storage.md#storage-engine-provider)
- `compaction.*` - Compaction-related settings (e.g., `compaction.type`, `compaction.twcs.time_window`)

Read more about [table options](#table-options).

:::note Important Behavior Differences
Database options behave differently:

- **TTL and Compaction options** (`ttl`, `compaction.*`): These options have ongoing effect. Tables without specified values will continuously inherit database-level values. Changing the database TTL or compaction options will immediately impact all tables that don't have their own settings.

- **Other options** (`memtable.type`, `append_mode`, `merge_mode`, `skip_wal`, `sst_format`, `storage`): These are defaults for new tables. Changing them does not affect existing tables.
:::

When creating a table, options that support table-level settings are inherited from the database if the corresponding table options are not provided.

### Examples

Creates a `test` database:

```sql
CREATE DATABASE test;
```

```text
Query OK, 1 row affected (0.05 sec)
```

Creates it again with `IF NOT EXISTS`:

```sql
CREATE DATABASE IF NOT EXISTS test;
```

Create a database with a `TTL` (Time-To-Live) of seven days, which means all the tables in this database will inherit this option if they don't have their own `TTL` setting:

```sql
CREATE DATABASE test WITH (ttl='7d');
```

Create a database with multiple options, including append mode and custom memtable type:

```sql
CREATE DATABASE test WITH (
  ttl='30d',
  'memtable.type'='bulk',
  'append_mode'='true'
);
```

Create a database with Write-Ahead-Log disabled and custom merge mode:

```sql
CREATE DATABASE test WITH (
  'skip_wal'='true',
  'merge_mode'='last_non_null'
);
```

Create a database with a specific SST file format:

```sql
CREATE DATABASE test WITH ('sst_format'='flat');
```

### Set ingestion rate limit

:::info Enterprise feature
This option is available in GreptimeDB Enterprise. For details, see [Ingestion Rate Limit](/enterprise/ingestion-rate-limit.md).
:::

Use `ingest_rows_rate_limit` to set the database's target ingestion rate in rows
per second. The limit is shared across all tables in the database and is not
inherited as a table option. If the option is unset or `0`, ingestion is unlimited.

```sql
CREATE DATABASE logs WITH ('ingest_rows_rate_limit' = '10000');
```

To change or remove the limit later, use
[`ALTER DATABASE`](/reference/sql/alter.md#set-ingestion-rate-limit).

## CREATE TABLE

### Syntax

Creates a new table in the `db` database or the current database in use:

```sql no-run
CREATE TABLE [IF NOT EXISTS] [db.]table_name
(
    column1 type1 [NULL | NOT NULL] [DEFAULT expr1] [TIME INDEX] [PRIMARY KEY] [indexes] [COMPRESSION WITH (options)] [COMMENT comment1],
    column2 type2 [NULL | NOT NULL] [DEFAULT expr2] [TIME INDEX] [PRIMARY KEY] [indexes] [COMPRESSION WITH (options)] [COMMENT comment2],
    ...
    [TIME INDEX (column)],
    [PRIMARY KEY(column1, column2, ...)],
)
[
  PARTITION ON COLUMNS(column1, column2, ...) (
    <PARTITION EXPR>,
    ...
  )
]
ENGINE = engine WITH([TTL | storage | ...] = expr, ...)
```

The table schema is specified by the brackets before the `ENGINE`. The table schema is a list of column definitions and table constraints.

For information on the `engine` option and table engine selection, please refer to the [Table Engines](/reference/about-greptimedb-engines.md) guide.

A column definition includes the column `column_name`, `type`, and options such as nullable or default values, etc. Please see below.

### Table constraints

The table constraints contain the following:

- `TIME INDEX` specifies the time index column, which always has one and only one column. It indicates the `Timestamp` type in the [data model](/user-guide/concepts/data-model.md) of GreptimeDB.
- `PRIMARY KEY` specifies the table's primary key column, which indicates the `Tag` type in the [data model](/user-guide/concepts/data-model.md) of GreptimeDB. It cannot include the time index column, but it always implicitly adds the time index column to the end of keys.
- The Other columns are `Field` columns in the [data model](/user-guide/concepts/data-model.md) of GreptimeDB.

:::tip NOTE
The `PRIMARY KEY` columns and `TIME INDEX` together form the storage key used to order and merge rows. Unlike a primary key in a relational database, this storage key does not enforce uniqueness. The [`merge_mode`](#create-a-table-with-merge-mode) and [`append_mode`](#create-an-append-only-table) options determine how GreptimeDB handles rows with the same storage key.
:::

Every column in `PARTITION ON COLUMNS` must be a `PRIMARY KEY` column or the `TIME INDEX` on deduplicating tables, including default Mito and Metric Engine tables. If there is no explicit primary key, only the time index qualifies. This restriction does not apply to append-only (`append_mode = 'true'`) or File Engine tables.

The statement won't do anything if the table already exists and `IF NOT EXISTS` is presented; otherwise returns an error.

Enclose SQL keywords in double quotes when you use them as column names, for example `"id"`, `"name"`, or `"region"`. In the MySQL protocol, use backticks.

#### Indexes

GreptimeDB provides various type of indexes to accelerate query. Please refer to [Data Index](/user-guide/manage-data/data-index.md) for more details.

### Table options

Users can add table options by using `WITH`. The valid options contain the following:

| Option                                      | Description                                                     | Value                                                                                                                                                                                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ttl`                                       | The storage time of the table data                              | A time duration string such as `'60m'`, `'1h'` for one hour, `'14d'` for 14 days etc. Supported time units are: `s` / `m` / `h` / `d`.                                                                                                                      |
| `storage`                                   | The name of the table storage engine provider                   | String value, such as `S3`, `Gcs`, etc. It must be configured in `[[storage.providers]]`, see [configuration](/user-guide/deployments-administration/configuration/storage.md#storage-engine-provider).                                                                            |
| `compaction.type`                           | Compaction strategy of the table                                | String value. Only `twcs` is allowed.                                                                                                                                                                                                                       |
| `compaction.experimental_output_parallelism` | Per-output parallelism for decoding inputs and encoding SST columns during compaction. Each stage has its own limit. | Positive integer such as `'4'`. Overrides `region_engine.mito.experimental_compaction_output_parallelism` (default `1`). |
| `compaction.twcs.active_window.trigger_file_num` | Number of L0 files in the active time window to trigger a compaction | String value, such as '8'. Default is '4'. Only available when `compaction.type` is `twcs`. See [Compaction](/user-guide/deployments-administration/manage-data/compaction.md#time-windowed-compaction-strategy-twcs) for active and inactive windows. You can refer to this [document](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/twcs.html) to learn more about the `twcs` compaction strategy. |
| `compaction.twcs.trigger_file_num`          | Alias of `compaction.twcs.active_window.trigger_file_num` | String value, such as '8'. Specifying both options with different values returns an error. `SHOW CREATE TABLE` displays the active-window trigger under this key. |
| `compaction.twcs.active_window.l1_merge_trigger` | Number of L1 files in the active time window to trigger a compaction of those L1 files | String value, such as '16'. Default is '16'. The value must be at least 2. Only available when `compaction.type` is `twcs`. |
| `compaction.twcs.inactive_window.trigger_file_num` | Number of files in an inactive time window to trigger a compaction | String value, such as '2'. Default is '2'. Only available when `compaction.type` is `twcs`. |
| `compaction.twcs.inactive_window.l1_merge_trigger` | Number of L1 files in an inactive time window to trigger a compaction | String value, such as '8'. Default is '8'. The value must be at least 2. Only available when `compaction.type` is `twcs`. |
| `compaction.twcs.time_window`               | Compaction time window                                          | String value, such as '1d' for 1 day. The table usually partitions rows into different time windows by their timestamps. Only available when `compaction.type` is `twcs`.                                                                                   |
| `compaction.twcs.max_output_file_size`      | Maximum allowed output file size for TWCS compaction           | String value, such as '1GB', '512MB'. Sets the maximum size for files produced by TWCS compaction. Only available when `compaction.type` is `twcs`.                                                                                                        |
| `compaction.twcs.experimental_max_groups_per_window` | Experimental. Maximum number of independent file groups compacted from one time window in a compaction round | Positive integer such as '2'. Default is '1'. A larger value lets eligible windows use spare compaction capacity for more groups; the total compaction budget of each round stays the same. With remote compaction, each group runs as a separate job. Has no effect on tables with `merge_mode = 'last_non_null'` or on strict window (SWCS) compaction. Only available when `compaction.type` is `twcs`. |
| `memtable.type`                             | Type of the memtable                                            | String value: `bulk` or `time_series`. If omitted, Mito selects the implementation from the SST format; the default flat format uses `bulk`. Setting `bulk` forces `sst_format=flat`, and flat SSTs use the bulk implementation even if `time_series` is specified. The legacy value `partition_tree` is accepted for compatibility and maps to the bulk and flat path. |
| `append_mode`                               | Whether the table is append-only                                | String value. Default is 'false', which removes duplicate rows by primary keys and timestamps according to the `merge_mode`. Setting it to 'true' to enable append mode and create an append-only table which keeps duplicate rows.                         |
| `merge_mode`                                | The strategy to merge duplicate rows                            | String value. Only available when `append_mode` is 'false'. Default is `last_row`, which keeps the last row for the same primary key and timestamp. Setting it to `last_non_null` to keep the last non-null field for the same primary key and timestamp.   |
| `sst_format`                                | The format of SST files                            | String value, supports `primary_key`, `flat`. Default is `flat`. `flat` is recommended for tables which have a large number of unique primary keys.   |
| `experimental_sst_float_field_encoding` | Experimental SST encoding for floating-point field columns | String value: `default` (the default) or `byte_stream_split`. `byte_stream_split` applies Parquet byte-stream-split encoding to every `FLOAT` and `DOUBLE` field column of the table and disables dictionary encoding for those columns. Tag columns, the time index column, and columns of other types are not affected. |
| `comment`                                   | Table level comment                                             | String value.                                                                                                                                                                                                                                               |
| `skip_wal`                                | Whether to disable Write-Ahead-Log for this table                               | String type. When set to `'true'`, the data written to the table will not be persisted to the write-ahead log, which can avoid storage wear and improve write throughput. However, when the process restarts, any unflushed data will be lost. Please use this feature only when the data source itself can ensure reliability. |
| `write_buffer_size`                       | Per-region write buffer stall threshold for this table                          | String type, such as `'512MB'` or `'1GB'`. For a positive value, GreptimeDB schedules a flush when mutable memtable usage reaches half the value, stalls writes at the value, and rejects writes at twice the value. The table option overrides `region_engine.mito.default_region_write_buffer_size`. An explicit `'0'` disables the per-region limit even when the engine default is nonzero. Unset the option to remove the table override and fall back to the engine default. |
| `auto_flush_interval`                     | How long a region of this table may go without a flush before one is triggered | String type, a time duration such as `'5m'` or `'1h'`. Must be greater than zero. The table option overrides the engine-wide `region_engine.mito.auto_flush_interval`. Set it to `NULL` with `ALTER TABLE` to drop the override and fall back to the engine setting. |
| `max_row_group_row_count`                 | Maximum number of rows in a Parquet row group                                  | String type representing an integer from `1` through `10485760` (`10 * 1024 * 1024`). The default is `102400` (`100 * 1024`) when this option is not set. |
| `index.type`                                | Index type                                                      | **Only for metric engine** String value, supports `inverted`, `skipping`. If not set, no index is created.                                                                                                                                                   |
| `index.granularity` | Number of rows covered by each block of a skipping index | **Only for metric engine** String value, such as `'1024'`. Default is `'102400'`. Only available when `index.type` is `skipping`. |
| `index.false_positive_rate` | False positive rate of a skipping index | **Only for metric engine** String value, such as `'0.05'`. Default is `'0.01'`. Only available when `index.type` is `skipping`. |
| `physical_metric_table` | Creates a physical table of the metric engine | **Only for metric engine** String value. The key marks the table as physical; the value can be empty. See [Create a physical table with metric engine](#create-a-physical-table-with-metric-engine). |
| `on_physical_table` | Creates a logical table of the metric engine | **Only for metric engine** Name of the physical table that stores the data. See [Metric Engine](/user-guide/deployments-administration/manage-data/metric-engine.md#create-and-query-metric-tables-with-sql). |

#### Create a table with byte-stream-split float encoding

`byte_stream_split` stores the bytes of each floating-point value grouped by byte position before the Parquet writer compresses them, which can improve the compression ratio of `FLOAT` and `DOUBLE` field columns. Try it when floating-point fields make up a large share of the SST data, such as metrics and telemetry workloads: smaller SST files reduce storage usage, and queries that read those columns may need less I/O.

The option applies to every floating-point field column of the table, not only to a single value column. In a physical table for the metric engine, for example, it covers `greptime_value` and all other `FLOAT`/`DOUBLE` field columns. Tag columns (`PRIMARY KEY`), the `TIME INDEX` column, and columns of other types keep their existing encoding. This is a Mito table option, so any table that stores float fields can use it; it is not specific to the metric engine.

```sql
CREATE TABLE float_metrics (
  ts TIMESTAMP TIME INDEX,
  host STRING PRIMARY KEY,
  val DOUBLE
) ENGINE=mito
WITH ('experimental_sst_float_field_encoding' = 'byte_stream_split');
```

This experimental option changes how float values are encoded in SST files. Stored values and query results stay the same, and GreptimeDB reads files written with either encoding. The default value, `default`, uses the standard Parquet writer encoding. With `byte_stream_split`, the affected float field columns are written without dictionary encoding.

Byte-stream-split suits float columns with many distinct values. For columns with many repeated values, keep `default`, which uses dictionary encoding. See [byte-stream-split encoding for Prometheus remote write](/user-guide/ingest-data/for-observability/prometheus.md#byte-stream-split-encoding-for-float-fields) for a metric engine example. Set the option when you create the table; `ALTER TABLE` does not support changing it.

#### Create a table with a custom row group size

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10
) WITH ('max_row_group_row_count' = '1024');
```

The default row group size is recommended for most users. For advanced usage, benchmark different values against your workload to improve performance, or use a smaller value when a row group consumes too much memory. Smaller row groups may reduce memory usage and enable finer-grained pruning, but create more row groups and increase metadata overhead. Larger row groups make the opposite tradeoff.

#### Create a table with TTL
For example, to create a table with the storage data TTL(Time-To-Live) is seven days:

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
) with(ttl='7d');
```

The `ttl` value can be one of the following:

- A [duration](/reference/time-durations.md) like `1hour 12min 5s`.
- `forever`, `NULL`, an empty string `''` and `0s` (or any zero length duration, like `0d`), means the data will never be deleted.
- `instant` discards data immediately on insertion. You cannot set it at the database level or use a table with this TTL as a [Flow source](/user-guide/flow-computation/manage-flow.md#create-a-source-table).
- Unset, `ttl` can be unset by using `ALTER TABLE <table-name> UNSET 'ttl'`, which means the table will inherit the database's ttl policy (if any).

If a table has its own TTL policy, it will take precedence over the database TTL policy.
Otherwise, the database TTL policy will be applied to the table.

So if table's TTL is set to `forever`, no matter what the database's TTL is, the data will never be deleted. But if you unset table TTL using:
```sql no-run
ALTER TABLE <table-name> UNSET 'ttl';
```
Then the database's TTL will be applied to the table.

Note that the default TTL setting for table and database is unset, which also means the data will never be deleted.

#### Create a table with custom storage
Create a table that stores the data in Google Cloud Storage:

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
) with(ttl='7d', storage='Gcs');
```

#### Create a table with custom compaction options
Create a table with custom compaction options. The table will attempt to partition data into 1-day time window based on the timestamps of the data and merges files within each time window if they exceed 8 files.

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
)
with(
  'compaction.type'='twcs',
  'compaction.twcs.time_window'='1d',
  'compaction.twcs.trigger_file_num'='8',
  'compaction.twcs.max_output_file_size'='1GB'
);
```

#### Create an append-only table
Create an append-only table which disables deduplication.
```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10,
) with('append_mode'='true');
```

#### Create a table with merge mode
Create a table with `last_row` merge mode, which is the default merge mode.
```sql
create table if not exists metrics(
    host string,
    ts timestamp,
    cpu double,
    memory double,
    TIME INDEX (ts),
    PRIMARY KEY(host)
)
with('merge_mode'='last_row');
```

Under `last_row` mode, the table merges rows with the same primary key and timestamp by only keeping the latest row.
```sql
INSERT INTO metrics VALUES ('host1', 0, 0, NULL), ('host2', 1, NULL, 1);
INSERT INTO metrics VALUES ('host1', 0, NULL, 10), ('host2', 1, 11, NULL);

SELECT * from metrics ORDER BY host, ts;
```

```text
+-------+-------------------------+------+--------+
| host  | ts                      | cpu  | memory |
+-------+-------------------------+------+--------+
| host1 | 1970-01-01T00:00:00     |      | 10.0   |
| host2 | 1970-01-01T00:00:00.001 | 11.0 |        |
+-------+-------------------------+------+--------+
```


Create a table with `last_non_null` merge mode.
```sql
create table if not exists metrics(
    host string,
    ts timestamp,
    cpu double,
    memory double,
    TIME INDEX (ts),
    PRIMARY KEY(host)
)
with('merge_mode'='last_non_null');
```

Under `last_non_null` mode, the table merges rows with the same primary key and timestamp by keeping the latest non-null value of each field.
```sql
INSERT INTO metrics VALUES ('host1', 0, 0, NULL), ('host2', 1, NULL, 1);
INSERT INTO metrics VALUES ('host1', 0, NULL, 10), ('host2', 1, 11, NULL);

SELECT * from metrics ORDER BY host, ts;
```

```text
+-------+-------------------------+------+--------+
| host  | ts                      | cpu  | memory |
+-------+-------------------------+------+--------+
| host1 | 1970-01-01T00:00:00     | 0.0  | 10.0   |
| host2 | 1970-01-01T00:00:00.001 | 11.0 | 1.0    |
+-------+-------------------------+------+--------+
```

#### Create a table with WAL disabled

Create a table with WAL disabled. Please note that when WAL is disabled, unflushed data will be lost on process restart. The example below sets `skip_wal='true'` at creation time, so it uses the Noop WAL provider and cannot enable WAL later. See [ALTER TABLE](/reference/sql/alter.md#alter-table-options) for the rules on changing table-level `skip_wal`.

```sql
CREATE TABLE IF NOT EXISTS temperatures(
  ts TIMESTAMP TIME INDEX,
  temperature DOUBLE DEFAULT 10
) with('skip_wal'='true');
```

#### Create a physical table with metric engine

Set `ENGINE = metric` and specify `physical_metric_table` to create a physical table. For an example of creating a logical table with `on_physical_table`, see [Metric Engine](/user-guide/deployments-administration/manage-data/metric-engine.md#create-and-query-metric-tables-with-sql).

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp),
)
engine = metric
with (
    "physical_metric_table" = "",
);
```

To use the experimental Narthex format, set `sst_format = 'narthex'`. Omit `PARTITION ON COLUMNS` and `repartition.column.hint`. To partition the table later, see [Table Sharding](/user-guide/deployments-administration/manage-data/table-sharding.md#partition-a-narthex-physical-table).

The `metric_table_partitions` option sets the number of hash partitions of a physical table in Narthex or Parquet format. GreptimeDB assigns each logical table to a partition by its table ID (`__table_id`), so all time series of a logical table share one partition. Partitioning by time series ID (`__tsid`) requires GreptimeDB Enterprise.

- The value is an integer from 1 to 1024. The value `1` creates an unpartitioned table.
- The default is `16`, including for physical tables that GreptimeDB creates automatically. If the statement contains `PARTITION ON COLUMNS` or `repartition.column.hint`, the default does not apply.
- You cannot combine this option with `PARTITION ON COLUMNS`.

The following example sets the number of partitions to 32:

```sql
CREATE TABLE metrics_phy (
    ts TIMESTAMP TIME INDEX,
    val DOUBLE
) ENGINE = metric
WITH (
    physical_metric_table = 'true',
    sst_format = 'narthex',
    metric_table_partitions = '32'
);
```

`SHOW CREATE TABLE` displays the option while the partition rules match the original ranges. To use [Auto Repartition](/enterprise/autopilot/auto-repartition.md), which cannot split hash partitions, set `metric_table_partitions = '1'`.

#### Create a physical table with enable skipping index for columns

By default, the Metric Engine does not create skipping indexes on automatically added tag columns. To enable them, set `index.type` to `skipping`.

Create a physical table with a skipping index; all automatically added columns will have this index applied.

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp),
)
engine = metric
with (
    'physical_metric_table' = '',
    'index.type' = 'skipping',
);
```

#### Create a table with SST format

Create a table with `flat` SST format.

```sql
CREATE TABLE IF NOT EXISTS metrics(
    host string,
    ts timestamp,
    cpu double,
    memory double,
    TIME INDEX (ts),
    PRIMARY KEY(host)
)
with('sst_format'='flat');
```

The `flat` format is optimized for high cardinality primary keys and is the default SST format for new tables.



### Column options

GreptimeDB supports the following column options:

| Option            | Description                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| NULL              | The column value can be `null`.                                                                            |
| NOT NULL          | The column value can't be `null`.                                                                          |
| DEFAULT `expr`    | The column's default value is `expr`, which its result type must be the column's type                      |
| COMMENT `comment` | The column comment. It must be a string value                                                              |
| FULLTEXT INDEX    | Creates a full-text index to speed up full-text search operations. Applicable only to string-type columns. |
| SKIPPING INDEX    | Creates a skipping index to speed up query on sparse data.                                                 |
| INVERTED INDEX    | Creates an inverted index to speed up query on dense data.                                                 |
| COMPRESSION WITH | Configures SST compression, data page size, and encoding for a column. See [column compression](#compression-column-option). |

The table constraints `TIME INDEX` and `PRIMARY KEY` can also be set by column option, but they can only be specified once in column definitions. So you can't specify `PRIMARY KEY` for more than one column except by the table constraint `PRIMARY KEY` :

```sql expect-error
CREATE TABLE system_metrics (
    host STRING PRIMARY KEY,
    idc STRING PRIMARY KEY,
    cpu_util DOUBLE,
    memory_util DOUBLE,
    disk_util DOUBLE,
    ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
    TIME INDEX(ts)
);
```

Goes wrong:

```text
 Illegal primary keys definition: not allowed to inline multiple primary keys in columns options
```

```sql
CREATE TABLE system_metrics (
    host STRING,
    idc STRING,
    cpu_util DOUBLE,
    memory_util DOUBLE,
    disk_util DOUBLE,
    ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP() TIME INDEX,
    PRIMARY KEY(host, idc),
);
```

```text
Query OK, 0 rows affected (0.01 sec)
```

#### `INDEX` Column Option

For more information on the `INDEX` column option, please refer to the [Data Index](/user-guide/manage-data/data-index.md) document.

#### `COMPRESSION` column option

Use `COMPRESSION WITH` in `CREATE TABLE` to configure SST compression, data page size, and encoding for an individual column:

```sql
CREATE TABLE spans (
    ts TIMESTAMP TIME INDEX,
    prompt STRING COMPRESSION WITH (type = 'zstd', level = 3, page_size = '8MiB'),
    span_id STRING COMPRESSION WITH (encoding = 'plain', page_size = '64KiB'),
    timestamp_end TIMESTAMP(9) COMPRESSION WITH (encoding = 'delta_binary_packed')
);

SHOW CREATE TABLE spans;
```

| Option | Description |
| --- | --- |
| `type` | Compression algorithm. Only `'zstd'` is supported; it is also the default. |
| `level` | Zstd compression level, an integer from `1` through `22`. Defaults to the SST setting of `1`. |
| `page_size` | Parquet data page size limit. Must be greater than `0`, for example `'64KiB'` or `'8MiB'`. Defaults to `1MiB`. |
| `encoding` | `'plain'` or `'delta_binary_packed'`. Both disable dictionary encoding for the column. `delta_binary_packed` requires an integer or timestamp column. Omitting this option preserves the default encoding. |

Each option can be set independently. `SHOW CREATE TABLE` displays the column compression settings. These options do not change column values or SQL data types.

Restrictions:

- `COMPRESSION` is not supported on `JSON2` columns.
- `JSON2` columns cannot be primary keys.
- Tag columns require `sst_format='flat'` and `primary_key_encoding='dense'` on the table.
- Metric Engine logical tables reject explicit `COMPRESSION` options. Configure the shared physical table instead. Physical tables use sparse primary key encoding by default, so compression options on tag columns are rejected by default; field columns are unaffected.
- `ALTER TABLE` does not support changing these options. A column configured with `delta_binary_packed` cannot be changed to a non-integer, non-timestamp type with `MODIFY COLUMN`.

### Region partition rules

Please refer to [Partition](/user-guide/deployments-administration/manage-data/table-sharding.md#partition) for more details.

### CREATE TABLE LIKE

`CREATE TABLE ... LIKE` creates an empty table with the same columns, primary key, time index, partition rules, and table options as an existing table:

```sql no-run
CREATE TABLE [IF NOT EXISTS] [db.]table_name LIKE [db.]source_table
```

For example:

```sql
CREATE TABLE temperatures_copy LIKE temperatures;
```

## CREATE EXTERNAL TABLE

Use the default file engine for files in local or object storage. To query a MySQL table, use the [relational engine](#mysql-external-tables).

Creating or scanning a remote file table uses the [SQL remote storage policy](/user-guide/deployments-administration/configuration.md#sql-access-to-remote-storage) and the same credential requirements as [COPY](/reference/sql/copy.md). If the stored credentials are invalid, recreate the external table with corrected connection options. The file engine stores those options in the region manifest and cannot update them in place. If the remote storage policy denies access, check the host and server credential settings on both Frontends and Datanodes, or on the standalone server.

### Syntax

Creates a new file external table in the `db` database or the current database in use:

```sql no-run
CREATE EXTERNAL TABLE [IF NOT EXISTS] [db.]table_name
[
 (
    column1 type1 [NULL | NOT NULL] [DEFAULT expr1] [TIME INDEX] [PRIMARY KEY] [COMMENT comment1],
    column2 type2 [NULL | NOT NULL] [DEFAULT expr2] [TIME INDEX] [PRIMARY KEY] [COMMENT comment2],
    ...
    [TIME INDEX (column)],
    [PRIMARY KEY(column1, column2, ...)]
 )
] WITH (
  LOCATION = url,
  FORMAT =  { 'CSV' | 'JSON' | 'PARQUET' | 'ORC' }
  [,PATTERN = regex_pattern ]
  [,REGION = region ]
  [,ENDPOINT = uri ]
  [,ACCESS_KEY_ID = key_id ]
  [,SECRET_ACCESS_KEY = access_key ]
  [,ENABLE_VIRTUAL_HOST_STYLE = { TRUE | FALSE }]
  [,SESSION_TOKEN = token ]
  ...
)
```

### Table options

| Option     | Description                                                                     | Required     |
| ---------- | ------------------------------------------------------------------------------- | ------------ |
| `LOCATION` | External files locations, e.g., `s3://<bucket>[<path>]`, `[<path>/]<filename>`. Local files are available in standalone deployments, and paths resolve against `storage.copy_root`. See [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md). | **Required** |
| `FORMAT`   | Target file(s) format, e.g., JSON, CSV, Parquet, ORC                            | **Required** |
| `PATTERN`  | Regular expression that selects files by name, e.g., `.*_today\.parquet`                               | Optional     |

#### S3

| Option                      | Description                                                                           | Required     |
| --------------------------- | ------------------------------------------------------------------------------------- | ------------ |
| `REGION`                    | AWS region name. e.g., us-east-1.                                                     | **Required** |
| `ENDPOINT`                  | The bucket endpoint                                                                   | Optional     |
| `ACCESS_KEY_ID`             | ACCESS_KEY_ID Your access key ID for connecting the AWS S3 compatible object storage. | Optional     |
| `SECRET_ACCESS_KEY`         | Your secret access key for connecting the AWS S3 compatible object storage.           | Optional     |
| `ENABLE_VIRTUAL_HOST_STYLE` | If you use virtual hosting to address the bucket, set it to "true".                   | Optional     |
| `SESSION_TOKEN`             | Your temporary credential for connecting the AWS S3 service.                          | Optional     |

### Time Index Column

When you declare columns for a file table, specify a `TIME INDEX` column. If you omit the column list, GreptimeDB infers the time index as described below.

### Examples

For nested JSON objects, omitting column definitions allows them to be inferred as `Struct` columns, whose fields can be accessed with brackets. See [Query nested JSON fields](/user-guide/query-data/query-external-data.md#query-nested-json-fields). When columns are explicitly declared, additional fields in the files are not automatically added to the table definition.

You can create an external table without columns definitions, the column definitions will be automatically inferred:

```sql no-run
CREATE EXTERNAL TABLE IF NOT EXISTS city WITH (location='city.csv',format='csv');
```

In this example, we did not explicitly define the columns of the table. To satisfy the requirement that the external table must specify a **Time Index** column, the `CREATE EXTERNAL TABLE` statement will infer the Time Index column according to the following rules:

1. If the Time Index column can be inferred from the file metadata, then that column will be used as the Time Index column.
2. If there is a column named `greptime_timestamp` (the type of this column must be `TIMESTAMP`, otherwise, an error will be thrown), then this column will be used as the Time Index column.
3. Otherwise, a column named `greptime_timestamp` will be automatically created as the Time Index column, and a `DEFAULT '1970-01-01 00:00:00+0000'` constraint will be added.

Or

```sql no-run
CREATE EXTERNAL TABLE city (
            host string,
            ts timestamp,
            cpu float64 default 0,
            memory float64,
            TIME INDEX (ts),
            PRIMARY KEY(host)
) WITH (location='city.csv', format='csv');
```

In this example, we explicitly defined the `ts` column as the Time Index column. If there is no suitable Time Index column in the file, you can also create a placeholder column and add a `DEFAULT expr` constraint.


### MySQL external tables

Use `ENGINE=relational` to create a read-only table backed by MySQL. GreptimeDB reads the remote schema at creation and fetches rows from MySQL when you query the table.

```sql no-run
CREATE EXTERNAL TABLE products_ext
ENGINE=relational
WITH (
  connection='mysql://<user>:<password>@<host>:3306/inventory',
  remote_table='products'
);
```

- `connection` is a MySQL connection URL. Use a dedicated account with read access to the source table.
- `remote_table` names a table in the database specified by the URL, or a qualified `database.table`.
- Omit the column list to infer all columns. To expose a subset, declare the exact remote column names and their corresponding GreptimeDB types. An unsupported type in a selected column fails creation.
- GreptimeDB adds `greptime_timestamp` as a synthetic time index with the Unix epoch as its value. Do not declare this reserved name or use a remote column as the `TIME INDEX`.

See [Query a MySQL table](/user-guide/query-data/query-external-data.md#query-a-mysql-table) for a projection example.

## CREATE FLOW

```sql no-run
CREATE [OR REPLACE] FLOW [ IF NOT EXISTS ] <flow-name>
SINK TO <sink-table-name>
[ EXPIRE AFTER <expr> ]
[ EVAL INTERVAL <interval> ]
[ EVAL OFFSET <interval> ]
[ COMMENT '<string>' ]
[ WITH (<flow-option> = <value> [, ...]) ]
AS
<SQL>;
```

`EVAL OFFSET` sets the phase of the `EVAL INTERVAL` schedule: the flow runs at `offset + k * interval` from the Unix epoch. It requires `EVAL INTERVAL`, must be a whole number of seconds, and must be in the range `[0, EVAL INTERVAL)`.

The `WITH` clause specifies flow options.
For example, the experimental `experimental_enable_incremental_read` option enables incremental source reads for eligible batching flows.

For `CREATE FLOW`, the query after `AS` can be a regular flow query or a TQL query. GreptimeDB also supports a strict TQL CTE form for cleaner flow definitions:

```sql
CREATE FLOW calc_rate_cte
SINK TO rate_reqs
EVAL INTERVAL '1m' AS
WITH rate_data (ts, req_rate, host, job, instance) AS (
    TQL EVAL (now() - '1m'::interval, now(), '30s')
    rate(http_requests_total{job="my_service"}[1m])
    AS req_rate
)
SELECT * FROM rate_data;
```

When using `WITH` in `CREATE FLOW`, the accepted shape is intentionally strict:

- Only one CTE is allowed, and it must contain `TQL EVAL`.
- The outer query must be exactly `SELECT * FROM <cte-name>`.
- Additional projection, filtering, joins, ordering, or extra SQL CTEs are not supported.
- If the CTE name is quoted, reference it with the same quoted name in the outer `SELECT`.

For the statement to create or update a flow, please read the [flow management documents](/user-guide/flow-computation/manage-flow.md#create-a-flow).

## CREATE VIEW

```sql no-run
CREATE [OR REPLACE] VIEW [ IF NOT EXISTS ] <view-name>
AS select_statement
```

For the statement to create or update a view, please read the [view user guide](/user-guide/query-data/view.md).

## CREATE TRIGGER

Please refer to the [CREATE TRIGGER](/reference/sql/trigger-syntax.md#create-trigger) documentation.
