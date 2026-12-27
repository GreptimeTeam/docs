---
keywords: [SQL LIMIT 子句, 查询行数限制, SQL 性能优化, 数据库查询优化, SQL 示例]
description: 介绍了 `LIMIT` 子句的用法，通过示例展示了如何限制查询返回的行数。
---

# LIMIT

`LIMIT` 用于设置查询返回的最大行数。在大型结果集上，它可以减少需要处理和返回的数据量，从而提高查询性能。

## Syntax

`LIMIT` 的基本语法如下：

```sql no-run
SELECT column1, column2, ...
FROM table_name
LIMIT number_of_rows;
```

`number_of_rows` 必须是非负整数。负数会产生查询规划错误。

## 示例

假如我们有一个名为 `system_metrics` 的表：

```text
+-------+-------+----------+-------------+-----------+---------------------+
| host  | idc   | cpu_util | memory_util | disk_util | ts                  |
+-------+-------+----------+-------------+-----------+---------------------+
| host1 | idc_a |     11.8 |        10.3 |      10.3 | 2022-11-03 03:39:57 |
| host1 | idc_b |       50 |        66.7 |      40.6 | 2022-11-03 03:39:57 |
| host1 | idc_c |     50.1 |        66.8 |      40.8 | 2022-11-03 03:39:57 |
| host1 | idc_e |     NULL |        66.7 |      40.6 | 2022-11-03 03:39:57 |
| host2 | idc_a |     80.1 |        70.3 |        90 | 2022-11-03 03:39:57 |
+-------+-------+----------+-------------+-----------+---------------------+
```

使用 `LIMIT` 获取 `memory_util` 列中的前 3 个值：

```sql
SELECT host, idc, memory_util
FROM system_metrics
ORDER BY memory_util DESC
LIMIT 3;
```

结果为：

```text
+-------+-------+-------------+
| host  | idc   | memory_util |
+-------+-------+-------------+
| host2 | idc_a |        70.3 |
| host1 | idc_c |        66.8 |
| host1 | idc_b |        66.7 |
+-------+-------+-------------+
```

`LIMIT m OFFSET n` 跳过前 n 行，返回随后的 m 行。

```sql
SELECT host, idc, memory_util
FROM system_metrics
ORDER BY memory_util DESC
LIMIT 2 OFFSET 1;
```

使用 MySQL 协议时，也可以写成 `LIMIT n, m`：

```sql only=mysql
SELECT host, idc, memory_util
FROM system_metrics
ORDER BY memory_util DESC
LIMIT 1, 2;
```

结果如下：

```text
+-------+-------+-------------+
| host  | idc   | memory_util |
+-------+-------+-------------+
| host1 | idc_c |        66.8 |
| host1 | idc_b |        66.7 |
+-------+-------+-------------+
```
