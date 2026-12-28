---
keywords: [query guard, ban drop table, ban drop database, ban truncate table, ban delete, ban drop column, data protection, security, configuration]
description: Guide to configuring the Query Guard plugin in GreptimeDB Enterprise to ban destructive operations such as DROP TABLE, DROP DATABASE, TRUNCATE TABLE, DELETE, and ALTER TABLE DROP COLUMN for all users and disallow cross-catalog queries.
---

# Query Guard

Query Guard is a GreptimeDB Enterprise plugin that rejects potentially dangerous
statements before they are executed.
It provides the following protections:

- **Ban `DROP TABLE`**: reject all `DROP TABLE` statements.
- **Ban `DROP DATABASE`**: reject all `DROP DATABASE` statements.
- **Ban `TRUNCATE TABLE`**: reject all `TRUNCATE TABLE` statements.
- **Ban `DELETE`**: reject all `DELETE` statements and gRPC delete requests.
- **Ban `ALTER TABLE DROP COLUMN`**: reject `ALTER TABLE ... DROP COLUMN`
  statements and the equivalent gRPC requests, while allowing other
  `ALTER TABLE` operations such as `ADD COLUMN`.
- **Reject `COPY` statements**: reject all `COPY` statements.
- **Disallow cross-catalog access**: reject queries that reference tables across
  different catalogs, and gRPC requests that change or write to tables in a
  different catalog.

## Overview

The bans apply to **every user, including administrators**. No one can run a banned
operation through a configured frontend until the configuration is changed and the
frontend is restarted.

They cover MySQL, PostgreSQL, HTTP, and gRPC. A banned SQL statement fails with a
`NotSupported` error. The `DELETE` ban also covers prepared `DELETE` statements
and `EXPLAIN ANALYZE` of a `DELETE` statement.

TTL-based data expiration and automatic cleanup are **not** affected.

## Configuration

Query Guard is provided as a plugin in GreptimeDB. To enable and configure it, add
the following TOML to your GreptimeDB config file:

```toml
[[plugins]]
# Add the query guard plugin to your GreptimeDB.
[plugins.query_guard]
# Whether to enable the query guard plugin, defaults to false.
enable = true
# Operations to ban for all users. The list is empty by default.
banned_ops = ["drop_table", "drop_database", "truncate_table", "delete", "drop_column"]
```

The supported operation names are `drop_table`, `drop_database`,
`truncate_table`, `delete`, and `drop_column`. To ban only a subset of these
operations, include only their names in `banned_ops`.

The former `ban_drop_table`, `ban_drop_database`, and `ban_truncate_table` options
are no longer supported. Using any of them causes configuration parsing to fail.

The plugin works in both standalone mode and distributed mode. In distributed mode,
it takes effect on the frontend where it is configured.

## Caveats

- **Every frontend must carry the configuration.** In a deployment with multiple
  frontends, you must add the plugin configuration to every frontend's config file;
  frontends without the configuration will still execute operations listed in
  `banned_ops`.
- **Operation bans must be configured separately.** Turning on `query_guard`
  automatically rejects `COPY` statements and cross-catalog access. To ban
  the supported operations, add them to `banned_ops`, which is empty by default.
- Restart the frontend after you change the configuration.
