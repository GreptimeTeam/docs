---
keywords: [表分片, 分区规则, 分布式表, 插入数据, 分布式查询]
description: 介绍表分片技术及其在 GreptimeDB 中的应用，包括分片时机、分区规则、创建和调整分布式表、插入数据和分布式查询等内容。
---

# 表分片

分区规则决定每一行数据写入哪个分区。在分布式集群中，GreptimeDB 可以将同一张表的不同分区放在不同的 Datanode 上。

## 表分片的时机

如果单个 Region 足以承载当前负载，建表时可以先不分区。当单个 Region 的写入吞吐量成为瓶颈，或需要将数据分散到多个 Datanode 时，再考虑分区。

| 需求 | 建议做法 |
| --- | --- |
| 自行划分边界，将相关数据放在同一分区 | 按列值范围[创建分区表](#创建分区表)。 |
| 建表时将大量不同的键分散到指定数量的分区 | 使用[哈希分区](#哈希分区)。Metric Engine 物理表默认有 16 个哈希分区，可在建表时通过 `metric_table_partitions` 调整。 |
| 让 GreptimeDB Enterprise 根据写入负载自动拆分热点 Region | 先创建未分区表，再[配置 Auto Repartition](/enterprise/autopilot/auto-repartition.md)。Auto Repartition 无法拆分哈希分区，因此创建 Metric Engine 物理表时需设置 `metric_table_partitions = '1'`。 |
| 手动调整已有表的分区边界 | 使用[重分区](/user-guide/deployments-administration/manage-data/repartition.md)。 |

选择分区列时，尽量让写入分散到不同分区。如果大部分写入的键值相同，即使采用哈希分区，这些数据仍会写入同一个分区。还应考虑常用的查询条件。按分区列过滤有助于 GreptimeDB 跳过无关分区。

有关分区和 region 之间关系的更多信息，请参阅贡献者指南中的[表分片](/contributor-guide/frontend/table-sharding.md)部分。

<AnchorAlias id="partition" />

## 分区

在 GreptimeDB 中，表可以按列值范围或[哈希](#哈希分区)进行水平分区，
两种方式都使用 `PARTITION ON COLUMNS` 语法。

每个分区仅包含表中的一部分数据。
例如，我们可以在 GreptimeDB 中这样分区一个表：

```sql
CREATE TABLE (...)
PARTITION ON COLUMNS (<COLUMN LIST>) (
  <RULE LIST>
);
```

该语法主要由两部分组成：

1. `PARTITION ON COLUMNS` 后跟一个用逗号分隔的列名列表，指定了将用于分区的列。去重表（默认）只接受主键列和时间索引列作为分区列，使用其他列会被拒绝；保留重复行的表（例如 `append_mode = 'true'` 的 append-only 表）可以使用表中定义的任意列。请注意，所有分区的范围必须**不能**重叠。

2. `RULE LIST` 是多个分区规则的列表。每个规则是一个分区条件，GreptimeDB 会为这些规则生成 `p0`、`p1` 等分区名称。这里的表达式可以使用 `=`, `!=`, `>`, `>=`, `<`, `<=`, `AND`, `OR`, 列名和字面量。比较的列一侧也可以用 `iceberg_hash(...)` 包裹列名，详见下文的[哈希分区](#哈希分区)。

:::warning 分区列和去重
GreptimeDB 在创建表时，以及执行设置或修改分区列的 `ALTER TABLE` 语句时，都会检查这一规则。一行数据由主键和时间戳共同标识，而去重只在单个 region 内进行，因此按字段列分区可能把同一行的两次写入放进不同的 region，导致两份数据都被保留。在该限制生效前创建的表会保留现有分区规则；如需改为支持的规则，可在分布式集群中按主键列或时间索引列重新分区，参见[重分区](/user-guide/deployments-administration/manage-data/repartition.md)。
:::

:::tip 提示
`PARTITION ON COLUMNS` 括号里只能写列名（如 `device_id`、`area`），不支持表达式。GreptimeDB 不支持 MySQL 的 `PARTITION BY RANGE` 语法。
:::

## 哈希分区

:::note 可用版本
使用 `iceberg_hash` 规则的哈希分区需要 GreptimeDB v1.4 或更高版本。
:::

对原始值写范围规则需要手工划定区间，而且各分区的均衡程度取决于值的分布。规则也可以改为比较分区列的哈希值与 `INT32` 字面量：用 `iceberg_hash(...)` 包裹列名，把哈希空间切成等宽的桶。这通常能让不同的键值均匀分布，但相同键值的行始终进入同一个桶，因此热点键值或大量重复值仍可能造成热点分区。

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

`iceberg_hash` 是 Iceberg 规范定义的 32 位 Murmur3 哈希，可应用于 `STRING` 和整数列。`NULL` 哈希后仍为 `NULL`，因此被哈希列为 `NULL` 的行总是落入第一个分区。`PARTITION ON COLUMNS` 的列名列表仍然填写原始列名，哈希只出现在规则内部。

哈希断点无需手工计算，[分区函数](/reference/sql/functions/partition.md)可以自动生成：

```sql
SELECT iceberg_hash_ranges_sql('host', 4);
```

输出就是完整的规则列表，可直接粘贴到表定义中：

```sql
iceberg_hash("host") < -1073741824,
iceberg_hash("host") >= -1073741824 AND iceberg_hash("host") < 0,
iceberg_hash("host") >= 0 AND iceberg_hash("host") < 1073741824,
iceberg_hash("host") >= 1073741824
```

:::warning 限制
- 只有哈希分区列与同类型字面量的等值条件（如 `WHERE host = 'x'`）会裁剪哈希区间，region `0` 和接收 `NULL` 值的 region 始终会被扫描。哈希分区列上的其他条件，如范围比较、`IN` 列表和 `OR`，会扫描所有哈希区间。表在重新分区期间不会裁剪哈希区间。其他列上的条件仍会裁剪。
- 使用 `iceberg_hash` 规则创建的表要求集群中所有节点都运行支持 `iceberg_hash` 的版本；旧版本节点无法读取此类分区元数据。
:::

## 创建分区表

你可以使用 MySQL CLI [连接到 GreptimeDB](/user-guide/protocols/mysql.md) 并创建一个分布式表。
下方的示例创建了一个表并基于 `device_id` 列进行分区。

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

你可以使用更多的分区列来创建更复杂的分区规则：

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

以下内容以具有两个分区列的 `sensor_readings` 表为例。

## 为已有表分区

你也可以使用 `ALTER TABLE ... PARTITION ON COLUMNS` 为已有的未分区表分区。
它的语法和创建分区表类似，只是把分区规则添加到已有表上。
以下示例为未分区的 `sensor_history` 表分区，该表的列与 `sensor_readings` 相同：

```sql
ALTER TABLE sensor_history PARTITION ON COLUMNS (device_id, area) (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South',
  device_id >= 100 AND area <= 'East',
  device_id >= 100 AND area > 'East'
);
```

当一张表最初是单分区表，后续需要分布到多个 region 上时，可以使用这种方式。

:::warning 警告
为已有表分区属于重分区操作，仅支持分布式集群，并且需要共享对象存储和 GC。完整前置条件请参考[重分区](/user-guide/deployments-administration/manage-data/repartition.md#前置条件)。
:::

### 为 Narthex 物理表分区

创建物理表时，GreptimeDB 默认按逻辑表 ID（`__table_id`）划分 16 个哈希分区。如需调整分区数，请在建表时设置 [`metric_table_partitions`](/reference/sql/create.md#创建-metric-engine-的物理表)。

如需改为按 `__table_id` 的取值范围分区，请先设置 `metric_table_partitions = '1'` 创建未分区表，再定义分区范围。请在创建第一张逻辑表之前执行以下语句：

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

请根据实际的逻辑表 ID 选择分区边界。

Narthex 物理表的分区列有以下限制：

- 标签列不能作为分区列。
- 开源版 GreptimeDB 仅支持使用 `__table_id` 作为分区列。同一张逻辑表的所有时间序列都存储在一个 Region 中。
- GreptimeDB Enterprise 支持使用 `(__table_id)` 或 `(__table_id, __tsid)` 作为分区列，且顺序不能颠倒。`__tsid` 是时间序列 ID。

在 GreptimeDB Enterprise 中，如果分区列包含 `__tsid`，且分区规则将某个 Region 限定在一张逻辑表内，[Auto Repartition](/enterprise/autopilot/auto-repartition.md) 可以按 `__tsid` 拆分该 Region。Auto Repartition 无法拆分哈希分区，因此创建物理表时必须设置 `metric_table_partitions = '1'`。

## 调整分区规则

表分区后，你可以继续通过拆分热点分区或合并较小的冷分区来调整分区布局。

使用 `SPLIT PARTITION` 将已有分区拆分为多个分区：

```sql
ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100 AND area < 'South'
) INTO (
  device_id < 50 AND area < 'South',
  device_id >= 50 AND device_id < 100 AND area < 'South'
);
```

使用 `MERGE PARTITION` 将多个分区合并为一个分区：

```sql
ALTER TABLE sensor_readings MERGE PARTITION (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
);
```

如需了解前置条件、热点分区判断方法和更多分步示例，请参考[重分区](/user-guide/deployments-administration/manage-data/repartition.md)。

## 向表中插入数据

以下代码向 `sensor_readings` 表的每个分区插入 3 行数据。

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
注意，当写入数据不满足分区规则中的任何规则时，数据将被分配到默认分区（即表的第一个分区 0）。
:::

## 分布式查询

只需使用 `SELECT` 语法查询数据：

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

## 检查分片表

GreptimeDB 提供了几个系统表来检查数据库的状态。
对于表分片信息，你可以查询 [`information_schema.partitions`](/reference/sql/information-schema/partitions.md)，
它提供了一个表内分区的详细信息，
以及 [`information_schema.region_peers`](/reference/sql/information-schema/region-peers.md) 提供了 region 的运行时分布信息。
