---
keywords: [ANSI SQL, SQL 兼容性, SQL 扩展, SQL 语法, 数据库兼容性, SQL 特性]
description: 介绍 GreptimeDB 对 ANSI SQL 的支持，以及面向时序数据的扩展，包括建表、写入、更新、查询和删除。
---

# ANSI Compatibility

GreptimeDB 支持用 ANSI SQL 定义、写入和查询表，并针对时序和可观测数据做了扩展。扩展内容以及与 ANSI SQL 行为不同的地方如下：

1. 建表
    * 支持特有的 `TIME INDEX` 约束，详细请参考[数据模型](/user-guide/concepts/data-model.md)和 [CREATE](./create.md) 建表语法一节。
    * 表约束包括 `PRIMARY KEY` 和 `TIME INDEX`。主键标识一条时间线，主键相同、时间戳不同的数据是不同的行。
    * GreptimeDB 是原生的分布式数据库，因此分布式表的建表语句支持分区规则，也请参考[CREATE](./create.md) 建表语法一节。
2. 插入新数据：与 ANSI SQL 语法一致，但是强制要求提供 `TIME INDEX` 列值（或默认值）。
3. 更新：使用 `INSERT` 代替 `UPDATE`。新写入的行如果与已有行的主键和 `TIME INDEX` 值相同，会覆盖已有行。
    * 从 0.8 开始，GreptimeDB 支持 [append 模式](/reference/sql/create.md#create-an-append-only-table)，创建时指定`append_mode = 'true'` 选项的表将保留重复的数据行。
    * GreptimeDB 支持 [merge 模式](/reference/sql/create.md#create-a-table-with-merge-mode)，该模式使用 `merge_mode='last_non_null'` 选项创建表，允许部分更新字段。
4. 查询：查询语法遵循 ANSI SQL，支持 JOIN、子查询、CTE 和窗口函数。
    * 从 v0.9.0 开始支持[视图](/user-guide/query-data/view.md)。
    * TQL 语法扩展：TQL 子命令支持在 SQL 中执行 PromQL，详细请参考 [TQL](./tql.md) 一节。
    * [Range Query](/reference/sql/range.md) 支持按照指定窗口来查询和聚合时序数据。
5. 删除数据：语法与 ANSI SQL 基本一致。
6. 他项：
    * 标识符，如表名，列名等，约束与 ANSI SQL 类似，大小写敏感，遇到特殊字符或者大写需要用双引号括起来。
    * GreptimeDB 针对不同方言做了优化，比如用 MySQL 客户端或者 PostgreSQL 客户端连接到数据库时，允许使用特定 SQL 方言的标识符规则，比如在 MySQL 中可以用反引号 `` ` ``，而在 PostgreSQL 中还是标准的双引号 `"`。
