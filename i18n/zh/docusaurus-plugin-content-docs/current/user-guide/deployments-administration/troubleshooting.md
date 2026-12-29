---
keywords: [问题排查, 错误信息, Table not found, 鉴权失败, 写入阻塞, OffsetOutOfRange, Region 错误, 慢查询]
description: 按现象排查 GreptimeDB 的问题，列出完整的错误信息、检查方法和解决办法。
---

# 问题排查

本文按现象组织。用看到的错误信息在本页搜索，然后按步骤检查和处理。

## 收集信息

- **错误信息**：HTTP 客户端会收到 `code` 和 `error` 字段。`Internal error: <code>` 不包含具体原因，详细信息在 Frontend 日志中。
- **日志**：日志位置和重要日志参见[关键日志](/user-guide/deployments-administration/monitoring/key-logs.md)。
- **节点状态**：

  ```sql
  SELECT peer_id, peer_type, peer_addr, version, node_status
  FROM information_schema.cluster_info;
  ```

- **Region 状态**：

  ```sql
  SELECT region_id, peer_id, is_leader, status
  FROM information_schema.region_peers;
  ```

提交 [issue](https://github.com/GreptimeTeam/greptimedb/issues) 时，请附上版本号、错误日志和以上查询的结果。

## 连接和鉴权

### 登录失败

**现象**：客户端收到以下错误之一。

| 错误信息 | 协议 | 原因 |
| --- | --- | --- |
| `User not found, username: ...` | HTTP | 用户文件中没有该用户 |
| `Username and password does not match, username: ...` | HTTP | 密码错误 |
| `Not found http or grpc authorization header` | HTTP | 请求中没有 `Authorization` 头 |
| `Not found influx http authorization info` | InfluxDB 行协议 | 请求中没有凭证 |
| `ERROR 1698 (28000): Authenticate failed, user: "..."` | MySQL | 用户不存在或密码错误 |
| `password authentication failed` | PostgreSQL | 用户不存在或密码错误 |
| `User is not authorized to perform this action` | 所有协议 | 用户的权限模式不允许执行该语句，例如 `ro` 用户执行写入 |

**检查**：直接发送请求测试凭证。指标 `greptime_servers_auth_failure_count` 按 `code` 标签统计失败次数。

```bash
curl -u '<user>:<password>' 'http://<host>:4000/v1/sql' -d 'sql=SELECT 1'
```

**解决**：修正客户端中的凭证，或[用户文件](/user-guide/deployments-administration/authentication/static.md)中的记录。用户文件中格式错误的行会被跳过，并在服务端日志中产生告警。使用 `static_user_provider` 时，修改文件后需要重启进程。

### 连接被拒绝

**检查**：服务默认监听 `127.0.0.1`，远程客户端无法连接。在 Kubernetes 上，Service 提供 HTTP `4000`、gRPC `4001`、MySQL `4002` 和 PostgreSQL `4003` 端口。

**解决**：设置对应协议的监听地址，例如 `mysql.addr = "0.0.0.0:4002"`。监听公网接口之前，先[启用鉴权并限制访问](/user-guide/deployments-administration/security.md)。

## SQL 和文件错误

### `Table not found`

**现象**：`Failed to plan SQL: Table not found: greptime.public.my_table`

**检查**：错误信息中包含 GreptimeDB 查找的 catalog、数据库和表名，将其与已有的表比较：

```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_name = 'my_table';
```

**解决**：

- 如果表在其他数据库中，在连接中指定数据库、设置 HTTP API 的 `db` 参数，或使用 `my_database.my_table`。
- 如果表名包含大写字母或特殊字符，需要加引号。
- 如果错误出现在恢复元数据之后，参见[表元数据修复](/user-guide/deployments-administration/maintenance/table-reconciliation.md)。

### `outside the configured copy root`

**现象**：`COPY` 语句或外部表返回以下错误：

```text
Local filesystem path '/tmp/x.parquet' is outside the configured copy root or is unsafe: absolute path is outside the configured copy root; use a path relative to the copy root or use S3, OSS, GCS, or AzBlob
```

**检查**：SQL 语句只能访问 `storage.copy_root` 下的本地文件，默认路径为 `<data_home>/copy`。

**解决**：将文件移动到 copy root 下并使用相对路径，或设置 `storage.copy_root`，或使用对象存储。参见[迁移本地 SQL 文件访问](/user-guide/deployments-administration/migrate-local-sql-file-access.md)。

<AnchorAlias id="创建-flow-失败" />

### 创建 Flow 失败

**检查**：集群中的 Flow 运行在 Flownode 上，确认至少有一个 Flownode 已注册：

```sql
SELECT * FROM information_schema.cluster_info WHERE peer_type = 'FLOWNODE';
```

**解决**：

- 如果没有 Flownode，需要先部署。使用 Helm 时设置 `flownode.enabled: true`。
- 如果错误为 `SQL batching flow without a time-window expression must specify EVAL INTERVAL to run as an explicit full-query flow`，在查询中加入时间窗口，或添加 `EVAL INTERVAL` 子句。参见[管理 Flow](/user-guide/flow-computation/manage-flow.md)。
- 其他错误请查看 Metasrv 和 Flownode 的日志。

## 写入

<AnchorAlias id="写入吞吐低" />

### 写入变慢、阻塞或被拒绝

**现象**：写入延迟升高，或客户端收到 `Engine write buffer is full, rejecting write requests of region ...`。

**检查**：

1. 在 [Grafana 大盘](/user-guide/deployments-administration/monitoring/overview.md)中查看 `Write Rejects and Stalls` 和 `Write Buffer per Instance` 面板。`greptime_mito_write_stalling_count` 持续大于 `0`，说明 flush 跟不上写入速度。
2. 查看 `Flush OPS per Instance` 和 `Flush and Compaction Failures`。如果 flush 失败，先解决存储错误。
3. 比较各 Region 的写入量：

   ```sql
   SELECT region_id, written_bytes_since_open, memtable_size
   FROM information_schema.region_statistics
   ORDER BY written_bytes_since_open DESC
   LIMIT 10;
   ```

**解决**：

- 如果大部分写入集中在一个 Region，[对表进行分区](/user-guide/deployments-administration/manage-data/table-sharding.md)或调整分区规则。
- 如果 flush 很快但次数频繁，增大 `global_write_buffer_size`。
- 如果 flush 很慢，检查对象存储延迟和磁盘吞吐。
- 如果客户端每个请求只写一行，改为批量写入。

相关阈值和配置参见[性能调优技巧](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#诊断-datanode-写入压力)。

### 请求返回 `Request memory limit exceeded`

**检查**：正在处理的写入请求超出了 `max_in_flight_write_bytes`。指标 `greptime_servers_request_memory_rejected_total` 统计被拒绝的次数。

**解决**：减小批次或降低写入并发。如果进程仍有空闲内存，可以调高[写入内存限制](/user-guide/deployments-administration/configuration.md#写入内存限制选项)。

## 查询

<AnchorAlias id="查询耗时高" />
<AnchorAlias id="缓存写满" />

### 查询慢

**检查**：

1. 在[慢查询日志](/user-guide/deployments-administration/monitoring/slow-query.md)中找到对应的语句。
2. 使用 `EXPLAIN ANALYZE VERBOSE` 执行该语句，输出中包含各阶段的耗时、行数和文件数。
3. 在大盘中查看 `Read Stage P99 and Avg per Instance` 和 `Cached Bytes per Instance`。

**解决**：

- 查询大表时，始终加上时间索引列的过滤条件。
- 如果按某一列过滤时读取了大量行，为该列[添加索引](/user-guide/manage-data/data-index.md)。
- 如果表中有大量小文件，检查 [compaction](/user-guide/deployments-administration/manage-data/compaction.md)。
- 如果高频查询读取的数据超出缓存容量，[增大缓存](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#增大缓存大小)。

### `Too many files to read concurrently`

**现象**：`Too many files to read concurrently: 512, max allowed: 384`

**检查**：扫描读取的文件数超过了 `max_concurrent_scan_files`。该限制在关闭 `scan_memory_limit`（设为 `0` 或 `unlimited`）时生效，也适用于扫描内存限制未覆盖的扫描。

```sql
SELECT region_id, sst_num
FROM information_schema.region_statistics
ORDER BY sst_num DESC
LIMIT 10;
```

**解决**：

- 缩小查询的时间范围。
- 如果 `sst_num` 较高，[执行 compaction](/user-guide/deployments-administration/manage-data/compaction.md)。
- 如果关闭了 `scan_memory_limit`，重新启用。默认值为内存的 `30%`。

诊断和 compaction 的具体步骤参见[常见问题](/faq-and-others/faq.md#查询报-too-many-files-to-read-concurrently-怎么处理)。

### 查询超出内存限制

**现象**：查询返回以下错误之一：

- `Exceeded memory limit: ... requested, ... used globally`：扫描超出了 `region_engine.mito.scan_memory_limit`。
- `Resources exhausted: Additional allocation failed ...`：排序、聚合或 join 超出了 `query.memory_pool_size`。

**解决**：只查询需要的列，缩小时间范围，或将查询拆分。如果节点仍有空闲内存，调高错误信息对应的限制。参见[扫描内存计量](/user-guide/deployments-administration/configuration/region-engine.md#扫描内存计量)和[查询选项](/user-guide/deployments-administration/configuration.md#查询选项)。

## 资源使用

<AnchorAlias id="查看-cpu-和-memory-负载" />
<AnchorAlias id="写入内存消耗过高" />

### 内存占用高或进程被 OOMKilled

**检查**：

1. 将进程的常驻内存与容器限制进行比较，持续超过 85% 时需要处理。
2. 查看 `Write Buffer per Instance` 和 `Cached Bytes per Instance`，确定增长的部分。
3. 在慢查询日志中查找内存峰值期间的大查询。

**解决**：

- 如果写缓冲区增长，先检查 [flush](#写入变慢阻塞或被拒绝)。对于日志和 trace，将 `trace_id` 等高基数标识符放在带索引的 field 列中，并保持主键简短。参见[表结构设计](/user-guide/deployments-administration/performance-tuning/design-table.md)。
- 如果缓存占用过多内存，减小 `page_cache_size` 等缓存配置。
- 如果峰值由查询引起，设置 `query.memory_pool_size`。
- 如果负载已超出节点能力，增加 Datanode 或内存。

### CPU 使用率达到上限

**检查**：容器达到 CPU limit 后会被 Kubernetes 限流，所有请求都会变慢。

**解决**：调高 CPU limit 或增加副本。[采集 CPU profile](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#cpu-profiling) 可以确定 CPU 的消耗来源。

## 存储

<AnchorAlias id="对象存储配置问题" />
<AnchorAlias id="对象存储耗时" />

### 对象存储错误

**现象**：Datanode 或单机版无法启动，日志中包含 `Failed to run object storage probe for provider 'S3' at step 'write'`。运行期间，flush 失败并返回 `Failed to upload file, region_id: ...`。

**检查**：错误信息下方的几行包含对象存储返回的错误，例如 `InvalidBucketName`、`AccessDenied` 或 `Connection refused`。延迟问题可以查看大盘 `Object Store` 区域的面板。

**解决**：

- 检查 bucket 名称、地域、endpoint 和凭证。
- 授予 GreptimeDB 所需的权限。以 S3 为例：

  ```txt
  "s3:PutObject",
  "s3:ListBucket",
  "s3:GetObject",
  "s3:DeleteObject"
  ```

  启动检查会在存储根目录的 `.greptime_probe/` 下写入、读取并删除一个对象。
- 使用腾讯云 COS 的 S3 兼容 API 时，由于腾讯云[禁用了 path-style 域名](https://cloud.tencent.com/document/product/436/102489)，需要设置 `enable_virtual_host_style = true`。

尚未 flush 的数据保留在 WAL 和内存中，存储错误解决后 flush 会恢复正常。

### Kafka `OffsetOutOfRange`

**现象**：使用 Remote WAL 的 Datanode 无法启动或无法打开 Region，日志中包含：

```text
Failed to read a record from Kafka, topic: greptimedb_wal_topic_0
ServerError { protocol_error: OffsetOutOfRange, ... }
```

**检查**：GreptimeDB 完成 flush 之前，Kafka 已经删除了 WAL 记录，通常由 topic 的保留策略引起。被删除的记录无法从 Kafka 找回。

**解决**：

1. 如果 Kafka 的备份或镜像中仍有这些记录，恢复 topic 并重启 Datanode。
2. 否则，在 Datanode 的 `[wal]` 中设置 `overwrite_entry_start_id = true` 并重启，Datanode 会从现存最早的记录开始回放。被删除记录中未 flush 的写入会丢失，如有需要，从数据源重新写入。
3. Region 打开后，向每个受影响的 Region 写入新数据，并用 [`ADMIN flush_table`](/reference/sql/admin.md) flush 所属的表。对于分区表，新数据要覆盖每个受影响 Region 对应的分区。

   使用 Metric Engine 时，只写入已有的逻辑表还不够，因为每个物理 Region 在 WAL 中还有元数据。请在受影响的物理表上新建一张临时逻辑表，写入覆盖受影响分区的数据，再 flush 物理表。如果物理表有分区，逻辑表需要包含分区列：

   ```sql no-run
   CREATE TABLE wal_reset (
     ts TIMESTAMP TIME INDEX,
     val DOUBLE,
     host STRING PRIMARY KEY
   ) ENGINE = metric WITH ('on_physical_table' = 'greptime_physical_table');

   INSERT INTO wal_reset (ts, val, host) VALUES (now(), 0, 'host1');

   ADMIN flush_table('greptime_physical_table');

   DROP TABLE wal_reset;
   ```

4. 将 `overwrite_entry_start_id` 改回 `false` 并重启 Datanode，这样以后 WAL 再出现缺失时，Datanode 会报错。如果仍然出现 `OffsetOutOfRange`，说明有 Region 遗漏，将该项重新设为 `true`，对该 Region 重复第 3 步。
5. 使用 Metric Engine 时，查询故障前不久创建或修改过的逻辑表，它们的定义可能在被删除的记录中。如果查询返回 `RegionId ... not found` 或 `No field named ...`，对数据库执行[表元数据修复](/user-guide/deployments-administration/maintenance/table-reconciliation.md)：

   ```sql no-run
   ADMIN reconcile_database('public');
   ```

   等待 `ADMIN procedure_state('<procedure_id>')` 返回 `Done`，此时缺失的逻辑表已在物理表中重新创建。如果丢失的是列定义，修复会从表中移除该列，需要用 `ALTER TABLE` 重新添加。最后重新写入丢失的数据。
6. 按照 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#注意事项与限制)修正 WAL topic 的保留策略。

### Kafka 不可用

**现象**：写入等待或超时，Datanode 日志中包含 `Failed to connect to broker` 或 `Failed to get the latest offset, topic: ...`。查询不受影响。

**解决**：恢复 Kafka broker，写入会自动恢复，不需要重启 GreptimeDB。客户端超时的写入仍可能已经生效，向 append-only 表重新发送之前，先查询这些行是否存在。

## 集群

### 元数据存储无法访问

**现象**：请求返回 `Internal error: 1003` 或 `Unsupported operation: get stream from a distributed table`，DDL 语句失败。Metasrv 日志中包含以下信息之一：

- `Failed to connect to Etcd` 或 `Failed to execute via Etcd`
- `Failed to create mysql pool`
- `Failed to create connection pool for Postgres`
- `Metasrv has no leader at this moment`

**检查**：没有 Metasrv leader 时，Datanode 无法续租 Region。大约 10 秒后写入开始失败，Datanode 日志中出现 `lease is expired, convert region to follower`。近期访问过的表仍可查询，直到 Frontend 缓存的元数据过期。

1. 确认元数据存储正在运行，并且 Metasrv 能够使用配置的地址和凭证连接。
2. 确认至少有一个 Metasrv 正在运行，并且 Datanode 和 Frontend 能够访问它的 gRPC 端口（默认 `3002`）。

**解决**：恢复元数据存储或网络，集群会自动恢复，不需要重启，数据文件和 WAL 不受影响。如果元数据已经丢失，按照[从元数据快照恢复集群](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md)处理。

### `The requested meta node is not leader`

**现象**：Metasrv 的管理请求返回 HTTP `503` 和该错误信息。

**解决**：将请求发送到 leader。在任意 Metasrv 上请求 `GET /admin/leader`，可以得到 leader 的 gRPC 地址。

### Datanode 无法启动

**检查**：查看进程退出前最后几行 `ERROR` 日志，并在下表中查找对应的错误信息：

| 错误信息 | 参见 |
| --- | --- |
| `Failed to run object storage probe` | [对象存储错误](#对象存储错误) |
| `OffsetOutOfRange` | [Kafka `OffsetOutOfRange`](#kafka-offsetoutofrange) |
| `Empty region directory`、`is corrupted` | [Region 错误](#region-错误) |
| `Ask leader timeout`、`No leader, should ask leader first` | [元数据存储无法访问](#元数据存储无法访问) |

### Region 错误

| 错误信息 | 原因 | 解决办法 |
| --- | --- | --- |
| `Empty region directory, region_id: ..., region_dir: ...` | 元数据中存在某个 Region，但它的数据已不存在，通常出现在恢复元数据之后 | 在[恢复模式](/user-guide/deployments-administration/maintenance/recovery-mode.md)下启动 Datanode，然后[修复表元数据](/user-guide/deployments-administration/maintenance/table-reconciliation.md) |
| `Region ... is corrupted, reason: ...` | Region 的文件与元数据不一致。恢复元数据之后，新表可能重复使用了已有的表 ID | 停止 DDL 和写入，检查[待分配表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md) |
| `Failed to request datanode, required: 1, but only 0 available` | Metasrv 上没有存活的 Datanode，因此无法建表 | 启动 Datanode，并检查它与 Metasrv 之间的连接 |

### `Manager is pasued`

**现象**：DDL 或 `ADMIN` 语句返回该错误。拼写与服务端返回的信息一致。

**解决**：Procedure Manager 处于暂停状态。需要暂停的维护操作完成后[恢复 Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md#恢复-procedure-manager)，等待 10 秒后重试。
