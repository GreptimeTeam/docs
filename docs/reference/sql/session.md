---
keywords: [SQL session, SET variable, USE database, KILL query, cursor, time zone, query timeout, search_path]
description: Describes the SQL statements that control a session in GreptimeDB, including SET, USE, KILL, and cursors, with the supported session variables and examples.
---

# Session Statements

These statements control the current MySQL or PostgreSQL connection and the queries that run on the server.

## SET

`SET` changes a session variable. The value stays in effect until the connection closes.

```sql no-run
SET <variable> = <value>
```

For example, set the time zone of the session:

```sql
SET time_zone = '+08:00';
```

GreptimeDB supports the following variables:

| Variable | Protocol | Description |
| --- | --- | --- |
| `time_zone`, `timezone` | MySQL, PostgreSQL | Time zone for parsing and displaying timestamps, such as `'+08:00'` or `'Asia/Shanghai'`. See the time zone sections for [MySQL](/user-guide/protocols/mysql.md#time-zone) and [PostgreSQL](/user-guide/protocols/postgresql.md#time-zone). |
| `max_execution_time` | MySQL | [Query timeout](/user-guide/protocols/mysql.md#query-timeout) in milliseconds. |
| `statement_timeout` | PostgreSQL | [Statement timeout](/user-guide/protocols/postgresql.md#statement-timeout) in milliseconds, or a string with a unit such as `'5s'`. |
| `search_path` | PostgreSQL | Current database. If the list contains several names, GreptimeDB uses the first database that exists. |
| `bytea_output` | PostgreSQL | Output format of `BINARY` values: `hex` or `escape`. |
| `datestyle` | PostgreSQL | Output format of dates and timestamps, such as `'ISO, DMY'`. |
| `intervalstyle` | PostgreSQL | Output format of intervals, such as `'iso_8601'`. |
| `read_preference` | MySQL, PostgreSQL | Replica that serves the queries of the session. See [Query Read Replicas](/enterprise/read-replicas/query-read-replicas.md). |
| `skip_wal` | MySQL, PostgreSQL | Whether the `INSERT` statements of the session skip the WAL: `true` or `false`. Unflushed data written without the WAL is lost if the process restarts. See [Disable WAL for the current session](/user-guide/ingest-data/for-iot/sql.md#disable-wal-for-the-current-session). |
| `query.*` | MySQL, PostgreSQL | Query options. See [SHOW VARIABLES](./show.md#show-variables). |
| `datafusion.explain.show_statistics` | MySQL, PostgreSQL | Show planner statistics in the physical plan of [EXPLAIN](./explain.md#compare-estimated-and-actual-rows). Defaults to `false`. |

Setting an unsupported variable has no effect and returns a warning. In the MySQL protocol, run `SHOW WARNINGS` on the same connection to read it.

## USE

`USE` changes the current database of the session:

```sql
USE information_schema;
```

`SELECT database()` returns the current database.

## KILL

`KILL` cancels a running query by its process ID. Query [`INFORMATION_SCHEMA.PROCESS_LIST`](./information-schema/process-list.md) or run [`SHOW PROCESSLIST`](./show.md#show-processlist) to find the ID:

```sql no-run
KILL '192.168.50.24:4001/5';
```

`KILL QUERY <connection_id>` cancels the query that is running on a MySQL connection. `SELECT connection_id()` returns the ID of the current connection. Each Frontend assigns its own connection IDs, so run this form on the Frontend that owns the connection. If you connect through a load balancer, use `KILL` with the full process ID, because the same number can belong to another query on a different Frontend.

```sql no-run
KILL QUERY 9;
```

The client of a canceled query receives an error. The message is `Query has been cancelled` if the query is canceled before it returns a result stream, for example during `INSERT ... SELECT`, and `Stream has been cancelled` if it is canceled while the stream is being read.

## Cursors

A cursor reads a query result in batches. Run all cursor statements on the same connection.

For example, create a table with three rows:

```sql
CREATE TABLE cpu_usage (
  host STRING PRIMARY KEY,
  cpu DOUBLE,
  ts TIMESTAMP TIME INDEX
);

INSERT INTO cpu_usage VALUES ('h1', 1, 1000), ('h2', 2, 1000), ('h3', 3, 1000);
```

`DECLARE` creates the cursor, each `FETCH` returns up to the given number of rows, and `CLOSE` releases the cursor:

```sql only=mysql,postgres
DECLARE c CURSOR FOR SELECT host, cpu FROM cpu_usage ORDER BY host;
FETCH 2 FROM c;
FETCH 2 FROM c;
CLOSE c;
```

```text
+------+------+
| host | cpu  |
+------+------+
| h1   |    1 |
| h2   |    2 |
+------+------+
+------+------+
| host | cpu  |
+------+------+
| h3   |    3 |
+------+------+
```

When no rows are left, `FETCH` returns an empty result.
