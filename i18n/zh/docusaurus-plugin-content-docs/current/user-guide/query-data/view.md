---
keywords: [视图, SQL 视图, 创建视图, 更新视图, 删除视图, 显示视图定义, 列出视图]
description: 介绍了视图的定义、使用示例、更新、显示定义、列出视图和删除视图的方法。
---

<AnchorAlias id="view" />

# 视图

在 SQL 中，视图（View）是基于 SQL 语句的结果集的虚拟表。
它包含与真实的表一样的行和列。
每次查询视图时，都会运行该视图的查询。

在以下情况下，我们可以使用视图：
* 简化复杂查询，避免每次查询都重复编写和发送复杂语句。
* 配合能够只授权视图、不授权底表的权限模型，把用户限制在部分列和行的范围内。

:::note
视图本身不是权限模型。[静态用户 provider](/user-guide/deployments-administration/authentication/static.md) 按用户授予权限而非按对象，单靠视图无法起到隔离作用。GreptimeDB 企业版的 [ACL 按查询中出现的对象名匹配](/enterprise/user.md#访问控制列表-acl)，因此可以只授权视图而不授权它读取的表，把用户限制在视图选出的列和行之内。
:::

可以使用 `CREATE VIEW` 语句创建视图。

## 视图示例

本节的示例使用[样例数据](/getting-started/sample-data.md)。加载数据并连接 `sample` 数据库后即可执行。

```sql
CREATE VIEW payment_errors AS
  SELECT ts, message, duration_ms, trace_id
  FROM logs
  WHERE service = 'payment' AND level = 'ERROR';
```

每次查询 `payment_errors` 视图时，都会执行 `AS` 之后的语句：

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

用 `WHERE` 过滤视图：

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

视图可以关联多张表和其他视图。下面的视图关联了 trace 和支付错误：

```sql
CREATE VIEW failed_checkouts AS
  SELECT t.timestamp AS ts, t.trace_id, t.duration_nano / 1000000 AS checkout_ms, e.message
  FROM opentelemetry_traces t
  JOIN payment_errors e ON t.trace_id = e.trace_id
  WHERE t.span_name = 'POST /checkout';
```

像查询单张表一样查询这个视图：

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

## 更新视图

使用 `CREATE OR REPLACE VIEW` 修改视图。视图不存在时会创建：

```sql
CREATE OR REPLACE VIEW payment_errors AS
  SELECT ts, message, duration_ms, status, trace_id
  FROM logs
  WHERE service = 'payment' AND level = 'ERROR';
```

## 显示视图定义

`SHOW CREATE VIEW` 返回创建视图的语句。

```sql
SHOW CREATE VIEW payment_errors;
```

## 列出视图

`SHOW VIEWS` 列出数据库中的视图：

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

与 `SHOW TABLES` 一样，支持 `LIKE` 和 `WHERE`：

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

## 删除视图

使用 `DROP VIEW` 删除视图：

```sql
DROP VIEW failed_checkouts;

DROP VIEW payment_errors;
```

视图不存在时，`DROP VIEW IF EXISTS` 也会执行成功：

```sql
DROP VIEW IF EXISTS payment_errors;
```
