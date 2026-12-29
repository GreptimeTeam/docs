---
keywords: [table sharding, GreptimeDB, partitioning methods, distributed tables, data management, SQL, query performance]
description: Explains table sharding in GreptimeDB, including when to shard a table, partitioning methods, creating and partitioning distributed tables, inserting data, querying data, and inspecting sharded tables.
---

# Table Sharding

A partition groups rows by a rule you define. In a distributed cluster, GreptimeDB can place partitions of the same table on different Datanodes.

## When to shard a table

Start with an unpartitioned table if a single Region can handle your workload. Consider partitioning when a single Region limits write throughput or when you need to spread data across Datanodes.

| Goal | How to start |
| --- | --- |
| Keep related rows together and choose the boundaries yourself | [Create a partitioned table](#create-a-partitioned-table) using ranges of column values. |
| Spread many distinct keys across a fixed set of initial partitions | Use [hash partitioning](#hash-partitioning). Metric Engine physical tables have 16 hash partitions by default. To change the number, set `metric_table_partitions` at creation time. |
| Let GreptimeDB Enterprise split hot Regions as writes grow | Start without partitions and [configure Auto Repartition](/enterprise/autopilot/auto-repartition.md). Auto Repartition cannot split hash partitions, so create Metric Engine physical tables with `metric_table_partitions = '1'`. |
| Change the boundaries of an existing table manually | Use [Repartition](/user-guide/deployments-administration/manage-data/repartition.md). |

Choose a column that spreads writes across partitions. If most writes share one key, hashing that key still sends them to one partition. Consider query filters too. A filter on the partition column can help GreptimeDB skip unrelated partitions.

For more information on the relationship between partitions and regions, refer to the [Table Sharding](/contributor-guide/frontend/table-sharding.md) section in the contributor guide.

## Partition

In GreptimeDB, a table can be horizontally partitioned by ranges of column values or by [hash](#hash-partitioning).
Both use the `PARTITION ON COLUMNS` syntax.

Each partition includes only a portion of the data from the table. For example, we can partition a table in GreptimeDB like
this:

```sql
CREATE TABLE (...)
PARTITION ON COLUMNS (<COLUMN LIST>) (
    <RULE LIST>
);
```

The syntax mainly consists of two parts:

1. `PARTITION ON COLUMNS` followed by a comma-separated list of column names. This specifies which columns will be used for partitioning. A deduplicating table (the default) accepts only primary key columns and the time index column as partition columns; using any other column is rejected. A table that keeps duplicate rows, such as an append-only table (`append_mode = 'true'`), accepts any column defined in the table. Note that the ranges of all partitions must **not** overlap.

2. `RULE LIST` is a list of multiple partition rules. Each rule is a partition condition, and GreptimeDB generates partition names such as `p0`, `p1`, and so on for these rules. The expressions here can use `=`, `!=`, `>`, `>=`, `<`, `<=`, `AND`, `OR`, column names, and literals. The column side of a comparison can also wrap the column in `iceberg_hash(...)`; see [Hash partitioning](#hash-partitioning) below.

:::warning Partition columns and deduplication
GreptimeDB enforces this rule when you create a table and when an `ALTER TABLE` statement sets or changes the partition columns. A row is identified by its primary key and timestamp, and duplicates are merged only within one region. Partitioning on a field column can therefore place two writes of the same row in different regions and keep both copies. Tables created before this restriction keep their current partition rule; to change one to a supported rule, repartition it on primary key columns or the time index column in a distributed cluster. See [Repartition](/user-guide/deployments-administration/manage-data/repartition.md).
:::

:::tip Note
The parentheses in `PARTITION ON COLUMNS (...)` only accept column names (e.g., `device_id`, `area`), not expressions like `device_id + 1`. GreptimeDB does not support MySQL's `PARTITION BY RANGE` syntax.
:::

## Hash partitioning

:::note Availability
Hash partitioning with `iceberg_hash` rules requires GreptimeDB v1.4 or later.
:::

Range rules on raw values need hand-written ranges, and how evenly rows spread across them depends on the value distribution. A rule can instead compare the hash of a partition column against `INT32` literals: wrap the column in `iceberg_hash(...)` and split the hash space into equal-width buckets. This usually distributes distinct keys evenly, but rows with the same key always share a bucket, so hot or frequently repeated keys can still create hot partitions.

```sql
CREATE TABLE requests (
    host STRING,
    ts TIMESTAMP DEFAULT current_timestamp(),
    v DOUBLE,
    TIME INDEX (ts),
    PRIMARY KEY (host)
)
PARTITION ON COLUMNS (host) (
  iceberg_hash(host) < -1073741824,
  iceberg_hash(host) >= -1073741824 AND iceberg_hash(host) < 0,
  iceberg_hash(host) >= 0 AND iceberg_hash(host) < 1073741824,
  iceberg_hash(host) >= 1073741824
);
```

`iceberg_hash` is the 32-bit Murmur3 hash defined by the Iceberg specification and can be applied to `STRING` and integer columns. `NULL` hashes to `NULL`, so rows with `NULL` in the hashed column always land in the first partition. The column list in `PARTITION ON COLUMNS` still names the raw column; the hash only appears inside the rules.

You do not need to compute the hash breakpoints by hand. The [partitioning functions](/reference/sql/functions/partition.md) generate them for you:

```sql
SELECT iceberg_hash_ranges_sql('host', 4);
```

The output is the complete rule list, ready to paste into the table definition:

```sql
iceberg_hash("host") < -1073741824,
iceberg_hash("host") >= -1073741824 AND iceberg_hash("host") < 0,
iceberg_hash("host") >= 0 AND iceberg_hash("host") < 1073741824,
iceberg_hash("host") >= 1073741824
```

:::warning Limitations
- Only an equality filter between a hashed partition column and a literal of the same type, such as `WHERE host = 'x'`, prunes hash ranges. Region `0` and the region that receives `NULL` values are always scanned. Other filters on the hashed column, such as range comparisons, `IN` lists, and `OR`, scan every hash range. Hash ranges are not pruned while the table is being repartitioned. Conditions on other columns still prune.
- Tables created with `iceberg_hash` rules require every node in the cluster to run a version that supports `iceberg_hash`; older nodes cannot read such partition metadata.
:::

## Create a partitioned table

You can use the MySQL CLI to [connect to GreptimeDB](/user-guide/protocols/mysql.md) and create a distributed table.
The following example creates a table and partitions it based on the `device_id` column.

```SQL
CREATE TABLE sensor_readings_by_device (
    device_id INT16,
    reading_value FLOAT64,
    ts TIMESTAMP DEFAULT current_timestamp(),
    PRIMARY KEY (device_id),
    TIME INDEX (ts)
)
PARTITION ON COLUMNS (device_id) (
  device_id < 100,
  device_id >= 100 AND device_id < 200,
  device_id >= 200
);
```

More partition columns can be used to create more complex partition rules:

```sql
CREATE TABLE sensor_readings (
    device_id INT,
    area STRING,
    reading_value FLOAT64,
    ts TIMESTAMP DEFAULT current_timestamp(),
    PRIMARY KEY (device_id, area),
    TIME INDEX (ts)
)
PARTITION ON COLUMNS (device_id, area) (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South',
  device_id >= 100 AND area <= 'East',
  device_id >= 100 AND area > 'East'
);
```

The following content uses the `sensor_readings` table with two partition columns as an example.

## Partition an existing table

You can also partition an existing unpartitioned table with `ALTER TABLE ... PARTITION ON COLUMNS`.
The syntax is similar to creating a partitioned table, except that the partition rule is added to an existing table.
The following example partitions `sensor_history`, an unpartitioned table with the same columns as `sensor_readings`:

```sql
ALTER TABLE sensor_history PARTITION ON COLUMNS (device_id, area) (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South',
  device_id >= 100 AND area <= 'East',
  device_id >= 100 AND area > 'East'
);
```

This is useful when a table starts as a single-partition table and later needs to be distributed across multiple regions.

:::warning Warning
Partitioning an existing table is a repartitioning operation. It is only supported in distributed clusters and requires shared object storage and GC. For the full prerequisites, see [Repartition](/user-guide/deployments-administration/manage-data/repartition.md#prerequisites).
:::

### Partition a Narthex physical table

By default, GreptimeDB creates a physical table with 16 hash partitions based on the logical table ID (`__table_id`). To change the number of partitions, set [`metric_table_partitions`](/reference/sql/create.md#create-a-physical-table-with-metric-engine) when you create the table.

To partition by ranges of `__table_id` instead, create an unpartitioned table with `metric_table_partitions = '1'`, and then define the ranges. Run the following statements before you create the first logical table:

```sql
CREATE TABLE narthex_metrics (
    ts TIMESTAMP TIME INDEX,
    val DOUBLE
) ENGINE = metric
WITH (
    physical_metric_table = 'true',
    sst_format = 'narthex',
    metric_table_partitions = '1'
);

ALTER TABLE narthex_metrics PARTITION ON COLUMNS (__table_id) (
    __table_id < 10000,
    __table_id >= 10000
);
```

Choose boundaries based on the IDs of your logical tables.

The partition columns of a Narthex physical table have the following limits:

- Tag columns cannot be partition columns.
- In open-source GreptimeDB, `__table_id` is the only supported partition column. All time series of a logical table are stored in one Region.
- In GreptimeDB Enterprise, the partition columns can be `(__table_id)` or `(__table_id, __tsid)`, in that order. `__tsid` is the time series ID.

In GreptimeDB Enterprise, [Auto Repartition](/enterprise/autopilot/auto-repartition.md) can split a Region by `__tsid` if the partition columns include `__tsid` and the partition rule limits the Region to one logical table. Auto Repartition cannot split hash partitions, so the physical table must be created with `metric_table_partitions = '1'`.

## Adjust partition rules

After a table is partitioned, you can keep tuning its partition layout by splitting hot partitions or merging small cold partitions.

Use `SPLIT PARTITION` to split an existing partition into multiple partitions:

```sql
ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100 AND area < 'South'
) INTO (
  device_id < 50 AND area < 'South',
  device_id >= 50 AND device_id < 100 AND area < 'South'
);
```

Use `MERGE PARTITION` to merge multiple partitions into one:

```sql
ALTER TABLE sensor_readings MERGE PARTITION (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
);
```

For prerequisites, hotspot diagnosis, and more step-by-step examples, see [Repartition](/user-guide/deployments-administration/manage-data/repartition.md).

## Insert data into the table

The following code inserts 3 rows into each partition of the `sensor_readings` table.

```sql
INSERT INTO sensor_readings (device_id, area, reading_value, ts) 
VALUES (1, 'North', 22.5, '2023-09-19 08:30:00'),
       (10, 'North', 21.8, '2023-09-19 09:45:00'),
       (50, 'North', 23.4, '2023-09-19 10:00:00');

INSERT INTO sensor_readings (device_id, area, reading_value, ts) 
VALUES (20, 'South', 20.1, '2023-09-19 11:15:00'),
       (40, 'South', 19.7, '2023-09-19 12:30:00'),
       (90, 'South', 18.9, '2023-09-19 13:45:00');

INSERT INTO sensor_readings (device_id, area, reading_value, ts) 
VALUES (110, 'East', 25.3, '2023-09-19 14:00:00'),
       (120, 'East', 26.5, '2023-09-19 15:30:00'),
       (130, 'East', 27.8, '2023-09-19 16:45:00');

INSERT INTO sensor_readings (device_id, area, reading_value, ts) 
VALUES (150, 'West', 24.1, '2023-09-19 17:00:00'),
       (170, 'West', 22.9, '2023-09-19 18:15:00'),
       (180, 'West', 23.7, '2023-09-19 19:30:00');
```

:::tip NOTE
Note that when the written data does not meet any of the rules in the partitioning scheme, it will be assigned to the default partition (i.e., the first partition 0 of the table).
:::

## Distributed Read

Simply use the `SELECT` statement to query the data:

```sql
SELECT * FROM sensor_readings order by reading_value desc LIMIT 5;
```

```sql
+-----------+------+---------------+---------------------+
| device_id | area | reading_value | ts                  |
+-----------+------+---------------+---------------------+
|       130 | East |          27.8 | 2023-09-19 16:45:00 |
|       120 | East |          26.5 | 2023-09-19 15:30:00 |
|       110 | East |          25.3 | 2023-09-19 14:00:00 |
|       150 | West |          24.1 | 2023-09-19 17:00:00 |
|       180 | West |          23.7 | 2023-09-19 19:30:00 |
+-----------+------+---------------+---------------------+
5 rows in set (0.02 sec)
```

```sql
SELECT MAX(reading_value) AS max_reading 
FROM sensor_readings;
```

```sql
+-------------+
| max_reading |
+-------------+
|        27.8 |
+-------------+
1 row in set (0.03 sec)
```

```sql
SELECT * FROM sensor_readings 
WHERE area = 'North' AND device_id < 50
ORDER BY device_id;
```

```sql
+-----------+-------+---------------+---------------------+
| device_id | area  | reading_value | ts                  |
+-----------+-------+---------------+---------------------+
|         1 | North |          22.5 | 2023-09-19 08:30:00 |
|        10 | North |          21.8 | 2023-09-19 09:45:00 |
+-----------+-------+---------------+---------------------+
2 rows in set (0.03 sec)
```

## Inspect a sharded table

GreptimeDB provides several system tables to check DB's state. For table sharding information, you can query [`information_schema.partitions`](/reference/sql/information-schema/partitions.md) which gives the detail of partitions inside one table, and [`information_schema.region_peers`](/reference/sql/information-schema/region-peers.md) which gives the runtime distribution of regions.
