---
keywords: [SQL 兼容性, ANSI SQL, MySQL, PostgreSQL, JOIN, CTE, 窗口函数, upsert, 迁移]
description: 列出 GreptimeDB 支持的 SQL、各客户端协议的标识符规则，以及 UPDATE、事务等 OLTP 语句的替代写法。
---

# SQL 兼容性

GreptimeDB 支持通过 [MySQL](/user-guide/protocols/mysql.md) 协议、[PostgreSQL](/user-guide/protocols/postgresql.md) 协议和 [HTTP API](/user-guide/protocols/http.md) 执行标准 SQL 查询，并针对时序数据扩展了 SQL。现有的 MySQL 和 PostgreSQL 客户端、驱动和 BI 工具可以直接连接。

## 支持的 SQL

| 类别 | 支持的语法 |
| --- | --- |
| [JOIN](./join.md) | `INNER`、`LEFT`、`RIGHT`、`FULL`、`CROSS`、`LEFT SEMI`、`LEFT ANTI`；`INNER` 和 `LEFT` 支持 `LATERAL` |
| 子查询 | `IN`、`EXISTS`、标量子查询和关联子查询 |
| [CTE](./with.md) | `WITH` 和 `WITH RECURSIVE` |
| [窗口函数](./functions/df-functions.md#window-functions) | 排名、偏移和聚合函数，支持 `OVER`、窗口帧和 `QUALIFY` |
| 聚合 | `GROUP BY`、`HAVING`、`DISTINCT` 和[聚合函数](./functions/df-functions.md#aggregate-functions)。PostgreSQL 协议和 HTTP API 支持 `FILTER (WHERE ...)`，PostgreSQL 协议还支持 `ROLLUP` 和 `GROUPING SETS` |
| 集合运算 | `UNION`、`INTERSECT`、`EXCEPT` |
| [视图](/user-guide/query-data/view.md) | `CREATE VIEW`、`DROP VIEW` |
| 写入 | `INSERT`、`INSERT ... SELECT`、[`REPLACE`](./replace.md)、[`DELETE`](./delete.md)、[`TRUNCATE`](./truncate.md) |
| 表定义 | `PRIMARY KEY`、`NOT NULL`、`DEFAULT`、[列索引](/user-guide/manage-data/data-index.md)、[`ALTER TABLE`](./alter.md) |

GreptimeDB 对 SQL 的扩展：

- [`TIME INDEX`](./create.md#create-table) 指定表的时间戳列。
- [`RANGE ... ALIGN`](./range.md) 按时间窗口聚合。
- [`TQL`](./tql.md) 在 SQL 中执行 PromQL，也可以放在 CTE 中与其他表关联。
- [`PARTITION ON COLUMNS`](/user-guide/deployments-administration/manage-data/table-sharding.md) 把表分布到集群的多个节点。
- [`CREATE FLOW`](/user-guide/flow-computation/overview.md) 维护持续聚合。

## 标识符

未加引号的标识符会转换为小写。名称包含大写字母、特殊字符，或与保留字相同时，需要加引号：

| 连接方式 | 标识符引号 |
| --- | --- |
| MySQL 协议 | 反引号：`` `userName` `` |
| PostgreSQL 协议 | 双引号：`"userName"` |
| HTTP API | 反引号或双引号 |

所有连接方式的字符串都使用单引号。

## 从 MySQL 或 PostgreSQL 迁移语句

| 原写法 | 在 GreptimeDB 中 |
| --- | --- |
| 没有时间列的 `CREATE TABLE` | 增加一个时间戳列并声明为 `TIME INDEX`。该列没有默认值时，每次 `INSERT` 都要提供值。 |
| `CREATE TABLE ... AS SELECT` | 先用 [`CREATE TABLE`](./create.md) 创建带 `TIME INDEX` 的表，再执行 `INSERT ... SELECT`。 |
| `UPDATE`、`MERGE` 或 `INSERT ... ON CONFLICT DO UPDATE` | 用 `INSERT` 写入主键和时间戳相同的行。新行会替换旧行；设置 [`merge_mode='last_non_null'`](./create.md#创建带有-merge-模式的表) 时，只更新非空的 Field。 |
| `INSERT ... ON CONFLICT DO NOTHING` 或 `INSERT IGNORE` | 从暂存表执行带 `WHERE NOT EXISTS` 的 `INSERT ... SELECT`，只复制目标表中没有的行。这类语句同一时间只执行一条。 |
| `UNIQUE` | 用 `PRIMARY KEY` 加 `TIME INDEX` 唯一标识一行。需要保留所有写入的行时，设置 [`append_mode='true'`](./create.md#创建-append-only-表)。 |
| `CREATE INDEX` | 在 `CREATE TABLE` 中使用[索引选项](/user-guide/manage-data/data-index.md)，或执行 `ALTER TABLE ... MODIFY COLUMN ... SET ... INDEX`。 |
| `CREATE MATERIALIZED VIEW` | [`CREATE FLOW`](/user-guide/flow-computation/overview.md)，新数据写入时持续更新结果。 |
| `FOREIGN KEY` 和 `CHECK` | 在应用中校验，查询时通过公共列 JOIN。 |
| 多语句事务 | 需要原子提交的多行数据保留在 OLTP 数据库中。每条语句执行后立即生效。`BEGIN` 和 `COMMIT` 可以执行，用于兼容 MySQL 和 PostgreSQL 驱动；`ROLLBACK` 不会撤销已完成的写入。 |
| 关联 `LATERAL` 子查询中的 `LIMIT`、`OFFSET` 或 `HAVING` | 用 `row_number()` 取每组的前几行；用 JOIN 的过滤条件代替 `HAVING`：`LEFT JOIN` 写在 `ON` 中，`INNER JOIN` 写在 `WHERE` 中。 |
