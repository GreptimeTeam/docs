---
keywords: [分区表信息, PARTITIONS 表, 分区方法, 分区表达式, Region Id]
description: PARTITIONS 表提供关于分区表的信息。
---

# PARTITIONS

`PARTITIONS` 表提供了关于分区表的信息。

```sql
USE INFORMATION_SCHEMA;
DESC PARTITIONS;
```

结果如下：

```text
+-------------------------------+----------+------+------+---------+---------------+
| Column                        | Type     | Key  | Null | Default | Semantic Type |
+-------------------------------+----------+------+------+---------+---------------+
| table_catalog                 | String   |      | NO   |         | FIELD         |
| table_schema                  | String   |      | NO   |         | FIELD         |
| table_name                    | String   |      | NO   |         | FIELD         |
| partition_name                | String   |      | NO   |         | FIELD         |
| subpartition_name             | String   |      | YES  |         | FIELD         |
| partition_ordinal_position    | Int64    |      | YES  |         | FIELD         |
| subpartition_ordinal_position | Int64    |      | YES  |         | FIELD         |
| partition_method              | String   |      | YES  |         | FIELD         |
| subpartition_method           | String   |      | YES  |         | FIELD         |
| partition_expression          | String   |      | YES  |         | FIELD         |
| subpartition_expression       | String   |      | YES  |         | FIELD         |
| partition_description         | String   |      | YES  |         | FIELD         |
| table_rows                    | Int64    |      | YES  |         | FIELD         |
| avg_row_length                | Int64    |      | YES  |         | FIELD         |
| data_length                   | Int64    |      | YES  |         | FIELD         |
| max_data_length               | Int64    |      | YES  |         | FIELD         |
| index_length                  | Int64    |      | YES  |         | FIELD         |
| data_free                     | Int64    |      | YES  |         | FIELD         |
| create_time                   | TimestampSecond |      | YES  |         | FIELD         |
| update_time                   | TimestampSecond |      | YES  |         | FIELD         |
| check_time                    | TimestampSecond |      | YES  |         | FIELD         |
| checksum                      | Int64    |      | YES  |         | FIELD         |
| partition_comment             | String   |      | YES  |         | FIELD         |
| nodegroup                     | String   |      | YES  |         | FIELD         |
| tablespace_name               | String   |      | YES  |         | FIELD         |
| greptime_partition_id         | UInt64   |      | YES  |         | FIELD         |
+-------------------------------+----------+------+------+---------+---------------+
26 rows in set (0.01 sec)
```

主要列包括：
* `table_catalog`：表所属 catalog 的名称，通常为 `greptime`。
* `table_schema`：表所属的 schema（数据库）的名称。
* `table_name`：包含分区（region）的表的名称。
* `partition_name`：分区（region）的名称。
* `partition_ordinal_position`：所有分区按照定义的顺序进行索引，1 是分配给第一个分区的编号。
* `partition_method`：该值始终为 `RANGE`，使用 [`iceberg_hash`](/reference/sql/functions/partition.md) 分区的表也是如此。
* `partition_expression`：分区列，多个列以逗号分隔。同一张表的所有分区取值相同。
* `partition_description`：该分区的边界规则，例如 `a >= 10 AND a < 20`。
* `create_time`：分区创建的时间。
* `greptime_partition_id`：GreptimeDB 扩展字段，也就是 Region Id。

创建一张分区表并查询：

```sql
CREATE TABLE public.test_p (
  a INT PRIMARY KEY,
  b STRING,
  ts TIMESTAMP TIME INDEX,
)
PARTITION ON COLUMNS (a) (
  a < 10,
  a >= 10 AND a < 20,
  a >= 20
);

-- 查询表的分区信息
SELECT partition_name, partition_method, partition_expression, partition_description, greptime_partition_id
FROM PARTITIONS
WHERE table_schema = 'public' AND table_name = 'test_p'
ORDER BY partition_ordinal_position;
```

示例输出如下：

```text
+----------------+------------------+----------------------+-----------------------+-----------------------+
| partition_name | partition_method | partition_expression | partition_description | greptime_partition_id |
+----------------+------------------+----------------------+-----------------------+-----------------------+
| p0             | RANGE            | a                    | a < 10                |         4402341478400 |
| p1             | RANGE            | a                    | a >= 10 AND a < 20    |         4402341478401 |
| p2             | RANGE            | a                    | a >= 20               |         4402341478402 |
+----------------+------------------+----------------------+-----------------------+-----------------------+
```
