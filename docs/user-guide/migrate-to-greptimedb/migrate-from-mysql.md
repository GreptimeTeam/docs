---
keywords: [migrate from MySQL, create databases, write data, export data, import data]
description: Step-by-step guide on migrating from MySQL to GreptimeDB, including creating databases, writing data, exporting and importing data.
---

# Migrate from MySQL

This document will guide you through the migration process from MySQL to GreptimeDB.

## Before you start the migration

Please be aware that though GreptimeDB supports the wire protocol of MySQL, it does not mean GreptimeDB implements all
MySQL's features. You may refer to:
* [SQL Compatibility](/reference/sql/compatibility.md) for the SQL that GreptimeDB supports and how to migrate statements.
* The [Data Modeling Guide](/user-guide/deployments-administration/performance-tuning/design-table.md) to create proper table schemas.
* The [Data Index Guide](/user-guide/manage-data/data-index.md) for index planning.

## Migration steps

### Create the databases and tables in GreptimeDB

Before migrating the data from MySQL, you first need to create the corresponding databases and tables in GreptimeDB.
GreptimeDB has its own SQL syntax for creating tables, so you cannot directly reuse the table creation SQLs that are produced
by MySQL.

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
4. Decide how the table identifies a row. The primary key in GreptimeDB is different from that in MySQL: it is not a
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

    `TIMESTAMP(6)` covers every precision of a MySQL `DATETIME` or `TIMESTAMP` column. If the precision is coarser than
    that of the source column, rows of a device whose timestamps become equal overwrite each other, and widening the column
    later does not restore them.

    If a device can report several readings with the same timestamp, use `PRIMARY KEY (device_id, reading_id)` or an
    append-only table.

    Quote column names that are reserved keywords in GreptimeDB, such as `id`, `timestamp`, `value`, and `status`, with
    backticks (`` `timestamp` ``).
    
    Finally please refer to "[CREATE](/reference/sql/create.md)" SQL document for more details for choosing the
right data types and "ttl" or "compaction" options, etc.
5. Choose proper indexes to speed up queries.
    * Inverted index: is ideal for filtering by low-cardinality columns and quickly finding rows with specific values.
    * Skipping index: works well with sparse data.
    * Fulltext index: enables efficient keyword and pattern search in large text columns.

    For details and best practices, refer to the [data index](/user-guide/manage-data/data-index.md) documentation.
### Write data to both GreptimeDB and MySQL simultaneously

Writing to both GreptimeDB and MySQL keeps the two systems in parallel so you can compare them before cutting over. It is
not a transaction across both databases: a write can succeed on one side and fail on the other, so record failed writes,
retry each destination independently, and reconcile the two before switching over. Check that a row is actually missing before replaying it — an [append-only table](/user-guide/manage-data/overview.md#avoid-updating-data-by-creating-table-with-append_mode-option) keeps duplicate rows rather than merging them. By
utilizing MySQL's client libraries (JDBC + a MySQL driver), you can set up two client instances - one for GreptimeDB
and another for MySQL. For guidance on writing data to GreptimeDB using SQL, please refer to the [Ingest Data](/user-guide/ingest-data/for-iot/sql.md) section.

If retaining all historical data isn't necessary, you can simultaneously write data to both GreptimeDB and MySQL for a
specific period to accumulate the required recent data. Subsequently, cease writing to MySQL and continue exclusively
with GreptimeDB. If a complete migration of all historical data is needed, please proceed with the following steps.

### Export data from MySQL

The command below exports the tables in full, including rows that dual-write has already delivered to GreptimeDB. Use it
as-is only when the destination table deduplicates on its primary key and time index. Otherwise, import it into a staging
database and copy across only the rows below the cutoff, or add `--where` on a time column to the export — note that
`--where` applies to every table in the dump, so tables that do not share that column have to be exported separately.

[mysqldump](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html) is a commonly used tool to export data from MySQL.
Using it, we can export the data that can be later imported into GreptimeDB directly. For example, if we want to export
two databases, `db1` and `db2` from MySQL, we can use the following command:

```bash
mysqldump -h127.0.0.1 -P3306 -umysql_user -p --compact -cnt --skip-extended-insert --no-tablespaces --skip-tz-utc --databases db1 db2 > /path/to/output.sql
```

Replace the `-h`, `-P` and `-u` flags with the appropriate values for your MySQL server. The `--databases` flag is used
to specify the databases to be exported. The output will be written to the `/path/to/output.sql` file.

`mysqldump` exports `DATETIME` values as they are stored, without a time zone. Choose the options by the time zone in which the application stores them:

- **In the time zone of the MySQL server, or no `DATETIME` columns**: keep `--skip-tz-utc`, which exports `TIMESTAMP` values in the time zone of the server. Set `time_zone` in the import command to the same time zone, `+08:00` in this example.
- **In UTC**: remove `--skip-tz-utc`, so that `TIMESTAMP` values are exported in UTC as well, and set `time_zone` to `+00:00`.

If a `DATETIME` column uses another time zone, convert its values to one of these before the export.

`--where` conditions on `TIMESTAMP` columns use the time zone of the export.

To import into a staging database, export one database at a time without `--databases`, and add `-D <staging_database>` to the import command. With `--databases`, the file contains `USE` statements that select the original database.

The content in the `/path/to/output.sql` file should be like this:

```plaintext
~ ❯ cat /path/to/output.sql

USE `db1`;
INSERT INTO `foo` (`ts`, `a`, `b`) VALUES (1,'hello',1);
INSERT INTO ...

USE `db2`;
INSERT INTO `foo` (`ts`, `a`, `b`) VALUES (2,'greptime',2);
INSERT INTO ...
```

### Import data into GreptimeDB

The [MySQL Command-Line Client](https://dev.mysql.com/doc/refman/8.4/en/mysql.html) can be used to import data into
GreptimeDB. Continuing the above example, say the data is exported to file `/path/to/output.sql`, then we can use the
following command to import the data into GreptimeDB:

```bash
mysql -h127.0.0.1 -P4002 -ugreptime_user -p --init-command="SET time_zone='+08:00'" -e "source /path/to/output.sql"
```

Replace the `-h`, `-P` and `-u` flags with the appropriate values for your GreptimeDB server. The `source` command is
used to execute the SQL commands in the `/path/to/output.sql` file. Add `-vvv` to see the detailed execution results for
debugging purpose.

Set `time_zone` to the time zone that you chose for the export. During dual write, send timestamps with the precision of the MySQL column, so that both copies of a row have the same timestamp. A `DATETIME` or `TIMESTAMP` column without a precision stores whole seconds.

The following diagram shows the migration steps:

![Clients first write to both databases, then the historical data is imported into GreptimeDB, and finally clients write to GreptimeDB only.](/migration-dual-write.svg)

### Validate the data and switch over

Before you stop writing to MySQL, compare the row count, the non-null count, and the value range of each column per hour in both databases. In MySQL:

```sql
SELECT DATE_FORMAT(ts, '%Y-%m-%d %H:00:00') AS h, count(*), count(temperature), min(temperature), max(temperature)
FROM device_readings
GROUP BY h
ORDER BY h;
```

In GreptimeDB:

```sql
SELECT date_trunc('hour', ts) AS h, count(*), count(temperature), min(temperature), max(temperature)
FROM device_readings
GROUP BY h
ORDER BY h;
```

Set the same `time_zone` in both sessions.

Keep dual write on while you switch reads to GreptimeDB, so that you can return to MySQL at any time. After all reads use GreptimeDB, stop writing to MySQL.

If you need a more detailed migration plan or example scripts, please provide the specific table structure and data volume. The [GreptimeDB official community](https://github.com/orgs/GreptimeTeam/discussions) will offer further support. Welcome to join the [Greptime Slack](http://greptime.com/slack).