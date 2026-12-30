---
keywords: [Region 统计信息, REGION_STATISTICS 表, 总行数, 磁盘大小, 查询统计, 近似值]
description: REGION_STATISTICS 表提供关于某个 Region 统计信息的详细数据，包括总行数、写入与查询计数、磁盘大小等。
---

# REGION_STATISTICS

`REGION_STATISTICS` 表提供了关于某个 Region 统计信息的详细数据，包括总行数、磁盘大小等。这些统计信息都是近似值。
```sql
USE INFORMATION_SCHEMA;
DESC REGION_STATISTICS;
```

输出如下：

```text
+--------------------------+----------------------+------+------+---------+---------------+
| Column                   | Type                 | Key  | Null | Default | Semantic Type |
+--------------------------+----------------------+------+------+---------+---------------+
| region_id                | UInt64               |      | NO   |         | FIELD         |
| table_id                 | UInt32               |      | NO   |         | FIELD         |
| region_number            | UInt32               |      | NO   |         | FIELD         |
| region_rows              | UInt64               |      | YES  |         | FIELD         |
| written_bytes_since_open | UInt64               |      | YES  |         | FIELD         |
| query_cpu_time_millis    | UInt64               |      | YES  |         | FIELD         |
| query_scanned_bytes      | UInt64               |      | YES  |         | FIELD         |
| disk_size                | UInt64               |      | YES  |         | FIELD         |
| memtable_size            | UInt64               |      | YES  |         | FIELD         |
| manifest_size            | UInt64               |      | YES  |         | FIELD         |
| sst_size                 | UInt64               |      | YES  |         | FIELD         |
| sst_num                  | UInt64               |      | YES  |         | FIELD         |
| index_size               | UInt64               |      | YES  |         | FIELD         |
| engine                   | String               |      | YES  |         | FIELD         |
| region_role              | String               |      | YES  |         | FIELD         |
| min_timestamp            | TimestampMillisecond |      | YES  |         | FIELD         |
| max_timestamp            | TimestampMillisecond |      | YES  |         | FIELD         |
| compaction_progress      | Float64              |      | YES  |         | FIELD         |
+--------------------------+----------------------+------+------+---------+---------------+
```

`REGION_STATISTICS` 表中的字段描述如下：

- `region_id`: Region 的 ID。
- `table_id`: 表的 ID。
- `region_number`: Region 在表中的编号。
- `region_rows`: Region 中的记录行数。它包括该 Region 自有 SST 文件中的行数以及 memtable 中的行数，不包含引用其他 Region SST 文件中的行数。
- `written_bytes_since_open`: Region 自打开以来写入的字节数。
- `query_cpu_time_millis`: Region 自打开以来累计的查询 CPU 时间，单位为毫秒。
- `query_scanned_bytes`: Region 自打开以来查询累计扫描的字节数。
- `disk_size`: Region 中数据文件的总大小，包括数据、索引及元信息等。
- `memtable_size`: Region 中内存 memtables 的总大小。
- `manifest_size`: Region 中元信息 manifest 文件的总大小。
- `sst_size`: Region 自有 SST 文件的总大小，不包含引用其他 Region 的 SST 文件。
- `sst_num`: Region 自有 SST 文件的总数量，不包含引用其他 Region 的 SST 文件。
- `index_size`: Region 自有索引文件的总大小，不包含引用其他 Region 的 SST 索引文件。
- `engine`: Region 的引擎类型，可以是 `mito` 或 `metric`。
- `region_role`: Region 的角色，可以是 `Leader` 或 `Follower`。
- `min_timestamp`: Region 中数据的最早时间戳，精度为毫秒。
- `max_timestamp`: Region 中数据的最晚时间戳，精度为毫秒。
- `compaction_progress`: Region 的数据文件中已由 compaction 合并到 level 1 的字节占比，范围为 `0.0` 到 `1.0`。按时间窗口查看见 [`COMPACTION_PROGRESS`](./compaction-progress.md)。

获取某张表的 Region 统计信息如下：

```sql
SELECT r.* FROM REGION_STATISTICS r LEFT JOIN TABLES t on r.table_id = t.table_id
WHERE t.table_name = 'system_metrics';
```

输出：
```text
+---------------+----------+---------------+-------------+--------------------------+-----------------------+---------------------+-----------+---------------+---------------+----------+---------+------------+--------+-------------+-------------------------+-------------------------+---------------------+
| region_id     | table_id | region_number | region_rows | written_bytes_since_open | query_cpu_time_millis | query_scanned_bytes | disk_size | memtable_size | manifest_size | sst_size | sst_num | index_size | engine | region_role | min_timestamp           | max_timestamp           | compaction_progress |
+---------------+----------+---------------+-------------+--------------------------+-----------------------+---------------------+-----------+---------------+---------------+----------+---------+------------+--------+-------------+-------------------------+-------------------------+---------------------+
| 4398046511104 |     1024 |             0 |           8 |                      515 |                     0 |                   0 |      7746 |             0 |          2180 |     5566 |       1 |          0 | mito   | Leader      | 2022-11-03 03:39:57.450 | 2022-11-03 03:39:58.150 |                   0 |
+---------------+----------+---------------+-------------+--------------------------+-----------------------+---------------------+-----------+---------------+---------------+----------+---------+------------+--------+-------------+-------------------------+-------------------------+---------------------+
```
