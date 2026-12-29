---
keywords: [Flow 任务信息, FLOWS 表, 任务定义, 过期时间, 源表 id]
description: FLOWS 表提供 Flow 任务的相关信息。
---

# FLOWS
`Flows` 表提供了 Flow 任务的相关信息。

```sql
DESC TABLE INFORMATION_SCHEMA.FLOWS;
```

```text
+---------------------+----------------------+------+------+---------+---------------+
| Column              | Type                 | Key  | Null | Default | Semantic Type |
+---------------------+----------------------+------+------+---------+---------------+
| flow_name           | String               |      | NO   |         | FIELD         |
| flow_id             | UInt32               |      | NO   |         | FIELD         |
| state_size          | UInt64               |      | YES  |         | FIELD         |
| table_catalog       | String               |      | NO   |         | FIELD         |
| flow_definition     | String               |      | NO   |         | FIELD         |
| comment             | String               |      | YES  |         | FIELD         |
| expire_after        | Int64                |      | YES  |         | FIELD         |
| source_table_ids    | String               |      | YES  |         | FIELD         |
| sink_table_name     | String               |      | NO   |         | FIELD         |
| flownode_ids        | String               |      | YES  |         | FIELD         |
| options             | String               |      | YES  |         | FIELD         |
| created_time        | TimestampMillisecond |      | NO   |         | FIELD         |
| updated_time        | TimestampMillisecond |      | NO   |         | FIELD         |
| last_execution_time | TimestampMillisecond |      | YES  |         | FIELD         |
| source_table_names  | String               |      | YES  |         | FIELD         |
| flownode_addrs      | String               |      | YES  |         | FIELD         |
+---------------------+----------------------+------+------+---------+---------------+
```

表中的列：

* `flow_name`: Flow 任务的名称。
* `flow_id`: Flow 任务的 id。
* `state_size`: Flow 任务在内存中的状态大小，单位为字节。没有统计信息时为 `NULL`。参见 [`FLOW_STATISTICS`](./flow-statistics.md)。
* `table_catalog`: 该 Flow 所属的目录，命名为 `table_catalog` 以保持与 `INFORMATION_SCHEMA` 标准一致。
* `flow_definition`: Flow 任务的定义，是用于创建 Flow 任务的 SQL 语句。
* `comment`: Flow 任务的注释。
* `expire_after`: Flow 任务的保留时长，单位为秒。
* `source_table_ids`: Flow 任务的源表 id。
* `sink_table_name`: Flow 任务的目标表名称。
* `flownode_ids`: Flow 任务使用的 flownode id。
* `options`: Flow 任务的其他额外选项。
* `created_time`: Flow 任务的创建时间。
* `updated_time`: Flow 任务最近一次更新的时间。
* `last_execution_time`: 最近一次执行的时间。尚无执行记录时为 `NULL`。
* `source_table_names`: 源表的完整名称，以逗号分隔。
* `flownode_addrs`: Flow 任务所用 flownode 的地址，格式为 JSON 对象。单机部署中为 `NULL`。