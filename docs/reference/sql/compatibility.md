---
keywords: [SQL compatibility, ANSI SQL, MySQL, PostgreSQL, joins, CTE, window functions, upsert, migration]
description: Lists the SQL that GreptimeDB supports, how each client protocol handles identifiers, and what to use in place of UPDATE, transactions, and other OLTP statements.
---

# SQL Compatibility

GreptimeDB runs standard SQL queries over the [MySQL](/user-guide/protocols/mysql.md) and [PostgreSQL](/user-guide/protocols/postgresql.md) protocols and the [HTTP API](/user-guide/protocols/http.md), and extends SQL for time-series data. Existing MySQL and PostgreSQL clients, drivers, and BI tools connect to it directly.

## Supported SQL

| Area | Supported |
| --- | --- |
| [Joins](./join.md) | `INNER`, `LEFT`, `RIGHT`, `FULL`, `CROSS`, `LEFT SEMI`, and `LEFT ANTI`; `LATERAL` with `INNER` and `LEFT` |
| Subqueries | `IN`, `EXISTS`, scalar, and correlated subqueries |
| [CTEs](./with.md) | `WITH` and `WITH RECURSIVE` |
| [Window functions](./functions/df-functions.md#window-functions) | Ranking, offset, and aggregate functions with `OVER`, window frames, and `QUALIFY` |
| Aggregation | `GROUP BY`, `HAVING`, `DISTINCT`, and [aggregate functions](./functions/df-functions.md#aggregate-functions). `FILTER (WHERE ...)` is available over PostgreSQL and HTTP; `ROLLUP` and `GROUPING SETS` over PostgreSQL |
| Set operations | `UNION`, `INTERSECT`, and `EXCEPT` |
| [Views](/user-guide/query-data/view.md) | `CREATE VIEW` and `DROP VIEW` |
| Writes | `INSERT`, `INSERT ... SELECT`, [`REPLACE`](./replace.md), [`DELETE`](./delete.md), and [`TRUNCATE`](./truncate.md) |
| Table definition | `PRIMARY KEY`, `NOT NULL`, `DEFAULT`, [column indexes](/user-guide/manage-data/data-index.md), and [`ALTER TABLE`](./alter.md) |

GreptimeDB adds the following to SQL:

- [`TIME INDEX`](./create.md#create-table) marks the timestamp column of a table.
- [`RANGE ... ALIGN`](./range.md) aggregates over time windows.
- [`TQL`](./tql.md) runs PromQL in SQL, including inside a CTE that you can join with other tables.
- [`PARTITION ON COLUMNS`](/user-guide/deployments-administration/manage-data/table-sharding.md) distributes a table across a cluster.
- [`CREATE FLOW`](/user-guide/flow-computation/overview.md) maintains continuous aggregations.

## Identifiers

Unquoted identifiers are converted to lowercase. Quote names that contain uppercase letters or special characters, or that are reserved words:

| Connection | Quote identifiers with |
| --- | --- |
| MySQL protocol | Backticks: `` `userName` `` |
| PostgreSQL protocol | Double quotes: `"userName"` |
| HTTP API | Backticks or double quotes |

Write string values in single quotes on every connection.

## Migrate statements from MySQL or PostgreSQL

| Instead of | Use |
| --- | --- |
| `CREATE TABLE` without a time column | Add a timestamp column with `TIME INDEX`. Every `INSERT` supplies its value unless the column has a default. |
| `CREATE TABLE ... AS SELECT` | [`CREATE TABLE`](./create.md) with a `TIME INDEX`, then `INSERT ... SELECT`. |
| `UPDATE`, `MERGE`, or `INSERT ... ON CONFLICT DO UPDATE` | `INSERT` with the same primary key and timestamp. The new row replaces the old one, or updates only its non-null fields with [`merge_mode='last_non_null'`](./create.md#create-a-table-with-merge-mode). |
| `INSERT ... ON CONFLICT DO NOTHING` or `INSERT IGNORE` | `INSERT ... SELECT` from a staging table with `WHERE NOT EXISTS`, to copy only the rows that the target table does not have. Run one such statement at a time. |
| `UNIQUE` | `PRIMARY KEY` plus `TIME INDEX`, which together identify a row. Set [`append_mode='true'`](./create.md#create-an-append-only-table) to keep every row. |
| `CREATE INDEX` | [Index options](/user-guide/manage-data/data-index.md) in `CREATE TABLE`, or `ALTER TABLE ... MODIFY COLUMN ... SET ... INDEX`. |
| `CREATE MATERIALIZED VIEW` | [`CREATE FLOW`](/user-guide/flow-computation/overview.md), which keeps the result up to date as data arrives. |
| `FOREIGN KEY` and `CHECK` | Validate in the application, and join on shared columns at query time. |
| Multi-statement transactions | Keep rows that must commit together in your OLTP database. Each statement takes effect when it runs. `BEGIN` and `COMMIT` are accepted so that MySQL and PostgreSQL drivers work, and `ROLLBACK` leaves completed writes in place. |
| `LIMIT`, `OFFSET`, or `HAVING` in a correlated `LATERAL` subquery | `row_number()` to select the top rows of each group, and a filter on the join instead of `HAVING`: in the `ON` condition for `LEFT JOIN`, or in `WHERE` for `INNER JOIN`. |
