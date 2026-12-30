---
keywords: [compaction 进度, 时间窗口, level 0, level 1, SST 文件, INFORMATION_SCHEMA]
description: 查看各 Region 在每个时间窗口内有多少数据已由 compaction 从 level 0 合并到 level 1。
---

# COMPACTION_PROGRESS

`COMPACTION_PROGRESS` 表显示各 Region 在每个时间窗口内有多少数据已从 level 0 合并到 level 1。如需查看正在运行的任务，请使用 [`COMPACTION_TASKS`](./compaction-tasks.md)。

```sql
USE INFORMATION_SCHEMA;
DESC COMPACTION_PROGRESS;
```

输出如下：

```text
+----------------------+---------------------+-----+------+---------+---------------+
| Column               | Type                | Key | Null | Default | Semantic Type |
+----------------------+---------------------+-----+------+---------+---------------+
| region_id            | UInt64              |     | NO   |         | FIELD         |
| table_id             | UInt32              |     | NO   |         | FIELD         |
| node_id              | UInt64              |     | YES  |         | FIELD         |
| window_start         | TimestampNanosecond |     | YES  |         | FIELD         |
| window_end           | TimestampNanosecond |     | YES  |         | FIELD         |
| window_seconds       | Int64               |     | NO   |         | FIELD         |
| l0_files             | UInt64              |     | NO   |         | FIELD         |
| l0_bytes             | UInt64              |     | NO   |         | FIELD         |
| l1_files             | UInt64              |     | NO   |         | FIELD         |
| l1_bytes             | UInt64              |     | NO   |         | FIELD         |
| compaction_progress  | Float64             |     | NO   |         | FIELD         |
| is_compacting        | Boolean             |     | NO   |         | FIELD         |
| region_role          | String              |     | NO   |         | FIELD         |
| window_start_seconds | Int64               |     | NO   |         | FIELD         |
+----------------------+---------------------+-----+------+---------+---------------+
```

`COMPACTION_PROGRESS` 表中的字段描述如下：

- `region_id`：物理 Region 的 ID。
- `table_id`：物理表的 ID。与 [`TABLES`](./tables.md) 关联可以查到表名。
- `node_id`：Region 所在 Datanode 的 ID，单机模式下为 `0`。
- `window_start`：时间窗口的起点（包含）。
- `window_end`：时间窗口的终点（不包含）。
- `window_seconds`：时间窗口的长度，单位为秒。
- `l0_files`、`l0_bytes`：窗口内 level 0 文件的数量和总大小。
- `l1_files`、`l1_bytes`：窗口内 level 1 文件的数量和总大小。
- `compaction_progress`：`l1_bytes / (l0_bytes + l1_bytes)`，范围为 `0.0` 到 `1.0`。该值是字节占比，不是任务的完成百分比。没有需要执行的 compaction 时，该值也可能小于 `1.0`。
- `is_compacting`：是否有 compaction 正在处理该窗口内的文件。
- `region_role`：Region 的角色，例如 `Leader` 或 `Follower`。
- `window_start_seconds`：时间窗口起点的 Unix 时间戳，单位为秒。

每个文件按其最晚的时间戳归入一个窗口。尚未 flush 的数据不计入。

例如，以下查询显示表 `cp_demo` 的合并进度，该表的 compaction 窗口为 1 小时：

```sql no-run
SELECT p.window_start, p.window_end, p.l0_files, p.l0_bytes, p.l1_files, p.l1_bytes, p.compaction_progress
FROM information_schema.compaction_progress p
JOIN information_schema.tables t ON p.table_id = t.table_id
WHERE t.table_name = 'cp_demo'
ORDER BY p.window_start;
```

```text
+---------------------+---------------------+----------+----------+----------+----------+---------------------+
| window_start        | window_end          | l0_files | l0_bytes | l1_files | l1_bytes | compaction_progress |
+---------------------+---------------------+----------+----------+----------+----------+---------------------+
| 2026-12-01 00:00:00 | 2026-12-01 01:00:00 |        0 |        0 |        1 |     3404 |                   1 |
| 2026-12-01 01:00:00 | 2026-12-01 02:00:00 |        1 |     3373 |        0 |        0 |                   0 |
+---------------------+---------------------+----------+----------+----------+----------+---------------------+
```
