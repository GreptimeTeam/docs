---
keywords: [SQL SHOW commands, database information, table details, SHOW DATABASES, SHOW TABLES, SHOW CREATE]
description: Provides information on the SHOW keyword in SQL for displaying database and table details, including various SHOW commands with syntax and examples.
---

# SHOW

The `SHOW` keyword provides database and table information.

## SHOW DATABASES

Show all databases:

```sql no-run
SHOW [FULL] DATABASES;
```

```text
+--------------------+
| Database           |
+--------------------+
| greptime_private   |
| information_schema |
| public             |
+--------------------+
3 rows in set (0.01 sec)
```

Show databases by `LIKE` pattern:

```sql
SHOW DATABASES LIKE 'p%';
```

Show databases by `where` expr:

```sql
SHOW DATABASES WHERE Database='test_public_schema';
```

Show all databases with options:

```sql
CREATE DATABASE test WITH(ttl='7d');
SHOW FULL DATABASES;
```

```text
+--------------------+---------------+
| Database           | Options       |
+--------------------+---------------+
| greptime_private   |               |
| information_schema |               |
| public             |               |
| test               | 'ttl'='7days' |
+--------------------+---------------+
```

## SHOW CREATE DATABASE

Shows the `CREATE DATABASE` statement that creates the named database:

```sql
SHOW CREATE DATABASE test;
```

```text
+----------+------------------------------------------------------------+
| Database | Create Database                                            |
+----------+------------------------------------------------------------+
| test     | CREATE DATABASE IF NOT EXISTS test
WITH(
  ttl = '7days'
) |
+----------+------------------------------------------------------------+
1 row in set (0.01 sec)
```

## SHOW TABLES

Show all tables:

```sql
SHOW TABLES;
```

```text
+------------------+
| Tables_in_public |
+------------------+
| monitor          |
| system_metrics   |
+------------------+
2 rows in set (0.00 sec)
```

Show tables in the `test` database:

```sql
SHOW TABLES FROM test;
```

Show tables by `like` pattern:

```sql
SHOW TABLES like '%prometheus%';
```

Show tables by `where` expr:

```sql
SHOW TABLES FROM test WHERE Tables='monitor';
```

## SHOW FULL TABLES

```sql no-run
SHOW FULL TABLES [IN | FROM] [DATABASE] [LIKE pattern] [WHERE query]
```

It will list all tables and table types in the database:

```sql
SHOW FULL TABLES;
```

```text
+------------------+------------+
| Tables_in_public | Table_type |
+------------------+------------+
| monitor          | BASE TABLE |
| system_metrics   | BASE TABLE |
+------------------+------------+
2 rows in set (0.00 sec)
```

* `Tables_in_<database>`: the table names. Use the column name `Tables` in `WHERE` clauses.
* `Table_type`: the table type, `BASE TABLE`, `LOCAL TEMPORARY`, or `VIEW`.

It supports `like` and `where` query too:

```sql
SHOW FULL TABLES FROM public like '%mo%';
```

```text
+------------------+------------+
| Tables_in_public | Table_type |
+------------------+------------+
| monitor          | BASE TABLE |
+------------------+------------+
1 row in set (0.01 sec)
```

```sql
SHOW FULL TABLES WHERE Table_type='BASE TABLE';
```

```text
+------------------+------------+
| Tables_in_public | Table_type |
+------------------+------------+
| monitor          | BASE TABLE |
| system_metrics   | BASE TABLE |
+------------------+------------+
2 rows in set (0.01 sec)
```

## SHOW CREATE TABLE

Shows the `CREATE TABLE` statement that creates the named table:

```sql no-run
SHOW CREATE TABLE [table]
```

For example:

```sql
SHOW CREATE TABLE system_metrics;
```

```text
+----------------+------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| Table          | Create Table                                                                                                                                                                                                                                                                                                                 |
+----------------+------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| system_metrics | CREATE TABLE IF NOT EXISTS `system_metrics` (
  `host` STRING NULL,
  `idc` STRING NULL,
  `cpu_util` DOUBLE NULL,
  `memory_util` DOUBLE NULL,
  `disk_util` DOUBLE NULL,
  `ts` TIMESTAMP(3) NOT NULL DEFAULT current_timestamp(),
  TIME INDEX (`ts`),
  PRIMARY KEY (`host`, `idc`)
)

ENGINE=mito
 |
+----------------+------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
```

* `Table`: the table name.
* `Create Table`: The SQL to create the table.

:::note
When a table has no explicit `ttl` or `compaction.*` settings, `SHOW CREATE TABLE` displays the database-level settings in the `WITH(...)` clause. This reflects the actual effective settings for the table, as these options are dynamically resolved at runtime with the following priority: table-level > database-level > defaults.
:::

Add `FOR POSTGRES_FOREIGN_TABLE` to generate the statement that creates the corresponding foreign table in PostgreSQL. See [Foreign Data Wrapper](/user-guide/protocols/postgresql.md#foreign-data-wrapper).

```sql
SHOW CREATE TABLE system_metrics FOR POSTGRES_FOREIGN_TABLE;
```

```text
+----------------+--------------------------------------------------+
| Table          | Create Table                                     |
+----------------+--------------------------------------------------+
| system_metrics | CREATE FOREIGN TABLE ft_system_metrics (
  "host" VARCHAR,
  "idc" VARCHAR,
  "cpu_util" FLOAT8,
  "memory_util" FLOAT8,
  "disk_util" FLOAT8,
  "ts" TIMESTAMP
)
SERVER greptimedb
OPTIONS (table_name 'system_metrics') |
+----------------+--------------------------------------------------+
```

## SHOW CREATE FLOW

Shows the `CREATE FLOW` statement that creates the flow task.

For example:
  
```sql
SHOW CREATE FLOW filter_numbers;
```

```text
      Flow      |                      Create Flow                      
----------------+-------------------------------------------------------
 filter_numbers | CREATE OR REPLACE FLOW IF NOT EXISTS filter_numbers  +
                | SINK TO out_num_cnt                                  +
                | AS SELECT number FROM numbers_input WHERE number > 10
(1 row)
```

## SHOW FLOWS

Show all flows:

```sql
SHOW FLOWS;
```

```text
     Flows      
----------------
 filter_numbers
(1 row)
```
also support `LIKE` expression:
```sql only=http,mysql
show flows like 'filter%';
```

```text
     Flows      
----------------
 filter_numbers
(1 row)
```

## SHOW FLOW STATUS

Show the runtime statistics of all flows:

```sql
SHOW FLOW STATUS;
```

```text
 flow_id |   flow_name    |       start_time        |   last_execution_time   | uptime_seconds | state_size
---------+----------------+-------------------------+-------------------------+----------------+------------
       1 | filter_numbers | 2026-09-09 02:11:38.512 | 2026-09-09 03:07:41.036 |           3363 |       1024
(1 row)
```

`LIKE` matches on the flow name:

```sql only=http,mysql
SHOW FLOW STATUS LIKE 'filter%';
```

Results are sorted by flow name. The columns are the same as
[`INFORMATION_SCHEMA.FLOW_STATISTICS`](/reference/sql/information-schema/flow-statistics.md),
where their meanings are described.

## SHOW CREATE VIEW

To show the view's definition:

```sql
SHOW CREATE VIEW cpu_monitor;
```

```
+-------------+--------------------------------------------------------------+
| View        | Create View                                                  |
+-------------+--------------------------------------------------------------+
| cpu_monitor | CREATE VIEW cpu_monitor AS SELECT cpu, host, ts FROM monitor |
+-------------+--------------------------------------------------------------+
```

## SHOW VIEWS

List all views:

```sql
SHOW VIEWS;
```

```text
+----------------+
| Views          |
+----------------+
| cpu_monitor    |
| memory_monitor |
+----------------+
```

Of course, it supports `LIKE`:

```sql
SHOW VIEWS LIKE 'cpu%';
```

```text
+-------------+
| Views       |
+-------------+
| cpu_monitor |
+-------------+
```

And `where`:

```sql
SHOW VIEWS WHERE Views = 'memory_monitor';
```

```text
+----------------+
| Views          |
+----------------+
| memory_monitor |
+----------------+
```

## SHOW PROCESSLIST
List all currently running queries, essentially an alias for `SELECT id, catalog, query, elapsed_time FROM INFORMATION_SCHEMA.PROCESS_LIST`:

```sql
SHOW PROCESSLIST;
```

Output:
```
+-----------------------+----------+------------------+-----------------+
| Id                    | Catalog  | Query            | Elapsed Time    |
+-----------------------+----------+------------------+-----------------+
| 192.168.50.164:4001/0 | greptime | SHOW PROCESSLIST | 00:00:00.002000 |
+-----------------------+----------+------------------+-----------------+
1 row in set (0.00 sec)
```

At the same time, you can specify the `FULL` parameter to output all columns of the `INFORMATION_SCHEMA.PROCESS_LIST` table:
```sql
SHOW FULL PROCESSLIST;
```

Output:
```text
+-----------------------+----------+--------------------+------------------------+---------------------+----------------------------+-----------------+-----------------------+
| Id                    | Catalog  | Schema             | Client                 | Frontend            | Start Time                 | Elapsed Time    | Query                 |
+-----------------------+----------+--------------------+------------------------+---------------------+----------------------------+-----------------+-----------------------+
| 192.168.50.164:4001/0 | greptime | information_schema | mysql[127.0.0.1:34692] | 192.168.50.164:4001 | 2025-06-30 07:17:46.423000 | 00:00:00.003000 | SHOW FULL PROCESSLIST |
+-----------------------+----------+--------------------+------------------------+---------------------+----------------------------+-----------------+-----------------------+
```

## SHOW VARIABLES

Use `SHOW VARIABLES <name>` to inspect one variable. For example, `SHOW VARIABLES time_zone;` returns a column named `TIME_ZONE`. Query options preserve the spelling you request.

Use `SET` to change a query option for the current MySQL or PostgreSQL connection. Run these statements on the same connection:

```sql
SHOW VARIABLES query.parallelism;
SET query.parallelism = 2;
SHOW VARIABLES query.parallelism;
```

The last statement returns `2` in the `query.parallelism` column. Session values range from `1` to `1024`. An invalid setting returns an error, and the previous value stays in effect. PostgreSQL also accepts `SET query.parallelism TO 2`. In prepared PostgreSQL statements, quote the full option name as in `SHOW VARIABLES "query.parallelism";`.

Other supported query options take `true` or `false`:

- `query.allow_query_fallback`
- `query.enable_remote_dynamic_filter_pushdown`
- `query.experimental_enable_factorized_join_agg`
- [`query.experimental_enable_join_scan_bounds`](/user-guide/query-data/sql.md#hash-join-build-side)
- `query.experimental_native_promql`
- `query.experimental_slice_agg_cache`

For other session variables, see [Session Statements](./session.md#set).

## SHOW SEARCH_PATH

Shows the current database of the session:

```sql
SHOW SEARCH_PATH;
```

```text
+-------------+
| search_path |
+-------------+
| public      |
+-------------+
```

## SHOW TRIGGERS

Please refer to the [Trigger syntax](/reference/sql/trigger-syntax.md#show-triggers) documentation.

## SHOW CREATE TRIGGER

Please refer to the [Trigger syntax](/reference/sql/trigger-syntax.md#show-create-trigger) documentation.

## Extensions to SHOW Statements

Some extensions to `SHOW` statements accompany the implementation of [`INFORMATION_SCHEMA`](/reference/sql/information-schema/overview.md) just like MySQL, they also accept a `WHERE` clause that provides more flexibility in specifying which rows to display. 

GreptimeDB supports some extensions for MySQL compatibility, it's good for tools like [Navicat for MySQL](https://www.navicat.com/en/products/navicat-for-mysql) or [dbeaver](https://dbeaver.io/) to connect GreptimeDB.

```sql
SHOW CHARACTER SET;
```

Output just like the `INFORMATION_SCHEMA.CHARACTER_SETS` table:

```text
+---------+---------------+-------------------+--------+
| Charset | Description   | Default collation | Maxlen |
+---------+---------------+-------------------+--------+
| utf8    | UTF-8 Unicode | utf8_bin          |      4 |
+---------+---------------+-------------------+--------+
```

`SHOW COLLATION` for `INFORMATION_SCHEMA.COLLATIONS` table.

```sql
SHOW INDEX FROM monitor;
```

To list all indexes in a table:

```text
+---------+------------+------------+--------------+-------------+-----------+-------------+----------+--------+------+------------+---------+---------------+---------+------------+
| Table   | Non_unique | Key_name   | Seq_in_index | Column_name | Collation | Cardinality | Sub_part | Packed | Null | Index_type | Comment | Index_comment | Visible | Expression |
+---------+------------+------------+--------------+-------------+-----------+-------------+----------+--------+------+------------+---------+---------------+---------+------------+
| monitor |          0 | PRIMARY    |            1 | host        | A         |        NULL |     NULL | NULL   | YES  | PRIMARY    |         |               | YES     | NULL       |
| monitor |          1 | TIME INDEX |            1 | ts          | A         |        NULL |     NULL | NULL   |      | TIME       |         |               | YES     | NULL       |
+---------+------------+------------+--------------+-------------+-----------+-------------+----------+--------+------+------------+---------+---------------+---------+------------+
```

Which is the extension of `INFORMATION_SCHEMA.STATISTICS`.

List all the columns in a table:

```sql
SHOW COLUMNS FROM monitor;
```

Output just like `INFORMATION_SCHEMA.COLUMNS`:

```text
+--------+--------------+------+------------+---------------------+-------+----------------------+
| Field  | Type         | Null | Key        | Default             | Extra | Greptime_type        |
+--------+--------------+------+------------+---------------------+-------+----------------------+
| cpu    | double       | YES  |            | 0                   |       | Float64              |
| host   | string       | YES  | PRI        | NULL                |       | String               |
| memory | double       | YES  |            | NULL                |       | Float64              |
| ts     | timestamp(3) | NO   | TIME INDEX | current_timestamp() |       | TimestampMillisecond |
+--------+--------------+------+------------+---------------------+-------+----------------------+
```

All these `SHOW` extensions accept `WHERE`:

```sql
SHOW COLUMNS FROM monitor WHERE Field = 'cpu';
```

```text
+-------+--------+------+------+---------+-------+---------------+
| Field | Type   | Null | Key  | Default | Extra | Greptime_type |
+-------+--------+------+------+---------+-------+---------------+
| cpu   | double | YES  |      | 0       |       | Float64       |
+-------+--------+------+------+---------+-------+---------------+
```

To list all regions in a table:
```sql
SHOW REGION FROM monitor;
```

```text
+----------------+---------------+------+--------+
| Table          | Region        | Peer | Leader |
+----------------+---------------+------+--------+
| monitor        | 4398046511104 |    0 | Yes    |
+----------------+---------------+------+--------+
```

It is the extension of `INFORMATION_SCHEMA.REGION_PEERS` and supports `WHERE` too.

The syntax is
```sql no-run
SHOW REGION FROM [table] [IN database] [WHERE where]
```

Other `SHOW` statements:
* `SHOW STATUS` returns an empty result for MySQL compatibility.
* `SHOW TABLE STATUS` is the extension of  `INFORMATION_SCHEMA.TABLES`.
