---
keywords: [partitions, partitioned tables, partition names, partition methods, partition expressions]
description: Provides information about partitioned tables, including partition names, methods, expressions, and other details.
---

# PARTITIONS

The `PARTITIONS` table provides information about partitioned tables.

```sql
USE INFORMATION_SCHEMA;
DESC PARTITIONS;
```

The output is as follows:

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

Main columns:
* `table_catalog`: The name of the catalog to which the table belongs, usually `greptime`.
* `table_schema`: The name of the schema (database) to which the table belongs.
* `table_name`: The name of the table containing the partition(region).
* `partition_name`: The name of the partition(region).
* `partition_ordinal_position`: All partitions are indexed in the same order as they are defined, with 1 being the number assigned to the first partition. 
* `partition_method`: This value is always `RANGE`, for both range and hash partition rules.
* `partition_expression`: The partition columns of the table.
* `partition_description`: The rule that rows in this partition match.
* `create_time`:  The time that the partition was created.
* `greptime_partition_id`: GreptimeDB extended field, it's the Region Id.

For example, create a partitioned table:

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
```

Query the partitions of the table:

```sql
SELECT
  partition_name,
  partition_method,
  partition_expression,
  partition_description,
  greptime_partition_id
FROM information_schema.partitions
WHERE table_schema = 'public' AND table_name = 'test_p'
ORDER BY partition_ordinal_position;
```

The output is as follows:

```
+----------------+------------------+----------------------+-----------------------+-----------------------+
| partition_name | partition_method | partition_expression | partition_description | greptime_partition_id |
+----------------+------------------+----------------------+-----------------------+-----------------------+
| p0             | RANGE            | a                    | a < 10                |         4428111282176 |
| p1             | RANGE            | a                    | a >= 10 AND a < 20    |         4428111282177 |
| p2             | RANGE            | a                    | a >= 20               |         4428111282178 |
+----------------+------------------+----------------------+-----------------------+-----------------------+
```

For a table with [hash partitions](/user-guide/deployments-administration/manage-data/table-sharding.md#hash-partitioning) (v1.4 and later), `partition_description` shows the hash rule, such as `iceberg_hash(host) < 0`.
