---
name: greptimedb-flow
description: Guide for creating GreptimeDB flow tasks — continuous aggregation that updates a sink table on the fly as data is ingested. Use when the user asks to build a materialized view, continuous aggregation, downsampling job, or rollup. Triggers on phrases like "create flow", "continuous aggregation", "连续聚合", "物化视图", "materialized view", "downsampling", "time window aggregation". Flow runs in batching mode; v1.4 removes the legacy streaming mode.
---

# GreptimeDB Flow Guide

Create GreptimeDB flow definition to do time window based aggregation on the fly
while data ingested into GreptimeDB. This is how GreptimeDB's continuous
aggregation engine works.

Flow is also known as:

1. Continuous aggregation
2. Materialized View
3. Downsampling or rollup tasks

## The workflow

To create GreptimeDB flow task, we should follow these phases:

### Phase 1. Learn and understand GreptimeDB Flow

First, we read GreptimeDB flow definitions and how it works from the
documentation.

There are doc pages available, use WebFetch to load and understand them:

1. Overview and quick example:
   https://docs.greptime.com/user-guide/flow-computation/overview/
2. Examples for continuous aggregation:
   https://docs.greptime.com/user-guide/flow-computation/continuous-aggregation/
3. SQL DDL for flow, sink table and related concepts:
   https://docs.greptime.com/user-guide/flow-computation/manage-flow/

### Phase 2. Create flow tasks

We should try to understand:

1. time window the user wants to use
2. aggregation fields and group-by rules

Create the flow and sink table DDL. Check these rules first:

- A SQL query without a time window expression, and every `TQL EVAL` query, needs
  `EVAL INTERVAL`; otherwise `CREATE FLOW` fails. Put it after `EXPIRE AFTER`
  and before `AS`. Each run executes the full query, so keep the interval long
  enough for the size of the source table, or add a time predicate.

  ```sql
  CREATE FLOW sensor_max
  SINK TO sensor_max_sink
  EVAL INTERVAL '1m'
  AS
  SELECT sensor_id, max(temperature) AS max_temp
  FROM temp_sensor_data
  GROUP BY sensor_id;
  ```

- The source table must keep its rows. Since v1.4, a source table with
  `'ttl' = 'instant'` is rejected.
- Before an upgrade to v1.4, recreate every flow that
  `SELECT flow_name, options FROM information_schema.flows` lists with
  `"flow_type":"streaming"`. These flows stop updating their sink tables after
  the upgrade. See
  https://docs.greptime.com/nightly/user-guide/deployments-administration/upgrade/v1-4/#migrate-streaming-flows.

**Strongly recommend providing an explicit `CREATE TABLE` for the sink
table** alongside `CREATE FLOW`. Flow will auto-create the sink table if it
does not exist, but manual creation keeps full control over:

- **Column order and type** — must line up with the SELECT in the flow query.
- **Time index** — `TIME INDEX` is typically the column produced by the time
  window function (e.g. `date_bin(...) AS time_window`).
- **`update_at` column** — an auto-created batching SQL sink gets an
  `update_at` column for the update time; a TQL sink follows the query output
  and gets none. A pre-created SQL sink either matches the query output width
  or adds one extra trailing timestamp column (such as `update_at`) for the
  update time.
- **No timestamp in the query output** — end the sink schema with
  `__ts_placeholder TIMESTAMP TIME INDEX`, optionally preceded by the update
  time column.
- **Primary key / tags** — use `PRIMARY KEY` to declare tag columns; together
  with the time index they form the unique key the Flow engine uses to
  insert or update rows.

Minimal example:

```sql
CREATE TABLE temp_sensor_data (
  sensor_id   INT,
  loc         STRING,
  temperature DOUBLE,
  ts          TIMESTAMP TIME INDEX,
  PRIMARY KEY(sensor_id, loc)
);

CREATE TABLE temp_alerts (
  sensor_id INT,
  loc       STRING,
  max_temp  DOUBLE,
  time_window TIMESTAMP TIME INDEX,
  update_at TIMESTAMP,
  PRIMARY KEY(sensor_id, loc)
);

CREATE FLOW temp_monitoring
SINK TO temp_alerts
AS
SELECT
  sensor_id,
  loc,
  max(temperature)                           AS max_temp,
  date_bin('10 seconds'::INTERVAL, ts)       AS time_window
FROM temp_sensor_data
GROUP BY sensor_id, loc, time_window
HAVING max_temp > 100;
```

Use `CREATE OR REPLACE FLOW` to update an existing flow (only the flow
definition is replaced; source and sink tables are untouched). Use
`CREATE FLOW IF NOT EXISTS` for idempotent creation. The two clauses
cannot be combined — pick one based on intent.

### Phase 3. Limit recomputation window with `EXPIRE AFTER`

For any stateful aggregation (GROUP BY, windowed aggregates), decide how far
back in time the flow engine should still update results when new data
arrives.

```sql
CREATE FLOW IF NOT EXISTS my_flow
SINK TO my_sink_table
EXPIRE AFTER '1 hour'::INTERVAL
AS
SELECT ...;
```

`EXPIRE AFTER` is a boundary: rows whose time index is older than the given
interval are considered out of scope — the time windows they fall into are
no longer updated even if late data arrives. It is a performance knob that
keeps the flow running without putting too much pressure on the frontend,
not an in-memory state limiter. It applies only to queries with a time window
expression; a query that runs with `EVAL INTERVAL` and has no time window still
reads the full source table.

Important caveats:

- It does **not** delete data from the source or the sink table. Use the
  table `TTL` option if you also want physical data expiration.
- Without `EXPIRE AFTER`, every historical row remains eligible for
  recomputation whenever new data arrives; for high-volume source tables
  this creates significant load on the frontend.
- Set it to a window comfortably larger than the largest time window used in
  the query, plus any tolerable lateness.

### Phase 4. Verify the tasks

If greptimedb-mcp-server is available, we can use its `execute_sql` tools to
execute the DDL. Try to generate some sample data, insert into source table,
run `ADMIN FLUSH_FLOW('<flow_name>')` to process it immediately,
then verify the sink table via SQL SELECT statements. `SHOW FLOW STATUS` shows
the last execution time. We can use MySQL style
SELECT statements on GreptimeDB for most cases. `execute_sql` is read-only
unless the server was started with `--allow-write true` (or
`GREPTIMEDB_ALLOW_WRITE=true`); otherwise give the DDL and `INSERT` statements
to the user, or run them through a MySQL/PostgreSQL client.

## Reference

1. Aggregation functions of Flow:
   https://docs.greptime.com/user-guide/flow-computation/expressions/
2. A full list of aggregation functions:
   https://docs.greptime.com/reference/sql/functions/df-functions/#aggregate-functions
