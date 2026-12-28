---
keywords: [SQL JOIN, INNER JOIN, LEFT JOIN, RIGHT JOIN, FULL OUTER JOIN, SQL examples, SQL syntax]
description: Explains the usage of SQL JOIN clauses to combine rows from multiple tables based on related columns, including INNER JOIN, LEFT JOIN, RIGHT JOIN, and FULL OUTER JOIN, with examples.
---

# JOIN

`JOIN` is used to combine rows from two or more tables based on a related column between them.
It allows you to extract data from multiple tables and present it as a single result set.

There are several types of JOIN clauses:

- INNER JOIN: Returns only the rows that have matching values in both tables.
- LEFT JOIN: Returns all the rows from the left table and the matching rows from the right table.
- RIGHT JOIN: Returns all the rows from the right table and the matching rows from the left table.
- FULL OUTER JOIN: Returns all the rows from both tables.
- CROSS JOIN: Returns every combination of rows from the two tables.
- LEFT SEMI JOIN: Returns the rows from the left table that have a match in the right table.
- LEFT ANTI JOIN: Returns the rows from the left table that have no match in the right table.

## Examples

Consider the following two tables. `system_metrics` contains the metrics of each host, and `idc_info` contains the location of each data center:

```text
+-------+-------+----------+
| host  | idc   | cpu_util |
+-------+-------+----------+
| host1 | idc_a |     11.8 |
| host1 | idc_b |       50 |
| host1 | idc_e |     NULL |
| host2 | idc_a |     80.1 |
+-------+-------+----------+
```

```text
+--------+----------+
| idc_id | city     |
+--------+----------+
| idc_a  | Beijing  |
| idc_b  | Shanghai |
| idc_c  | Hangzhou |
+--------+----------+
```

### INNER JOIN

Returns each host with the city of its data center. `idc_e` has no match and is excluded:

```sql
SELECT a.host, a.idc, b.city
FROM system_metrics a
INNER JOIN idc_info b
ON a.idc = b.idc_id
ORDER BY a.host, a.idc;
```

```text
+-------+-------+----------+
| host  | idc   | city     |
+-------+-------+----------+
| host1 | idc_a | Beijing  |
| host1 | idc_b | Shanghai |
| host2 | idc_a | Beijing  |
+-------+-------+----------+
```

### LEFT JOIN

Returns every row of `system_metrics`. `city` is `NULL` for `idc_e`:

```sql
SELECT a.host, a.idc, b.city
FROM system_metrics a
LEFT JOIN idc_info b
ON a.idc = b.idc_id
ORDER BY a.host, a.idc;
```

```text
+-------+-------+----------+
| host  | idc   | city     |
+-------+-------+----------+
| host1 | idc_a | Beijing  |
| host1 | idc_b | Shanghai |
| host1 | idc_e | NULL     |
| host2 | idc_a | Beijing  |
+-------+-------+----------+
```

### RIGHT JOIN

Returns every row of `idc_info`. `host` is `NULL` for `idc_c`, which has no metrics:

```sql
SELECT a.host, b.idc_id, b.city
FROM system_metrics a
RIGHT JOIN idc_info b
ON a.idc = b.idc_id
ORDER BY b.idc_id, a.host;
```

```text
+-------+--------+----------+
| host  | idc_id | city     |
+-------+--------+----------+
| host1 | idc_a  | Beijing  |
| host2 | idc_a  | Beijing  |
| host1 | idc_b  | Shanghai |
| NULL  | idc_c  | Hangzhou |
+-------+--------+----------+
```

### FULL OUTER JOIN

Returns every row of both tables:

```sql
SELECT a.host, a.idc, b.city
FROM system_metrics a
FULL OUTER JOIN idc_info b
ON a.idc = b.idc_id
ORDER BY a.host, a.idc;
```

```text
+-------+-------+----------+
| host  | idc   | city     |
+-------+-------+----------+
| host1 | idc_a | Beijing  |
| host1 | idc_b | Shanghai |
| host1 | idc_e | NULL     |
| host2 | idc_a | Beijing  |
| NULL  | NULL  | Hangzhou |
+-------+-------+----------+
```

### LEFT SEMI JOIN and LEFT ANTI JOIN

Use `LEFT ANTI JOIN` to find the data centers without metrics. `LEFT SEMI JOIN` returns the data centers with metrics:

```sql
SELECT b.idc_id, b.city
FROM idc_info b
LEFT ANTI JOIN system_metrics a
ON a.idc = b.idc_id;
```

```text
+--------+----------+
| idc_id | city     |
+--------+----------+
| idc_c  | Hangzhou |
+--------+----------+
```
