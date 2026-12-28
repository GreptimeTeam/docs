---
keywords: [PostgreSQL 迁移, 数据迁移, 数据库创建, 数据导出, 数据导入]
description: 指导用户从 PostgreSQL 迁移到 GreptimeDB，包括创建数据库和表、双写策略、数据导出和导入等步骤。
---

# 从 PostgreSQL 迁移

本文档将指引您完成从 PostgreSQL 迁移到 GreptimeDB。

## 在开始迁移之前

请注意，尽管 GreptimeDB 支持 PostgreSQL 的协议，并不意味着 GreptimeDB 实现了 PostgreSQL
的所有功能。你可以参考
- [SQL 兼容性](/reference/sql/compatibility.md)：GreptimeDB 支持的 SQL，以及语句的迁移方法。
- [数据建模指南](/user-guide/deployments-administration/performance-tuning/design-table.md)创建合适的表结构。
- [数据索引指南](/user-guide/manage-data/data-index.md)用于索引规划。

## 迁移步骤

### 在 GreptimeDB 中创建数据库和表

在从 PostgreSQL 迁移数据之前，你首先需要在 GreptimeDB 中创建相应的数据库和表。
由于 GreptimeDB 有自己的 SQL 语法用于创建表，因此你不能直接重用 PostgreSQL 生成的建表 SQL。

当你为 GreptimeDB 编写创建表的 SQL 时，首先请了解其“[数据模型](/user-guide/concepts/data-model.md)”。然后，在创建表的
SQL 中请考虑以下几点：

1. 由于 time index 列在表创建后无法更改，所以你需要仔细选择 time index
   列。时间索引最好设置为数据生成时的自然时间戳，因为它提供了查询数据的最直观方式，以及最佳的查询性能。例如，在 IOT
   场景中，你可以使用传感器采集数据时的时间作为 time index；或者在可观测场景中使用事件的发生时间。
2. 不建议在此迁移过程中另造一个时间戳用作时间索引，例如使用 `DEFAULT current_timestamp()` 创建的新列。也不建议使用具有随机时间戳的列。
3. 建表前确定 time index 的精度。建表后可以用
   [`ALTER TABLE ... MODIFY COLUMN`](/reference/sql/alter.md#修改列类型) 改为更细的精度，不能改为更粗的精度。请根据你的数据集在[这里](/reference/sql/data-types.md#与-mysql-和-postgresql-兼容的数据类型)找到最适合的时间戳类型。
4.  确定如何标识一行数据。GreptimeDB 的主键与 PostgreSQL 不同，不是唯一性约束。默认情况下，主键和时间索引都相同的数据只保留一行，后写入的覆盖先写入的；没有主键的表，每个时间戳只保留一行。导入数据前，从以下两种方式中选择：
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

    PostgreSQL 的时间戳精度为微秒，因此 `ts` 使用 `TIMESTAMP(6)`。精度低于源数据时，同一设备截断后时间戳相同的行会互相覆盖，之后再提高列的精度也无法恢复。

    如果同一设备在同一时间戳可能上报多条数据，使用 `PRIMARY KEY (device_id, reading_id)`，或者使用 append-only 表。

    列名如果是 GreptimeDB 的保留关键字，例如 `id`、`timestamp`、`value` 和 `status`，需要加双引号（`"timestamp"`）。

最后，请参阅“[CREATE](/reference/sql/create.md)” SQL 文档，了解有关选择合适的数据类型和“ttl”或“compaction”选项等的更多详细信息。
    
5.  选择合适的索引以加快查询速度。
    - 倒排索引：非常适合按低基数列进行过滤，并快速查找具有特定值的行。
    - 跳数索引：适用于稀疏数据。
    - 全文索引：可以在大型文本列中实现高效的关键字和模式搜索。
    
    有关详细信息和最佳实践，请参阅[数据索引](/user-guide/manage-data/data-index.md) 文档。

### 双写 GreptimeDB 和 PostgreSQL

双写让两套系统并行运行，便于切流前做对比。它并不是跨两个数据库的事务：同一次写入可能一边成功、一边失败，
因此需要记录失败的写入、对两个目标分别重试，并在切换前核对两边数据。重试前先确认数据确实没有落库——[append-only 表](/user-guide/manage-data/overview.md#通过创建带有-append_mode-选项的表来避免更新数据)保留重复行，不做合并。通过使用 PostgreSQL 的客户端库（JDBC + 某个 PostgreSQL
驱动），你可以建立两个客户端实例 —— 一个用于 GreptimeDB，另一个用于 PostgreSQL。有关如何使用 SQL 将数据写入
GreptimeDB，请参考[写入数据](/user-guide/ingest-data/for-iot/sql.md)部分。

若无需保留所有历史数据，你可以双写一段时间以积累业务所需的最新数据，然后停止向 PostgreSQL 写入数据并仅使用
GreptimeDB。如果需要完整迁移所有历史数据，请按照接下来的步骤操作。

<AnchorAlias id="从-postgresql-导出数据" />
<AnchorAlias id="将数据导入-greptimedb" />

### 复制历史数据

以双写开始的时间作为 cutoff，逐表复制这个时间之前的数据：

```bash
set -o pipefail
psql -h127.0.0.1 -p5432 -Upostgres -d postgres -v ON_ERROR_STOP=1 -c "COPY (
  SELECT ts AT TIME ZONE 'UTC', device_id, reading_id, temperature
  FROM device_readings
  WHERE ts < '2026-12-01 10:00:00+08'
) TO STDOUT WITH (FORMAT csv)" \
| psql -h127.0.0.1 -p4003 -d public -v ON_ERROR_STOP=1 -c "COPY device_readings (ts, device_id, reading_id, temperature) FROM STDIN WITH (FORMAT csv)"
```

将 `-h`、`-p`、`-U` 和 `-d` 替换为 PostgreSQL 和 GreptimeDB 的实际连接信息。`COPY` 的列顺序要与 `SELECT` 一致。

GreptimeDB 按会话时区解析不带时区的时间，默认为 UTC。`AT TIME ZONE 'UTC'` 把 `timestamptz` 列转换为 UTC 时间。

如果是 `timestamp` 列，在 `SELECT` 列表和 cutoff 条件中都要指明数据所用的时区。与 `timestamp` 列比较时，PostgreSQL 会忽略时间字面量中的时区偏移：

```sql
SELECT ts AT TIME ZONE 'Asia/Shanghai' AT TIME ZONE 'UTC', device_id, reading_id, temperature
FROM device_readings
WHERE ts AT TIME ZONE 'Asia/Shanghai' < '2026-12-01 10:00:00+08'
```

命令会输出写入 GreptimeDB 的行数，任意一侧失败时返回非零退出码。如需得到应有的行数，在 PostgreSQL 中用相同的 `WHERE` 条件执行 `SELECT count(*)`。

- **去重表**：复制失败时，重新执行同一条命令。
- **append-only 表**：先用 `CREATE TABLE events_import LIKE events` 建中转表，把数据复制到中转表，与 PostgreSQL 核对行数，再执行 `INSERT INTO events SELECT * FROM events_import`。复制到中转表失败时，执行 `TRUNCATE TABLE events_import` 后重来。`INSERT` 只执行一次，重复执行会再次写入所有行。如果执行失败或连接中断，确认该语句已不再运行，检查 `events` 中已有哪些行，只复制缺少的行。

CSV 格式的选项和限制见 [COPY FROM STDIN](/user-guide/protocols/postgresql-copy-in.md#csv)。

数据迁移步骤如下图所示：

![客户端先同时写入两个数据库，再把历史数据导入 GreptimeDB，最后只写入 GreptimeDB。](/migration-dual-write.zh.svg)

### 核对数据并切换

停止写入 PostgreSQL 之前，按小时对比两边的行数，以及各列的非空数量和取值范围。先在两边的会话中执行 `SET TIMEZONE TO 'UTC'`，使小时对齐。如果 PostgreSQL 中是 `timestamp` 列，将 `ts` 替换为 `ts AT TIME ZONE 'Asia/Shanghai'`：

```sql
SELECT date_trunc('hour', ts) AS h, count(*), count(temperature), min(temperature), max(temperature)
FROM device_readings
GROUP BY h
ORDER BY h;
```

切换读流量期间保持双写，这样随时可以切回 PostgreSQL。读流量全部切换到 GreptimeDB 后，再停止写入 PostgreSQL。

如需更详细的迁移方案或示例脚本，请在 [GreptimeDB 官方社区](https://github.com/orgs/GreptimeTeam/discussions)提供表结构和数据量信息，也可以在 [Greptime Slack](https://greptime.cn/slack) 中交流。
