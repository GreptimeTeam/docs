---
keywords: [ANSI SQL, SQL compatibility, SQL extensions, table creation, data insertion]
description: Describes how GreptimeDB implements ANSI SQL and extends it for time-series data, covering table creation, inserts, updates, queries, and deletions.
---

# ANSI Compatibility

GreptimeDB implements the ANSI SQL statements used to define, write, and query tables, and extends them for time-series and observability data. The following list describes the extensions and the points where the behavior differs from ANSI SQL:

1. Create a table:
   * Supports the unique `TIME INDEX` constraint. Please refer to the [Data Model](/user-guide/concepts/data-model.md) and the [CREATE](./create.md) table creation syntax for details.
   * `PRIMARY KEY` and `TIME INDEX` are the table constraints. A primary key identifies a time series, so rows with the same key and different timestamps are separate rows.
   * GreptimeDB is a native distributed database, so the table creation syntax for distributed tables supports partitioning rules. Please also refer to the [CREATE](./create.md).
2. Insert data: Consistent with ANSI SQL syntax, but requires the `TIME INDEX` column value (or default value) to be provided.
3. Update data: Use `INSERT` instead of `UPDATE`. A row with the same primary key and `TIME INDEX` values as an existing row overwrites that row.
   * Since 0.8, GreptimeDB supports [append mode](/reference/sql/create.md#create-an-append-only-table) that creates an append-only table with `append_mode='true'` option which keeps duplicate rows.
   * GreptimeDB supports [merge mode](/reference/sql/create.md#create-a-table-with-merge-mode) that creates a table with `merge_mode='last_non_null'` option which allow updating a field partially.
4. Query data: Query syntax follows ANSI SQL, including joins, subqueries, CTEs, and window functions.
   * Since v0.9.0, begins to support [VIEW](/user-guide/query-data/view.md).
   * TQL syntax extension: Supports executing PromQL in SQL via TQL subcommands. Please refer to the [TQL](./tql.md) section for details.
   * [Range Query](/reference/sql/range.md) to query and aggregate data within a range of time.
5. Delete data: Deletion syntax is basically consistent with ANSI SQL.
6. Others:
   * Identifiers such as table names and column names have constraints similar to ANSI SQL, are case sensitive, and require double quotes when encountering special characters or uppercase letters.
   * GreptimeDB has optimized identifier rules for different dialects. For example, when you connect with a MySQL or PostgreSQL client, you can use identifier rules specific to that SQL dialect, such as using backticks `` ` `` for MySQL and standard double quotes `"` for PostgreSQL.
