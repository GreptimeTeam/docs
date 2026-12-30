---
keywords: [compaction progress, time window, level 0, level 1, SST files, INFORMATION_SCHEMA]
description: Shows how much data in each Region and time window compaction has moved from level 0 to level 1.
---

# COMPACTION_PROGRESS

The `COMPACTION_PROGRESS` table shows how much of the data in each Region and time window has been compacted from level 0 to level 1. To inspect running tasks, use [`COMPACTION_TASKS`](./compaction-tasks.md).

```sql
USE INFORMATION_SCHEMA;
DESC COMPACTION_PROGRESS;
```

The output is as follows:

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

Fields in the `COMPACTION_PROGRESS` table are described as follows:

- `region_id`: The ID of the physical Region.
- `table_id`: The ID of the physical table. Join with [`TABLES`](./tables.md) to find its name.
- `node_id`: The ID of the Datanode that hosts the Region; `0` in standalone mode.
- `window_start`: The start of the time window, inclusive.
- `window_end`: The end of the time window, exclusive.
- `window_seconds`: The length of the time window in seconds.
- `l0_files`, `l0_bytes`: The number and total size of the level 0 files in the window.
- `l1_files`, `l1_bytes`: The number and total size of the level 1 files in the window.
- `compaction_progress`: `l1_bytes / (l0_bytes + l1_bytes)`, from `0.0` to `1.0`. It is a share of bytes, not the completion percentage of a running task. A window can stay below `1.0` when no compaction is needed.
- `is_compacting`: Whether a compaction is processing files in the window.
- `region_role`: The role of the Region, such as `Leader` or `Follower`.
- `window_start_seconds`: The start of the time window as a Unix timestamp in seconds.

Each file belongs to the window that contains its latest timestamp. Data that has not been flushed is not included.

For example, the following query shows the progress of the table `cp_demo`, which has a one-hour compaction window:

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
