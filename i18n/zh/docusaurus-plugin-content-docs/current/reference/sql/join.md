---
keywords: [SQL JOIN 子句, 表连接, INNER JOIN, LEFT JOIN, RIGHT JOIN, FULL OUTER JOIN, SQL 示例]
description: JOIN 用于组合两个或多个表中基于相关列的行，支持 INNER JOIN、LEFT JOIN、RIGHT JOIN 和 FULL OUTER JOIN。
---

# JOIN

`JOIN` 用于组合两个或多个表中基于相关列的行。
它允许你从多个表中提取数据，并将其呈现为单个结果集。

JOIN 语法有以下类型：

- INNER JOIN：仅返回两个表中具有匹配值的行。
- LEFT JOIN：返回左表中的所有行和右表中的匹配行。
- RIGHT JOIN：返回右表中的所有行和左表中的匹配行。
- FULL OUTER JOIN：返回两个表中的所有行。
- CROSS JOIN：返回两个表中行的所有组合。
- LEFT SEMI JOIN：返回左表中在右表有匹配的行。
- LEFT ANTI JOIN：返回左表中在右表没有匹配的行。

## 示例

假设有以下两张表：`system_metrics` 保存各主机的指标，`idc_info` 保存各数据中心所在的城市：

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

返回每台主机及其数据中心所在的城市。`idc_e` 没有匹配的行，因此不在结果中：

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

返回 `system_metrics` 的所有行，`idc_e` 对应的 `city` 为 `NULL`：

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

返回 `idc_info` 的所有行。`idc_c` 没有指标数据，对应的 `host` 为 `NULL`：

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

返回两张表的所有行：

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

### LEFT SEMI JOIN 和 LEFT ANTI JOIN

使用 `LEFT ANTI JOIN` 查找没有指标数据的数据中心。`LEFT SEMI JOIN` 则返回有指标数据的数据中心：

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
