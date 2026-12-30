---
keywords: [compaction, GreptimeDB, SST files, time windows, sorted runs, levels, TWCS, SWCS, database performance]
description: Explanation of the compaction process in GreptimeDB, including concepts like SST files, time windows, sorted runs, and levels, as well as the Time Windowed Compaction Strategy (TWCS) and Strict Window Compaction Strategy (SWCS).
---

# Compaction

For databases based on the LSM Tree, compaction is extremely critical. It merges overlapping fragmented SST files into a single ordered file, discards deleted data while significantly improves query performance.

Since v0.9.1, GreptimeDB provides compaction strategies to control how SST files are compacted: Time Windowed Compaction Strategy (TWCS) and Strict Window Compaction Strategy (SWCS).


## Concepts

Let us start with those core concepts of compaction in GreptimeDB.

### SST files

SSTs are sorted files generated when memtables are flushed to persistent storage, such as disks and object stores.

In GreptimeDB, data rows in SST files are organized by [tags](/user-guide/concepts/data-model.md) and timestamps, as illustrated below. Each SST file covers a specific time range. When a query specifies a time range, GreptimeDB retrieves only the relevant SST files that may contain data within that range, rather than loading all persisted files.

| `host` (Tag) | `ts` | Fields |
| --- | --- | --- |
| host-1 | 10:00 | … |
| host-1 | 10:01 | … |
| host-1 | 10:02 | … |
| host-2 | 10:00 | … |
| host-2 | 10:01 | … |

Typically, the time ranges of SST files do not overlap during real-time writing workloads. However, due to factors like row deletions and out-of-order writes, SST files may have overlapping time ranges, which can affect query performance.

### Time window

Time-series workloads present prominent "windowed" pattern in that most recently inserted rows are more possible to be read. Thus GreptimeDB logically partitioned the time axis into different time windows and we are more interested in compacting those SST files fall into the same time window. 

Time window for some specific table is usually inferred from the most-recently flushed SST files or users may manually specify the time window if TWCS is chosen.

GreptimeDB has a preset collection of window sizes that are:
- 1 hour
- 2 hours
- 12 hours
- 1 day
- 1 week

If time window is not specified, GreptimeDB will use `1hour` as the initial time window size and split all inserted rows to those time windows and will infer a proper time window size when the first compaction happens by selecting the minimum time window size for the above collection that can cover the whole time span of all files to be compacted.

For example, during the first compaction, the time span for all SST files is 4 hours, then GreptimeDB will choose 12 hours as the time window for that table and persist it for later compactions.


### Sorted runs
Sorted runs is a collection of SST files that have sorted and non-overlapping time ranges. 

For example, a table contains 5 SSTs with following time ranges (all inclusive): `[0, 10]`, `[12, 23]`, `[22, 25]`,`[24, 30]`,`[26,33]` and we can find 2 sorted runs:

![Sorted run 1 has the files [0,10], [12,23], and [24,30]. Sorted run 2 has the files [22,25] and [26,33].](/compaction-sorted-runs.svg)


The number of sorted runs indicates the orderliness of SST files. More sorted runs typically lead to worse query performance. The main goal of compactions is to reduce the number of sorted runs.

### Levels

Databases based on LSM trees may also have levels, keys are merged level by level. GreptimeDB only has 2 levels which are 0 (uncompacted) and 1 (compacted).

## Compaction strategies
GreptimeDB provides two compaction strategies as mentioned above, but only Time Windowed Compaction Strategy (TWCS) can be chosen when creating tables. Strict Window Compaction Strategy (SWCS) is only available when executing manual compactions.

## Time Windowed Compaction Strategy (TWCS)

TWCS primarily aims to reduce read/write amplification during compaction.

It assigns files to be compacted into different time windows. For each window, TWCS identifies the sorted runs. If there are more than 1 sorted runs, TWCS finds a solution to merge the overlapping files in those runs with merging penalties taken into consideration. If there's only 1 sorted run, TWCS checks for excessive file fragmentation and merges fragmented files if necessary since SST file count also impacts query performance.

For window assignment, SST files may span multiple time windows. TWCS assigns SSTs based on their maximum timestamps to ensure they are not affected by stale data. In time-series workloads, out-of-order writes are infrequent, and even when they occur, recent data's query performance is more critical than that of stale data.


TWCS uses separate compaction triggers for the active window and inactive windows. The active window is the window that contains the most recently flushed data. All other windows are inactive. The active window changes only when newer data is flushed into another window, so it remains active after writes stop.

Common TWCS table options include:
- `active_window.trigger_file_num`: number of L0 files in the active window to trigger a compaction (default 4). `trigger_file_num` is an alias of this option.
- `active_window.l1_merge_trigger`: number of L1 files in the active window to trigger a compaction of those L1 files (default 16). The value must be at least 2.
- `inactive_window.trigger_file_num`: number of files in an inactive window to trigger a compaction (default 2).
- `inactive_window.l1_merge_trigger`: number of L1 files in an inactive window to trigger a compaction (default 8). The value must be at least 2.
- `time_window`: time window size for TWCS compaction.
- `max_output_file_size`: max allowed compaction output file size (default 512MB).

Specifying `trigger_file_num` and `active_window.trigger_file_num` with different values returns an error. `SHOW CREATE TABLE` and `SHOW CREATE DATABASE` display the active-window trigger as `compaction.twcs.trigger_file_num`.

### Specifying TWCS parameters

TWCS parameters can be specified at two levels:

1. **Table level**: Explicitly set when creating or altering a table
2. **Database level**: Set as defaults for all tables in the database

The effective compaction settings are resolved dynamically at compaction scheduling time with the following priority:
- Table-level settings (if specified)
- Database-level settings (if specified and no table-level override)
- Built-in defaults

#### Table-level compaction settings

You can specify TWCS parameters when creating tables:

```sql
CREATE TABLE monitor (
  host STRING,
  ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP() TIME INDEX,
  cpu FLOAT64 DEFAULT 0,
  memory FLOAT64,
  PRIMARY KEY(host))
WITH (
    'compaction.type'='twcs', 
    'compaction.twcs.trigger_file_num'='8', 
    'compaction.twcs.time_window'='1h',
    'compaction.twcs.max_output_file_size'='500MB'
    );
```

#### Database-level compaction settings

You can also set default compaction parameters for all tables in a database. These settings will be inherited by tables that don't have explicit compaction settings. See [ALTER DATABASE](/reference/sql/alter.md#modify-compaction-options-of-database) for examples.

:::note
Unlike table-level settings which are stored with the table metadata, database-level compaction settings are dynamically resolved at runtime. Changing database-level compaction options will immediately affect all tables in the database that don't have their own explicit compaction settings. This behavior is similar to how [database-level TTL](/reference/sql/create.md#create-database) works.
:::

## Strict Window Compaction Strategy (SWCS) and manual compaction

Unlike TWCS, which assigns one window per SST file based on their maximum timestamps, SWCS assigns SST files to **all** overlapping windows. Consequently, a single SST file may be included in multiple compaction outputs, as its name suggests. Due to its high read amplification during compaction, SWCS is not the default compaction strategy. However, it is useful when you need to manually trigger compaction to reorganize the layout of SST files—especially if an individual SST file spans a large time range that significantly slows down queries. GreptimeDB offers a simple SQL function for triggering compaction:

```sql
ADMIN COMPACT_TABLE(
    <table_name>, 
    <strategy_name>, 
    [<strategy_parameters>]
);
```

The `<strategy_name>` parameter can be `regular` (or `twcs`) for regular TWCS compaction, or `swcs` (or `strict_window`) for Strict Window Compaction Strategy. The value is case-insensitive.
For the `swcs` strategy, the `<strategy_parameters>` can specify:
- The window size (in seconds) for splitting SST files
- The `parallelism` parameter to control the level of parallelism for compaction (defaults to 1)

For example, to trigger compaction with a 1-hour window:

```sql
ADMIN COMPACT_TABLE(
    'monitor',
    'swcs',
    '3600'
);

+------------------------------------------------+
| ADMIN COMPACT_TABLE('monitor', 'swcs', '3600') |
+------------------------------------------------+
|                                              0 |
+------------------------------------------------+
1 row in set (0.01 sec)
```

This statement reorganizes SST files into one-hour (3600-second) windows.

SWCS uses `compaction.twcs.max_output_file_size` as its output-file size threshold. The default is `512MB`; `0` disables the size limit. Files split at time-series boundaries, so a single series can make a file exceed the threshold.

Table-level compaction settings override the entire database-level configuration; individual keys are not merged. Without a table override, database settings apply, or built-in defaults if the database has none. Setting `compaction.twcs.max_output_file_size` at the database level also requires `compaction.type = 'twcs'`.

You can also specify the `parallelism` parameter to speed up compaction by processing multiple files concurrently. The following statement uses the default time window:

```sql
ADMIN COMPACT_TABLE('monitor', 'swcs', 'parallelism=2');
```

To set both the time window and the parallelism:

```sql
ADMIN COMPACT_TABLE('monitor', 'swcs', 'window=1800,parallelism=2');
```

The `parallelism` parameter is also available for regular compaction:

```sql
ADMIN COMPACT_TABLE('monitor', 'regular', 'parallelism=2');
```

### Limit manual compaction to a time range

Both regular and SWCS manual compactions can be limited to a time range by setting `start_time` and `end_time` in the options string:

Regular compaction:

```sql
ADMIN COMPACT_TABLE(
    'monitor',
    'regular',
    'parallelism=2,start_time=2026-01-01T00:00:00Z,end_time=2026-02-01T00:00:00Z'
);
```

SWCS compaction:

```sql
ADMIN COMPACT_TABLE(
    'monitor',
    'strict_window',
    'window=3600,start_time=2026-01-01T00:00:00Z,end_time=2026-02-01T00:00:00Z'
);
```

The time range has the following rules and behavior:

- `start_time` and `end_time` must be specified together, and `start_time` must be earlier than `end_time`.
- The range is half-open: `[start_time, end_time)`. It selects compaction windows that overlap the range rather than filtering individual rows.
- A timestamp with an explicit time zone or UTC offset uses that zone. A timestamp without one uses the current query session time zone.
- Regular compaction keeps the existing TWCS trigger rules and only considers candidate windows that overlap the range. Specifying a range does not force an otherwise ineligible window to be compacted.
- SWCS preserves its forced-compaction behavior. If an SST file in a selected window also spans other windows, GreptimeDB transitively includes those dependent windows. The actual compacted windows can therefore extend beyond the requested range; this ensures that all rows from shared input SST files are retained.

The following diagram shows the process of strict window compaction:

In Figure A, there are 3 overlapping SST files: `[0, 3]` (which includes timestamps 0, 1, 2, and 3), `[3, 8]`, and `[8, 10]`.
The strict window compaction strategy will assign the file `[3, 8]` that covers windows 0, 4, and 8 to three separate windows respectively. This allows it to merge with `[0, 3]` and `[8, 10]` separately.
Figure B shows the final compaction result with three files: `[0, 3]`, `[4, 7]`, and `[8, 10]`. These files do not overlap with each other.

![Before compaction, the file [3,8] spans windows 0, 4, and 8. After compaction, each of the files [0,3], [4,7], and [8,10] lies within one window.](/compaction-swcs.svg)

## Monitor and cancel compaction tasks

Query [`information_schema.compaction_tasks`](/reference/sql/information-schema/compaction-tasks.md) to inspect the state, phase, and parameters of current compaction tasks. Use the returned `region_id` and `task_id` with `ADMIN CANCEL_REGION_COMPACTION(region_id, task_id)` to request cancellation of a specific task. See the reference page for cancellation limits and return values.

To see how much data in each time window has reached level 1, query [`information_schema.compaction_progress`](/reference/sql/information-schema/compaction-progress.md).
