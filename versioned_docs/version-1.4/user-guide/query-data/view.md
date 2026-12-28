---
keywords: [SQL views, create view, query view, update view, manage views, data security, complex queries]
description: Explanation of SQL views in GreptimeDB, including how to create, query, update, and manage views for simplifying complex queries, and how a view can confine a user to a subset of columns and rows when paired with a permission model that supports it.
---

# View

In SQL, a view is a virtual table based on the result set of an SQL statement.
It contains rows and columns just like a real table.
The query of a view is run every time the view is referenced in a query.

In the following situations, you can use views:

* Simplifying complex queries, avoiding the need to repeatedly write and send complex statements for every query.
* Restricting a user to a subset of columns and rows, when combined with a permission model that can grant the view without granting its base tables.

:::note
A view is not a permission model on its own. The [static user provider](/user-guide/deployments-administration/authentication/static.md) grants privileges per user rather than per object, so a view alone isolates nothing there. GreptimeDB Enterprise [matches its ACLs against the object names that appear in the query](/enterprise/user.md#access-control-lists-acls), which makes it possible to grant a view without granting the tables it reads, confining the user to the columns and rows the view selects.
:::

A view is created with the `CREATE VIEW` statement.

## View examples

The examples use the [sample data](/getting-started/sample-data.md). Load the data and connect to the `sample` database to run them.

```sql
CREATE VIEW payment_errors AS
  SELECT ts, message, duration_ms, trace_id
  FROM logs
  WHERE service = 'payment' AND level = 'ERROR';
```

The view `payment_errors` runs the statement after `AS` each time you query it:

```sql
SELECT ts, message, duration_ms FROM payment_errors ORDER BY ts LIMIT 3;
```

```text
+-------------------------+-------------------------------------------------+-------------+
| ts                      | message                                         | duration_ms |
+-------------------------+-------------------------------------------------+-------------+
| 2026-12-01 00:20:00.805 | payment error: provider timeout order_id=795262 |        3091 |
| 2026-12-01 00:20:01.525 | payment error: provider timeout order_id=302616 |        3005 |
| 2026-12-01 00:20:02.245 | payment error: provider timeout order_id=985676 |        3079 |
+-------------------------+-------------------------------------------------+-------------+
```

Filter a view with `WHERE`:

```sql
SELECT count(*) FROM payment_errors WHERE duration_ms > 3150;
```

```text
+----------+
| count(*) |
+----------+
|       73 |
+----------+
```

A view can join tables and other views. This one combines traces with the payment errors:

```sql
CREATE VIEW failed_checkouts AS
  SELECT t.timestamp AS ts, t.trace_id, t.duration_nano / 1000000 AS checkout_ms, e.message
  FROM opentelemetry_traces t
  JOIN payment_errors e ON t.trace_id = e.trace_id
  WHERE t.span_name = 'POST /checkout';
```

Query it like a single table:

```sql
SELECT ts, checkout_ms, message
FROM failed_checkouts
ORDER BY checkout_ms DESC, ts
LIMIT 3;
```

```text
+-------------------------+-------------+-------------------------------------------------+
| ts                      | checkout_ms | message                                         |
+-------------------------+-------------+-------------------------------------------------+
| 2026-12-01 00:26:39.360 |        3263 | payment error: provider timeout order_id=770192 |
| 2026-12-01 00:27:16.080 |        3259 | payment error: provider timeout order_id=502264 |
| 2026-12-01 00:26:12.320 |        3252 | payment error: provider timeout order_id=994241 |
+-------------------------+-------------+-------------------------------------------------+
```

## Update View

Use `CREATE OR REPLACE VIEW` to change a view. If the view does not exist, it is created:

```sql
CREATE OR REPLACE VIEW payment_errors AS
  SELECT ts, message, duration_ms, status, trace_id
  FROM logs
  WHERE service = 'payment' AND level = 'ERROR';
```

## Shows the view definition

`SHOW CREATE VIEW` returns the statement that created the view.

```sql
SHOW CREATE VIEW payment_errors;
```

## List Views

`SHOW VIEWS` lists the views in the database:

```sql
SHOW VIEWS;
```

```text
+------------------+
| Views            |
+------------------+
| failed_checkouts |
| payment_errors   |
+------------------+
```

Like `SHOW TABLES`, it supports `LIKE` and `WHERE`:

```sql
SHOW VIEWS LIKE 'payment%';
```

```text
+----------------+
| Views          |
+----------------+
| payment_errors |
+----------------+
```

```sql
SHOW VIEWS WHERE Views = 'failed_checkouts';
```

```text
+------------------+
| Views            |
+------------------+
| failed_checkouts |
+------------------+
```

## Drop View

Use `DROP VIEW` to remove a view:

```sql
DROP VIEW failed_checkouts;

DROP VIEW payment_errors;
```

`DROP VIEW IF EXISTS` succeeds even if the view does not exist:

```sql
DROP VIEW IF EXISTS payment_errors;
```
