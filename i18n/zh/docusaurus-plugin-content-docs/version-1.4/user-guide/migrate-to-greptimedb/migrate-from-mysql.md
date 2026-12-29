---
keywords: [MySQL 迁移, 数据迁移, 数据库创建, 数据导出, 数据导入]
description: 指导用户从 MySQL 迁移到 GreptimeDB，包括创建数据库和表、双写策略、数据导出和导入等步骤。
---

# 从 MySQL 迁移

本文档将指引您完成从 MySQL 迁移到 GreptimeDB。

## 在开始迁移之前

请注意，尽管 GreptimeDB 支持 MySQL 的协议，并不意味着 GreptimeDB 实现了 MySQL
的所有功能。你可以参考
- [SQL 兼容性](/reference/sql/compatibility.md)：GreptimeDB 支持的 SQL，以及语句的迁移方法。
- [数据建模指南](/user-guide/deployments-administration/performance-tuning/design-table.md)创建合适的表结构。
- [数据索引指南](/user-guide/manage-data/data-index.md)用于索引规划。

## 迁移步骤

### 在 GreptimeDB 中创建数据库和表

在从 MySQL 迁移数据之前，你首先需要在 GreptimeDB 中创建相应的数据库和表。
由于 GreptimeDB 有自己的 SQL 语法用于创建表，因此你不能直接重用 MySQL 生成的建表 SQL。

当你为 GreptimeDB 编写创建表的 SQL 时，首先请了解其“[数据模型](/user-guide/concepts/data-model.md)”。然后，在创建表的
SQL 中请考虑以下几点：

1. 由于 time index 列在表创建后无法更改，所以你需要仔细选择 time index
   列。时间索引最好设置为数据生成时的自然时间戳，因为它提供了查询数据的最直观方式，以及最佳的查询性能。例如，在 IOT
   场景中，你可以使用传感器采集数据时的时间作为 time index；或者在可观测场景中使用事件的发生时间。
2. 不建议在此迁移过程中另造一个时间戳用作时间索引，例如使用 `DEFAULT current_timestamp()` 创建的新列。也不建议使用具有随机时间戳的列。
3. 建表前确定 time index 的精度。建表后可以用
   [`ALTER TABLE ... MODIFY COLUMN`](/reference/sql/alter.md#修改列类型) 改为更细的精度，不能改为更粗的精度。请根据你的数据集在[这里](/reference/sql/data-types.md#与-mysql-和-postgresql-兼容的数据类型)找到最适合的时间戳类型。
4. 确定如何标识一行数据。GreptimeDB 的主键与 MySQL 不同，不是唯一性约束。默认情况下，主键和时间索引都相同的数据只保留一行，后写入的覆盖先写入的；没有主键的表，每个时间戳只保留一行。导入数据前，从以下两种方式中选择：
    - 设置主键，使主键加时间索引能够确定一行数据。数据可以更新和删除，重复导入同一行也只保留一行。
    - 对日志、事件等数据，用 `WITH ('append_mode' = 'true')` 创建 append-only 表。所有行都会保留，包括重复导入产生的重复行，并且不支持 `DELETE`。

    主键还决定数据的排序方式。把最常用于过滤的列放在前面，可以减少这类查询读取的数据量；与标识数据无关的列不要放进主键。详见[主键](/user-guide/deployments-administration/performance-tuning/design-table.md#主键)。

    下面的表对每台设备的每个时间戳保留一行：

    ```sql
    CREATE TABLE device_readings (
      ts TIMESTAMP(6) NOT NULL,
      device_id STRING,
      reading_id BIGINT,
      temperature DOUBLE,
      TIME INDEX (ts),
      PRIMARY KEY (device_id)
    );
    ```

    `TIMESTAMP(6)` 可以覆盖 MySQL `DATETIME` 和 `TIMESTAMP` 列的所有精度。精度低于源列时，同一设备截断后时间戳相同的行会互相覆盖，之后再提高列的精度也无法恢复。

    如果同一设备在同一时间戳可能上报多条数据，使用 `PRIMARY KEY (device_id, reading_id)`，或者使用 append-only 表。

    列名如果是 GreptimeDB 的保留关键字，例如 `id`、`timestamp`、`value` 和 `status`，需要加反引号（`` `timestamp` ``）。

最后，请参阅“[CREATE](/reference/sql/create.md)” SQL 文档，了解有关选择合适的数据类型和“ttl”或“compaction”选项等的更多详细信息。
    
5.  选择合适的索引以加快查询速度。
    - 倒排索引：非常适合按低基数列进行过滤，并快速查找具有特定值的行。
    - 跳数索引：适用于稀疏数据。
    - 全文索引：可以在大型文本列中实现高效的关键字和模式搜索。
    
    有关详细信息和最佳实践，请参阅[数据索引](/user-guide/manage-data/data-index.md) 文档。

### 双写 GreptimeDB 和 MySQL

双写让两套系统并行运行，便于切流前做对比。它并不是跨两个数据库的事务：同一次写入可能一边成功、一边失败，
因此需要记录失败的写入、对两个目标分别重试，并在切换前核对两边数据。重试前先确认数据确实没有落库——[append-only 表](/user-guide/manage-data/overview.md#通过创建带有-append_mode-选项的表来避免更新数据)保留重复行，不做合并。通过使用 MySQL 的客户端库（JDBC + 某个 MySQL
驱动），你可以建立两个客户端实例 —— 一个用于 GreptimeDB，另一个用于 MySQL。有关如何使用 SQL 将数据写入
GreptimeDB，请参考[写入数据](/user-guide/ingest-data/for-iot/sql.md)部分。

若无需保留所有历史数据，你可以双写一段时间以积累业务所需的最新数据，然后停止向 MySQL 写入数据并仅使用
GreptimeDB。如果需要完整迁移所有历史数据，请按照接下来的步骤操作。

### 从 MySQL 导出数据

下面的命令会把表中数据全部导出，其中也包含双写已经送到 GreptimeDB 的那部分。只有目标表能按主键和
时间索引去重时，才可以直接照用。否则请先把 dump 导入中转库，只取早于 cutoff 的行；或者在导出时加上
时间列的 `--where` 条件——注意 `--where` 会作用于 dump 中的每一张表，不含该列的表需要单独导出。

[mysqldump](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html) 是一个常用的、从 MySQL 导出数据的工具。使用
mysqldump，我们可以从 MySQL 中导出后续可直接导入到 GreptimeDB 的数据。例如，如果我们想要从 MySQL 导出两个数据库 `db1` 和
`db2`，我们可以使用以下命令：

```bash
mysqldump -h127.0.0.1 -P3306 -umysql_user -p --compact -cnt --skip-extended-insert --no-tablespaces --skip-tz-utc --databases db1 db2 > /path/to/output.sql
```

替换 `-h`、`-P` 和 `-u` 参数为 MySQL 服务的正确值。`--databases` 参数用于指定要导出的数据库。输出将写入
`/path/to/output.sql` 文件。

`mysqldump` 按存储的内容导出 `DATETIME`，不带时区。请根据应用保存 `DATETIME` 时使用的时区选择参数：

- **MySQL 服务器的时区，或没有 `DATETIME` 列**：保留 `--skip-tz-utc`，`TIMESTAMP` 按服务器的时区导出。导入命令中的 `time_zone` 设为同一时区，示例中为 `+08:00`。
- **UTC**：去掉 `--skip-tz-utc`，让 `TIMESTAMP` 也按 UTC 导出，并将 `time_zone` 设为 `+00:00`。

如果某个 `DATETIME` 列使用其他时区，请在导出前将其转换为以上两种之一。

`--where` 中针对 `TIMESTAMP` 列的条件使用导出时的时区。

如需导入中转库，导出时每次只导一个数据库，去掉 `--databases`，并在导入命令中加上 `-D <中转库>`。使用 `--databases` 时，文件中的 `USE` 语句会切换到原数据库。

`/path/to/output.sql` 文件应该具有如下内容：

```plaintext
~ ❯ cat /path/to/output.sql

USE `db1`;
INSERT INTO `foo` (`ts`, `a`, `b`) VALUES (1,'hello',1);
INSERT INTO ...

USE `db2`;
INSERT INTO `foo` (`ts`, `a`, `b`) VALUES (2,'greptime',2);
INSERT INTO ...
```

### 将数据导入 GreptimeDB

[MySQL Command-Line Client](https://dev.mysql.com/doc/refman/8.4/en/mysql.html) 可用于将数据导入
GreptimeDB。继续上面的示例，假设数据导出到文件 `/path/to/output.sql`，那么我们可以使用以下命令将数据导入 GreptimeDB：

```bash
mysql -h127.0.0.1 -P4002 -ugreptime_user -p --init-command="SET time_zone='+08:00'" -e "source /path/to/output.sql"
```

替换 `-h`、`-P` 和 `-u` 参数为你的 GreptimeDB 服务的值。`source` 命令用于执行 `/path/to/output.sql` 文件中的 SQL
命令。若需要进行 debug，添加 `-vvv` 以查看详细的执行结果。

`time_zone` 设为导出时选定的时区。双写时，时间戳精度要与 MySQL 列一致，这样同一行数据在两次写入中的时间戳才相同。未指定精度的 `DATETIME` 和 `TIMESTAMP` 列只保存到秒。

数据迁移步骤如下图所示：

![客户端先同时写入两个数据库，再把历史数据导入 GreptimeDB，最后只写入 GreptimeDB。](/migration-dual-write.zh.svg)

### 核对数据并切换

停止写入 MySQL 之前，按小时对比两边的行数，以及各列的非空数量和取值范围。在 MySQL 中执行：

```sql
SELECT DATE_FORMAT(ts, '%Y-%m-%d %H:00:00') AS h, count(*), count(temperature), min(temperature), max(temperature)
FROM device_readings
GROUP BY h
ORDER BY h;
```

在 GreptimeDB 中执行：

```sql
SELECT date_trunc('hour', ts) AS h, count(*), count(temperature), min(temperature), max(temperature)
FROM device_readings
GROUP BY h
ORDER BY h;
```

两边的会话使用相同的 `time_zone`。

切换读流量期间保持双写，这样随时可以切回 MySQL。读流量全部切换到 GreptimeDB 后，再停止写入 MySQL。

如需更详细的迁移方案或示例脚本，请在 [GreptimeDB 官方社区](https://github.com/orgs/GreptimeTeam/discussions)提供表结构和数据量信息，也可以在 [Greptime Slack](https://greptime.cn/slack) 中交流。
