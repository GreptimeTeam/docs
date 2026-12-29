---
keywords: [migrate from PostgreSQL, create databases, write data, export data, import data]
description: Step-by-step guide on migrating from PostgreSQL to GreptimeDB, including creating databases, writing data, exporting and importing data.
---

# Migrate from PostgreSQL

This document will guide you through the migration process from PostgreSQL to GreptimeDB.

## Before you start the migration

Please be aware that though GreptimeDB supports the wire protocol of PostgreSQL, it does not mean GreptimeDB implements
all
PostgreSQL's features. You may refer to:
* [SQL Compatibility](/reference/sql/compatibility.md) for the SQL that GreptimeDB supports and how to migrate statements.
* The [Data Modeling Guide](/user-guide/deployments-administration/performance-tuning/design-table.md) to create proper table schemas.
* The [Data Index Guide](/user-guide/manage-data/data-index.md) for index planning.


## Migration steps

### Create the databases and tables in GreptimeDB

Before migrating the data from PostgreSQL, you first need to create the corresponding databases and tables in
GreptimeDB.
GreptimeDB has its own SQL syntax for creating tables, so you cannot directly reuse the table creation SQLs that are
produced
by PostgreSQL.

When you write the table creation SQL for GreptimeDB, it's important to understand
its "[data model](/user-guide/concepts/data-model.md)" first. Then, please take the following considerations in
your create table SQL:

1. Since the time index column cannot be changed after the table is created, you need to choose the time index column
   carefully. The time index is best set to the natural timestamp when the data is generated, as it provides the most
   intuitive way to query the data, and the best query performance. For example, in the IOT scenes, you can use the
   collection time of sensor data as the time index; or the occurrence time of an event in the observability scenes.
2. In this migration process, it's not recommend to create another synthetic timestamp, such as a new column created
   with `DEFAULT current_timestamp()` as the time index column. It's not recommend to use the random timestamp as the
   time index either.
3. It's vital to set the most fit timestamp precision for your time index column, too. You can later
   widen it to a finer unit with [`ALTER TABLE ... MODIFY COLUMN`](/reference/sql/alter.md#modify-column-type), but not
   to a coarser one. Find the most fit timestamp type for your
   data set [here](/reference/sql/data-types.md#data-types-compatible-with-mysql-and-postgresql).
4. Decide how the table identifies a row. The primary key in GreptimeDB is different from that in PostgreSQL: it is not a
   uniqueness constraint. By default, GreptimeDB keeps one row for each combination of primary key and time index, and a
   later write replaces the earlier one. A table without a primary key keeps one row for each timestamp. Before you
   import data, choose one of the following:
    * Set a primary key that, together with the time index, identifies a row. Rows can then be updated and deleted, and
      importing the same row twice leaves one row.
    * Create an append-only table with `WITH ('append_mode' = 'true')` for data such as logs and events. Every row is
      kept, including duplicates from a repeated import, and `DELETE` is not supported.

    The primary key also determines the sort order of the data. Start it with the columns that you filter by most often,
    so that those filters read less data, and leave out columns that are not needed to identify a row. Read
    [Primary Key](/user-guide/deployments-administration/performance-tuning/design-table.md#primary-key) for details.

    The following table keeps one row per device and timestamp:

    ```sql
    CREATE TABLE device_readings (
      ts TIMESTAMP(6) NOT NULL,
      device_id STRING,
      reading_id BIGINT,
      temperature DOUBLE,
      TIME INDEX (ts),
      PRIMARY KEY (device_id)
    );
    ```

    PostgreSQL timestamps have microsecond precision, so `ts` uses `TIMESTAMP(6)`. With a coarser precision, rows of a device
    whose timestamps become equal overwrite each other, and widening the column later does not restore them.

    If a device can report several readings with the same timestamp, use `PRIMARY KEY (device_id, reading_id)` or an
    append-only table.

    Quote column names that are reserved keywords in GreptimeDB, such as `id`, `timestamp`, `value`, and `status`, with
    double quotes (`"timestamp"`).
    
    Finally please refer to "[CREATE](/reference/sql/create.md)" SQL document for more details for choosing the
right data types and "ttl" or "compaction" options, etc.
5. Choose proper indexes to speed up queries.
    * Inverted index: is ideal for filtering by low-cardinality columns and quickly finding rows with specific values.
    * Skipping index: works well with sparse data.
    * Fulltext index: enables efficient keyword and pattern search in large text columns.

    For details and best practices, refer to the [data index](/user-guide/manage-data/data-index.md) documentation.

### Write data to both GreptimeDB and PostgreSQL simultaneously

Writing to both GreptimeDB and PostgreSQL keeps the two systems in parallel so you can compare them before cutting over.
It is not a transaction across both databases: a write can succeed on one side and fail on the other, so record failed
writes, retry each destination independently, and reconcile the two before switching over. Check that a row is actually missing before replaying it — an [append-only table](/user-guide/manage-data/overview.md#avoid-updating-data-by-creating-table-with-append_mode-option) keeps duplicate rows rather than merging them. By utilizing PostgreSQL's
client libraries (JDBC + a PostgreSQL driver), you can set up two client
instances - one for GreptimeDB and another for PostgreSQL. For guidance on writing data to GreptimeDB using SQL, please
refer to the [Ingest Data](/user-guide/ingest-data/for-iot/sql.md) section.

If retaining all historical data isn't necessary, you can simultaneously write data to both GreptimeDB and PostgreSQL
for a specific period to accumulate the required recent data. Subsequently, cease writing to PostgreSQL and continue
exclusively with GreptimeDB. If a complete migration of all historical data is needed, please proceed with the following
steps.

<AnchorAlias id="export-data-from-postgresql" />
<AnchorAlias id="import-data-into-greptimedb" />

### Copy historical data

Set the cutoff to the time when dual write started, and copy the rows before it, one table at a time:

```bash
set -o pipefail
psql -h127.0.0.1 -p5432 -Upostgres -d postgres -v ON_ERROR_STOP=1 -c "COPY (
  SELECT ts AT TIME ZONE 'UTC', device_id, reading_id, temperature
  FROM device_readings
  WHERE ts < '2026-12-01 10:00:00+08'
) TO STDOUT WITH (FORMAT csv)" \
| psql -h127.0.0.1 -p4003 -d public -v ON_ERROR_STOP=1 -c "COPY device_readings (ts, device_id, reading_id, temperature) FROM STDIN WITH (FORMAT csv)"
```

Replace the `-h`, `-p`, `-U`, and `-d` values with those of your PostgreSQL and GreptimeDB servers. The column list must follow the order of the `SELECT`.

GreptimeDB reads timestamps without an offset in the session time zone, which is UTC by default. `AT TIME ZONE 'UTC'` converts a `timestamptz` column to UTC.

For a `timestamp` column, name the time zone of the stored values in both the `SELECT` list and the cutoff condition. PostgreSQL ignores the offset of a literal that it compares with a `timestamp` column:

```sql
SELECT ts AT TIME ZONE 'Asia/Shanghai' AT TIME ZONE 'UTC', device_id, reading_id, temperature
FROM device_readings
WHERE ts AT TIME ZONE 'Asia/Shanghai' < '2026-12-01 10:00:00+08'
```

The command prints the number of rows written to GreptimeDB, and returns a non-zero exit code if either side fails. To get the expected number, run `SELECT count(*)` in PostgreSQL with the same `WHERE` condition.

- **Deduplicating table**: if the copy fails, run the same command again.
- **Append-only table**: copy into a staging table created with `CREATE TABLE events_import LIKE events`, compare its row count with PostgreSQL, and then run `INSERT INTO events SELECT * FROM events_import`. If the copy into the staging table fails, run `TRUNCATE TABLE events_import` and start again. Run the `INSERT` once: a second run writes every row again. If it fails or the connection is lost, confirm that the statement is no longer running, check which rows are already in `events`, and copy only the missing rows.

For the options and limits of the CSV format, see [COPY FROM STDIN](/user-guide/protocols/postgresql-copy-in.md#csv).

The following diagram shows the migration steps:

![Clients first write to both databases, then the historical data is imported into GreptimeDB, and finally clients write to GreptimeDB only.](/migration-dual-write.svg)

### Validate the data and switch over

Before you stop writing to PostgreSQL, compare the row count, the non-null count, and the value range of each column per hour in both databases. Run `SET TIMEZONE TO 'UTC'` in both sessions first, so that the hours match. For a `timestamp` column in PostgreSQL, replace `ts` with `ts AT TIME ZONE 'Asia/Shanghai'`:

```sql
SELECT date_trunc('hour', ts) AS h, count(*), count(temperature), min(temperature), max(temperature)
FROM device_readings
GROUP BY h
ORDER BY h;
```

Keep dual write on while you switch reads to GreptimeDB, so that you can return to PostgreSQL at any time. After all reads use GreptimeDB, stop writing to PostgreSQL.

If you need a more detailed migration plan or example scripts, please provide the specific table structure and data volume. The [GreptimeDB official community](https://github.com/orgs/GreptimeTeam/discussions) will offer further support. Welcome to join the [Greptime Slack](http://greptime.com/slack).