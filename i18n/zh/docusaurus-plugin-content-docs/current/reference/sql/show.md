---
keywords: [SHOW 关键字, 数据库信息, 表信息, SQL 示例, SHOW DATABASES]
description: 介绍了 `SHOW` 关键字的各种用法，包括展示数据库、表、视图和索引等信息的语法和示例。
---

# SHOW

`SHOW` 关键字提供数据库和表信息。

## SHOW DATABASES

展示所有数据库：

```sql no-run
SHOW [FULL] DATABASES;
```

```text
+--------------------+
| Database           |
+--------------------+
| greptime_private   |
| information_schema |
| public             |
+--------------------+
3 rows in set (0.01 sec)
```

展示名称符合 `LIKE` 模式的数据库：

```sql
SHOW DATABASES LIKE 'p%';
```

根据 `where` 表达式展示数据库：

```sql
SHOW DATABASES WHERE Database='test_public_schema';
```

展示所有数据库，包括它们的选项：

```sql
CREATE DATABASE test WITH(ttl='7d');
SHOW FULL DATABASES;
```

```text
+--------------------+---------------+
| Database           | Options       |
+--------------------+---------------+
| greptime_private   |               |
| information_schema |               |
| public             |               |
| test               | 'ttl'='7days' |
+--------------------+---------------+
```

## SHOW CREATE DATABASE

展示创建指定数据库的 `CREATE DATABASE` 语句：

```sql
SHOW CREATE DATABASE test;
```

```text
+----------+------------------------------------------------------------+
| Database | Create Database                                            |
+----------+------------------------------------------------------------+
| test     | CREATE DATABASE IF NOT EXISTS test
WITH(
  ttl = '7days'
) |
+----------+------------------------------------------------------------+
1 row in set (0.01 sec)
```

## SHOW TABLES

展示所有表：

```sql
SHOW TABLES;
```

```text
+------------------+
| Tables_in_public |
+------------------+
| monitor          |
| system_metrics   |
+------------------+
2 rows in set (0.00 sec)
```

展示 `test` 数据库中的所有表：

```sql
SHOW TABLES FROM test;
```

展示名称符合 `LIKE` 模式的表：

```sql
SHOW TABLES like '%prometheus%';
```

根据 `where` 表达式展示表：

```sql
SHOW TABLES FROM test WHERE Tables='monitor';
```

## SHOW FULL TABLES

```sql no-run
SHOW FULL TABLES [IN | FROM] [DATABASE] [LIKE pattern] [WHERE query]
```

将会展示指定数据库（或者默认 `public`）中所有的表及其类型：

```sql
SHOW FULL TABLES;
```

```text
+------------------+------------+
| Tables_in_public | Table_type |
+------------------+------------+
| monitor          | BASE TABLE |
| system_metrics   | BASE TABLE |
+------------------+------------+
2 rows in set (0.00 sec)
```

* `Tables_in_<数据库名>`: 表的名称。在 `WHERE` 子句中使用列名 `Tables`
* `Table_type`: 表的类型，包括 `BASE TABLE`、`LOCAL TEMPORARY` 和 `VIEW`

同样也支持 `like` 和 `where` 查询：

```sql
SHOW FULL TABLES FROM public like '%mo%';
```

```text
+------------------+------------+
| Tables_in_public | Table_type |
+------------------+------------+
| monitor          | BASE TABLE |
+------------------+------------+
1 row in set (0.01 sec)
```

```sql
SHOW FULL TABLES WHERE Table_type='BASE TABLE';
```

```text
+------------------+------------+
| Tables_in_public | Table_type |
+------------------+------------+
| monitor          | BASE TABLE |
| system_metrics   | BASE TABLE |
+------------------+------------+
2 rows in set (0.01 sec)
```

## SHOW CREATE TABLE

展示创建指定表的 `CREATE TABLE` 语句：

```sql no-run
SHOW CREATE TABLE [table]
```

例如：

```sql
SHOW CREATE TABLE system_metrics;
```

```text
+----------------+------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| Table          | Create Table                                                                                                                                                                                                                                                                                                                 |
+----------------+------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| system_metrics | CREATE TABLE IF NOT EXISTS `system_metrics` (
  `host` STRING NULL,
  `idc` STRING NULL,
  `cpu_util` DOUBLE NULL,
  `memory_util` DOUBLE NULL,
  `disk_util` DOUBLE NULL,
  `ts` TIMESTAMP(3) NOT NULL DEFAULT current_timestamp(),
  TIME INDEX (`ts`),
  PRIMARY KEY (`host`, `idc`)
)

ENGINE=mito
 |
+----------------+------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
```

* `Table`: 表的名称
* `Create Table`: 用于创建该表的 SQL

:::note
当表没有明确设置 `ttl` 或 `compaction.*` 选项时，`SHOW CREATE TABLE` 会在 `WITH(...)` 子句中显示数据库级别的设置。这反映了表的实际有效设置，因为这些选项在运行时动态解析，优先级为：表级别 > 数据库级别 > 默认值。
:::

添加 `FOR POSTGRES_FOREIGN_TABLE` 可生成在 PostgreSQL 中创建对应外部表的语句。参见[外部数据](/user-guide/protocols/postgresql.md#外部数据)。

```sql
SHOW CREATE TABLE system_metrics FOR POSTGRES_FOREIGN_TABLE;
```

```text
+----------------+--------------------------------------------------+
| Table          | Create Table                                     |
+----------------+--------------------------------------------------+
| system_metrics | CREATE FOREIGN TABLE ft_system_metrics (
  "host" VARCHAR,
  "idc" VARCHAR,
  "cpu_util" FLOAT8,
  "memory_util" FLOAT8,
  "disk_util" FLOAT8,
  "ts" TIMESTAMP
)
SERVER greptimedb
OPTIONS (table_name 'system_metrics') |
+----------------+--------------------------------------------------+
```

## SHOW CREATE FLOW

展示创建指定 Flow 任务的 `CREATE FLOW` 语句。

比如：
  
```sql
SHOW CREATE FLOW filter_numbers;
```

```text
      Flow      |                      Create Flow                      
----------------+-------------------------------------------------------
 filter_numbers | CREATE OR REPLACE FLOW IF NOT EXISTS filter_numbers  +
                | SINK TO out_num_cnt                                  +
                | AS SELECT number FROM numbers_input WHERE number > 10
(1 row)
```

## SHOW FLOWS

展示当前所有 Flow 任务：

```sql
SHOW FLOWS;
```

```text
     Flows      
----------------
 filter_numbers
(1 row)
```

同样也支持 `LIKE` 表达式：
```sql only=http,mysql
show flows like 'filter%';
```

```text
     Flows      
----------------
 filter_numbers
(1 row)
```

## SHOW FLOW STATUS

展示所有 Flow 的运行统计信息：

```sql
SHOW FLOW STATUS;
```

```text
 flow_id |   flow_name    |       start_time        |   last_execution_time   | uptime_seconds | state_size
---------+----------------+-------------------------+-------------------------+----------------+------------
       1 | filter_numbers | 2026-09-09 02:11:38.512 | 2026-09-09 03:07:41.036 |           3363 |       1024
(1 row)
```

`LIKE` 按 Flow 名称匹配：

```sql only=http,mysql
SHOW FLOW STATUS LIKE 'filter%';
```

结果按 Flow 名称排序。返回的列与
[`INFORMATION_SCHEMA.FLOW_STATISTICS`](/reference/sql/information-schema/flow-statistics.md)
相同，各列含义参见该文档。

## SHOW CREATE VIEW

用于显示视图（View）的定义：

```sql
SHOW CREATE VIEW cpu_monitor;
```

```
+-------------+--------------------------------------------------------------+
| View        | Create View                                                  |
+-------------+--------------------------------------------------------------+
| cpu_monitor | CREATE VIEW cpu_monitor AS SELECT cpu, host, ts FROM monitor |
+-------------+--------------------------------------------------------------+
```

## SHOW VIEWS

列出所有视图：

```sql
SHOW VIEWS;
```

```text
+----------------+
| Views          |
+----------------+
| cpu_monitor    |
| memory_monitor |
+----------------+
```

当然，它也支持 `LIKE` 查询：

```sql
SHOW VIEWS LIKE 'cpu%';
```

```text
+-------------+
| Views       |
+-------------+
| cpu_monitor |
+-------------+
```

以及 `WHERE` 条件：

```sql
SHOW VIEWS WHERE Views = 'memory_monitor';
```

```text
+----------------+
| Views          |
+----------------+
| memory_monitor |
+----------------+
```

## SHOW PROCESSLIST
列出当前所有正在执行的查询列表，本质上是 `SELECT id, catalog, query, elapsed_time FROM INFORMATION_SCHEMA.PROCESS_LIST` 的别名：

```sql
SHOW PROCESSLIST;
```

输出如下：
```
+-----------------------+----------+------------------+-----------------+
| Id                    | Catalog  | Query            | Elapsed Time    |
+-----------------------+----------+------------------+-----------------+
| 192.168.50.164:4001/0 | greptime | SHOW PROCESSLIST | 00:00:00.002000 |
+-----------------------+----------+------------------+-----------------+
1 row in set (0.00 sec)
```

同时可以指定 `FULL` 参数用于输出 `INFORMATION_SCHEMA.PROCESS_LIST` 表的所有列：
```sql
SHOW FULL PROCESSLIST;
```

输出如下：
```text
+-----------------------+----------+--------------------+------------------------+---------------------+----------------------------+-----------------+-----------------------+
| Id                    | Catalog  | Schema             | Client                 | Frontend            | Start Time                 | Elapsed Time    | Query                 |
+-----------------------+----------+--------------------+------------------------+---------------------+----------------------------+-----------------+-----------------------+
| 192.168.50.164:4001/0 | greptime | information_schema | mysql[127.0.0.1:34692] | 192.168.50.164:4001 | 2025-06-30 07:17:46.423000 | 00:00:00.003000 | SHOW FULL PROCESSLIST |
+-----------------------+----------+--------------------+------------------------+---------------------+----------------------------+-----------------+-----------------------+
```

## SHOW VARIABLES

使用 `SHOW VARIABLES <变量名>` 查看单个变量。例如，`SHOW VARIABLES time_zone;` 返回的列名为 `TIME_ZONE`。查询选项的列名保留请求中的原始拼写。

使用 `SET` 可以修改当前 MySQL 或 PostgreSQL 连接的查询选项。请在同一连接上执行以下语句：

```sql
SHOW VARIABLES query.parallelism;
SET query.parallelism = 2;
SHOW VARIABLES query.parallelism;
```

最后一条语句在 `query.parallelism` 列中返回 `2`。会话级并行度的取值范围为 `1` 到 `1024`。设置无效值时语句会返回错误，原值保持不变。PostgreSQL 也支持 `SET query.parallelism TO 2`。在 PostgreSQL 预处理语句中，请用双引号括起完整的选项名，例如 `SHOW VARIABLES "query.parallelism";`。

以下查询选项接受 `true` 或 `false`：

- `query.allow_query_fallback`
- `query.enable_remote_dynamic_filter_pushdown`
- `query.experimental_enable_factorized_join_agg`
- [`query.experimental_enable_join_scan_bounds`](/user-guide/query-data/sql.md#hash-join-build-side)
- `query.experimental_native_promql`
- `query.experimental_slice_agg_cache`

其他会话变量参见[会话语句](./session.md#set)。

## SHOW SEARCH_PATH

显示会话当前使用的数据库：

```sql
SHOW SEARCH_PATH;
```

```text
+-------------+
| search_path |
+-------------+
| public      |
+-------------+
```

## SHOW TRIGGERS

请参考 [Trigger 语法](/reference/sql/trigger-syntax.md#show-triggers)文档。

## SHOW CREATE TRIGGER

请参考 [Trigger 语法](/reference/sql/trigger-syntax.md#show-create-trigger)文档。

## SHOW 语句的扩展

与 MySQL 类似，一些 `SHOW` 语句的扩展伴随着 [`INFORMATION_SCHEMA`](/reference/sql/information-schema/overview.md) 的实现，它们还接受 `WHERE` 子句，提供了在指定显示的行时更大的灵活性。

GreptimeDB 为 MySQL 兼容性实现了这些扩展的一部分，这对于像 [Navicat for MySQL](https://www.navicat.com/en/products/navicat-for-mysql) 或 [dbeaver](https://dbeaver.io/) 这样的工具连接 GreptimeDB 非常有用。

```sql
SHOW CHARACTER SET;
```

输出类似于 `INFORMATION_SCHEMA.CHARACTER_SETS` 表：

```text
+---------+---------------+-------------------+--------+
| Charset | Description   | Default collation | Maxlen |
+---------+---------------+-------------------+--------+
| utf8    | UTF-8 Unicode | utf8_bin          |      4 |
+---------+---------------+-------------------+--------+
```

使用 `SHOW COLLATION` 来查看 `INFORMATION_SCHEMA.COLLATIONS` 表。

```sql
SHOW INDEX FROM monitor;
```

列出表中的所有索引：

```text
+---------+------------+------------+--------------+-------------+-----------+-------------+----------+--------+------+------------+---------+---------------+---------+------------+
| Table   | Non_unique | Key_name   | Seq_in_index | Column_name | Collation | Cardinality | Sub_part | Packed | Null | Index_type | Comment | Index_comment | Visible | Expression |
+---------+------------+------------+--------------+-------------+-----------+-------------+----------+--------+------+------------+---------+---------------+---------+------------+
| monitor |          0 | PRIMARY    |            1 | host        | A         |        NULL |     NULL | NULL   | YES  | PRIMARY    |         |               | YES     | NULL       |
| monitor |          1 | TIME INDEX |            1 | ts          | A         |        NULL |     NULL | NULL   |      | TIME       |         |               | YES     | NULL       |
+---------+------------+------------+--------------+-------------+-----------+-------------+----------+--------+------+------------+---------+---------------+---------+------------+
```

这是 `INFORMATION_SCHEMA.STATISTICS` 的扩展。

列出表中的所有列：

```sql
SHOW COLUMNS FROM monitor;
```

输出类似于 `INFORMATION_SCHEMA.COLUMNS`：

```text
+--------+--------------+------+------------+---------------------+-------+----------------------+
| Field  | Type         | Null | Key        | Default             | Extra | Greptime_type        |
+--------+--------------+------+------------+---------------------+-------+----------------------+
| cpu    | double       | YES  |            | 0                   |       | Float64              |
| host   | string       | YES  | PRI        | NULL                |       | String               |
| memory | double       | YES  |            | NULL                |       | Float64              |
| ts     | timestamp(3) | NO   | TIME INDEX | current_timestamp() |       | TimestampMillisecond |
+--------+--------------+------+------------+---------------------+-------+----------------------+
```

所有这些 `SHOW` 扩展都接受 `WHERE` 子句：

```sql
SHOW COLUMNS FROM monitor WHERE Field = 'cpu';
```

```text
+-------+--------+------+------+---------+-------+---------------+
| Field | Type   | Null | Key  | Default | Extra | Greptime_type |
+-------+--------+------+------+---------+-------+---------------+
| cpu   | double | YES  |      | 0       |       | Float64       |
+-------+--------+------+------+---------+-------+---------------+
```

列出表中的所有 Region：

```sql
SHOW REGION FROM monitor;
```

```text
+----------------+---------------+------+--------+
| Table          | Region        | Peer | Leader |
+----------------+---------------+------+--------+
| monitor        | 4398046511104 |    0 | Yes    |
+----------------+---------------+------+--------+
```

这是 `INFORMATION_SCHEMA.REGION_PEERS` 的扩展，并且支持 `WHERE` 子句。

语法是：
```sql no-run
SHOW REGION FROM [table] [IN database] [WHERE where]
```

其他 `SHOW` 扩展语句：
* `SHOW STATUS` 用于兼容 MySQL，返回空结果。
* `SHOW TABLE STATUS` 是 `INFORMATION_SCHEMA.TABLES` 的扩展。

