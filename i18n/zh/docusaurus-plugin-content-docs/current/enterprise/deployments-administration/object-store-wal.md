---
keywords: [企业版, 集群, 对象存储 WAL, S3, Region 迁移, Region Failover, 预览]
description: 介绍如何在 GreptimeDB 企业版集群中配置对象存储 WAL，包括部署要求、应避免的元数据操作，以及预览阶段的已知限制。
---

# 集群模式的对象存储 WAL

:::warning 预览功能

集群模式的对象存储 WAL 是 GreptimeDB 企业版的预览功能，只能用于新集群。集群使用过它之后，不能降级到不支持该功能的版本。

:::

使用对象存储 WAL 时，集群把 WAL 存放在 S3 等对象存储中。Datanode 既不需要为 WAL 准备本地持久卷，也不需要 Kafka 集群；[Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) 和 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) 可以恢复尚未 flush 的写入。

本文只介绍集群模式特有的内容。受支持的对象存储、持久性模式、攒批、请求成本和数据损坏的处理，参见[对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md)。

## 工作方式

- 每个 Datanode 在 `<prefix>/datanodes/<node_id>/epochs/0/` 下写入和回收自己的 WAL。所有 Datanode 使用同一个对象存储位置和 `prefix`。
- Region 移动时，新 Datanode 从原 Datanode 的目录读取该 Region 尚未 flush 的写入，即 WAL 尾部。Metasrv 负责协调租约、迁移和故障切换。如果原 Datanode 没有完成交接，Metasrv 会等它的租约过期，再由另一个 Datanode 接管。使用默认的 `heartbeat_interval` 时，租约为 10 秒。
- 移动完成后，数据 Region 立即接受写入，并在后台回放 WAL 尾部。回放完成之前，该 Region 拒绝读取。
- Metric Engine 表的元数据 Region 恢复完成后才可写，因此没有后台回放。
- 新 Datanode 回放完 WAL 尾部后，原 Datanode 在后台删除对应的 WAL 数据，每 60 秒检查一次。

## 配置

请在创建任何表之前，为 Metasrv 和每个 Datanode 设置相同的 `provider` 和 `prefix`。

Metasrv：

```toml
# 可选。Datanode 故障时把 Region 切换到其他节点，默认为 false。
enable_region_failover = true

[wal]
provider = "experimental_object_store"
prefix = "wal"
```

每个 Datanode：

```toml
[wal]
provider = "experimental_object_store"
prefix = "wal"
# 留空表示使用 [storage] 中的默认对象存储。
storage_provider = ""
ack_mode = "durable"

[storage]
type = "S3"
bucket = "<bucket>"
root = "<root>"
# 补充对象存储的 region、endpoint 和凭证。
```

:::warning 注意

- **所有节点的 `prefix` 相同**：Metasrv 和所有 Datanode 必须使用相同的 `prefix`。不要为每个节点设置不同的 `prefix`，GreptimeDB 会自动加上节点 ID。
- **所有 Datanode 的对象存储位置相同**：在每个 Datanode 上，`storage_provider` 选中的存储必须使用相同的 bucket 和 root。

配置不一致时，Region 无法打开，或者迁移、故障切换、WAL 尾部回放持续失败。

:::

Metasrv 只读取 `prefix`，不访问 WAL 文件，因此也可以直接使用与 Datanode 相同的 `[wal]` 配置。默认值为 `prefix = "wal"`、`storage_provider = ""` 和 `ack_mode = "durable"`。Datanode 的其他选项参见[选项](/user-guide/deployments-administration/wal/object-store-wal.md#选项)。

使用这种 WAL 时，Region Failover 不需要设置 `allow_region_failover_on_local_wal`。

## 部署要求

不满足以下要求，可能丢失已确认的写入，或导致 Region 不可用。

### 对象存储

- **受支持的存储**：对象存储必须支持条件创建、强一致的列举（LIST）和写后读一致性。请使用[受支持的对象存储](/user-guide/deployments-administration/wal/object-store-wal.md#受支持的对象存储)，并使用未开启版本控制的 bucket。不要使用 Google Cloud Storage 的 S3 兼容端点，也不要使用 HDFS。每个 Datanode 启动时会检查 WAL 存储是否支持条件创建，但不会检查一致性。
- **表数据的存储**：如果 WAL 和表数据存放在不同的存储中，表数据的存储也必须满足上述要求。GreptimeDB 启动时不检查这一点。
- **权限**：每个 Datanode 都需要整个 `<prefix>/` 的读、写、列举和删除权限，包括其他 Datanode 的目录。
- **每个集群使用独立的位置**：不要让两个集群，或者一个集群和一个单机实例，使用相同的存储位置和 `prefix`。

### 集群和 Datanode

- **只用于新集群**：请在创建集群时就选定这种 WAL。
- **每个节点 ID 只能有一个进程**：旧进程退出之后，才能用相同的节点 ID 启动新进程。Kubernetes StatefulSet 可以保证这一点，但强制删除 Pod 时除外；Deployment 的滚动更新不能保证。如果节点失联，请先确认它已经断电或被隔离。新旧进程同时运行，可能丢失已确认的写入、使新进程的 WAL 停止工作，或导致 Datanode 无法启动。如果 `greptime_logstore_object_store_wal_poisoned_total` 增长，请先确认旧进程已经退出，再重启 Datanode。
- **优雅停机**：请留出足够的时间，让 Datanode 把内存中的 WAL 数据写入对象存储。对象存储没有响应时，停机可能需要约 2 分钟，因此在 Kubernetes 上请把 `terminationGracePeriodSeconds` 设置得比这更长。进程提前被终止时，按崩溃处理。
- **不要挂起 Datanode**：不要让 Datanode 休眠或冻结，也不要从内存快照克隆 Datanode。租约依赖本机的单调时钟，恢复运行的 Datanode 可能在租约过期后仍然确认写入。
- **删除节点的 WAL**：只有在节点已永久下线、它的所有 Region 都已移走，并且没有 Region 还需要回放它的 WAL 尾部时，才能删除该 Datanode 的目录。

### Metasrv 和元数据

- **时钟**：Metasrv 的系统时钟不能向前跳变，否则故障切换可能在旧租约过期之前开始。Metasrv 和 Datanode 的系统时钟相差不能超过 5 分钟。如果 Datanode 启动时的时钟超前更多，Metasrv 会拒绝该节点。
- **只有一个活跃的 Metasrv**：同一时刻只能有一个 Metasrv 发放租约，所有 Metasrv 实例必须使用相同的 `heartbeat_interval`。
- **元数据存储**：元数据存储的读写必须是线性一致的。
- **恢复元数据快照**：执行 `greptime cli meta snapshot restore` 之前，请停止所有 Datanode。如果快照中有任何 Region 的 Leader 与当前不同，请先停止写入并 flush 相关的表，再停止 Datanode。Datanode 运行期间，不要修改 Metasrv 记录的 Datanode epoch。
- **不要手动修改路由**：只通过 [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) 移动 Region，参见下一节。

## 不要手动修改路由

直接修改表路由会跳过 WAL 交接，尚未 flush 的 WAL 尾部可能丢失，而且不报任何错误。

`greptime cli migrate-region-route` 会拒绝使用对象存储 WAL 的表，带 `--dry-run` 时也一样。此时它不会写出快照，并返回 `Unsupported` 错误，其中包含以下内容：

```text
table <table> uses the object-store WAL; use region migration instead
```

[`greptime cli meta`](/reference/command-lines/utilities/metadata-interaction.md) 命令没有这项检查，开源版和企业版的二进制都是如此。**不要对使用对象存储 WAL 的表执行以下命令：**

| 命令 | 风险 |
| --- | --- |
| `greptime cli meta put table route` | 不经过 WAL 交接，直接替换表路由。 |
| `greptime cli meta put key --no-validate` | 可以不经任何校验，直接覆盖表路由和 Datanode 表元数据。 |
| `greptime cli meta del key`、`greptime cli meta del table` | 删除表的元数据。之后 Datanode 可能认为表已被删除，并删除它的 WAL。 |
| 在 Datanode 运行时执行 `greptime cli meta snapshot restore` | 替换正在使用的路由和 Datanode epoch。 |

## 已知限制

### WAL 提供者和版本

- **不能切换**：已有的集群或表不能在这种 WAL 与 `raft_engine`、`kafka` 之间切换，即使事先 flush 过也一样。
- **不能降级**：不支持集群模式对象存储 WAL 的版本，使用该配置会拒绝启动；换成其他 WAL 提供者，也无法打开这些表。

### 持久性

- **`enqueued` 模式可能丢失写入**：Datanode 崩溃或与 Metasrv 失联时，已确认但尚未写入对象存储的数据会丢失。迁移时，如果原 Datanode 没有完成交接、Region 只能被接管，而原 Datanode 的上传又被卡住，也可能丢失这部分数据。如果不能丢失已确认的写入，请使用默认的 `durable` 模式。
- **`skip_wal` 的行**：使用 `skip_wal` 写入的行在 flush 之后才会持久化。有计划的迁移会先 flush 这些行，无法 flush 时会回滚。Datanode 崩溃、与 Metasrv 失联或重新加载 Region 时，这些行可能丢失。

### 回放 WAL 尾部期间

- **拒绝读取**：查询失败，返回可重试的错误 `Region <region_id> still has WAL tails to recover`。有计划的迁移之后，这段时间通常很短；故障切换之后，可能持续几秒到几分钟。只要查询涉及的任意一个 Region 受影响，整个查询就会失败，[读副本](/enterprise/read-replicas/overview.md)上的查询也是如此。如果受影响的是 Metric Engine 的物理 Region，该物理表上所有指标的查询都会失败。客户端应当重试。
- **拒绝部分操作**：`TRUNCATE`、`ADMIN discard_unflushed`、大多数 `ALTER TABLE` 操作、[soft-drop](/enterprise/soft-drop.md) 和 repartition 会失败，并返回可重试的错误。修改表选项，以及添加可为空且没有默认值的列，仍然可以执行。
- **暂停 Compaction 和 GC**：该 Region 不执行 Compaction，SST 文件数量会增加；GC 也不清理它的孤儿文件。
- **回放持续失败**：读取会一直被拒绝，原 Datanode 的 WAL 也无法完全回收。此时 `greptime_mito_tail_replay_failure_total` 增长，Datanode 日志中出现 `Failed to replay the pending WAL tails of region`。GreptimeDB 会持续重试，请先排除故障原因，例如缺少权限。万不得已时，可以执行 `ADMIN discard_pending_tails(<table_name_or_region_id>, <node_id>)`，放弃由 Datanode `<node_id>` 写入的 WAL 尾部。**其中尚未 flush 的写入会永久丢失。**

### 可用性

- **请求限流**：Region 较多的 Datanode 发生故障切换时，多个 Datanode 会同时读取同一个 WAL 目录。Amazon S3 的每个前缀每秒支持约 5,500 次 GET 请求，因此限流可能拖慢回放，延长拒绝读取的时间。
- **暂时拒绝写入**：对象存储限流时，Region 可能与自己之前的元数据更新发生冲突，并重新加载。该 Region 会在几秒到几十秒内拒绝写入，之后自动恢复。如果频繁出现，请检查对象存储是否限流。

### 预览阶段的限制

- **迁移回滚**：如果迁移超时并回滚，而目标 Datanode 仍在完成交接，目标 Datanode 仍可能提交对该 Region manifest 的修改，源 Datanode 随后需要重新加载该 Region。已写入 WAL 的数据会保留，但回滚之后在源 Datanode 上写入的 `skip_wal` 行可能丢失。
- **Repartition**：不要在生产环境中对使用这种 WAL 的表执行 repartition，无论是手动执行还是通过 [Auto Repartition](/enterprise/autopilot/auto-repartition.md)。如果 repartition 失败并回滚，或者表在 repartition 期间有写入，已确认的写入可能丢失，或被旧值覆盖。
