---
keywords: [SQL DELETE, SQL data removal, SQL syntax, SQL examples, SQL conditional deletion]
description: Details the SQL DELETE statement for removing rows from a table based on a specified condition, including syntax and examples.
---

# DELETE

`DELETE` is used to remove rows from a table.

## Syntax

```sql no-run
DELETE FROM [db.]table WHERE expr
```

It removes rows from the table `[db.]table` that satisfies the expression `expr` after `WHERE`. The removed rows are marked immediately and can't be retrieved by all subsequent queries.

Tables created with `append_mode = 'true'` reject `DELETE`. To remove old data from them, set a [TTL policy](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies). To remove all rows, use [`TRUNCATE TABLE`](/reference/sql/truncate.md).

## Example

For example, there is a table with the primary key `host`:

```sql
CREATE TABLE monitor ( host STRING, ts TIMESTAMP, cpu DOUBLE DEFAULT 0, memory DOUBLE, TIME INDEX (ts), PRIMARY KEY(host)) ;
```

To delete a row from it by primary key `host` and timestamp index `ts`:

```sql
DELETE FROM monitor WHERE host = 'host1' and ts = 1655276557000;
```
