---
keywords: [企业版, 集群, 对象存储 WAL, S3, Region 迁移, Region Failover, 预览]
description: 介绍如何在 GreptimeDB 企业版集群中配置对象存储 WAL，包括部署要求、应避免的元数据操作，以及预览阶段的已知限制。
---

# 集群模式的对象存储 WAL

:::warning 预览功能

集群模式的对象存储 WAL 是 GreptimeDB 企业版的预览功能。它要求 GreptimeDB 企业版基于 GreptimeDB 开源引擎 v1.4 或更高版本构建，26.05 系列不包含该功能。它只能用于新集群。集群使用过它之后，不能降级到不支持该功能的版本。

:::

使用对象存储 WAL 时，集群把 WAL 存放在 S3 等对象存储中。Datanode 既不需要为 WAL 准备本地持久卷，也不需要 Kafka 集群；[Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) 和 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) 可以恢复尚未 flush 的写入。

本文只介绍集群模式特有的内容。受支持的对象存储、持久性模式、攒批、请求成本和数据损坏的处理，参见[对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md)。

## 工作方式

- 每个 Datanode 在 `<prefix>/datanodes/<node_id>/epochs/0/` 下写入和回收自己的 WAL。所有 Datanode 使用同一个对象存储位置和 `prefix`。
- Region 移动时，新 Datanode 从原 Datanode 的目录读取该 Region 尚未 flush 的写入，即 WAL 尾部。Metasrv 负责协调租约、迁移和故障切换。如果原 Datanode 没有完成交接，Metasrv 会等它的租约过期，再由另一个 Datanode 接管。使用默认的 `heartbeat_interval` 时，租约为 10 秒。
- 移动完成后，数据 Region 立即接受写入，并在后台回放 WAL 尾部。回放完成之前，该 Region 拒绝读取。
- Metric Engine 表的元数据 Region 恢复完成后才可写，因此没有后台回放。如果无法读取原 Datanode 的 WAL，该 Region 就无法移动：有计划的迁移会回滚；Datanode 故障之后，物理表的这个 Region 会一直不可用，直到可以读取该 WAL。这种情况下，`ADMIN discard_pending_tails` 不起作用。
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
- **之后不要修改 `prefix`**：每张表一直使用创建时的 `prefix`。如果建表之后再修改，即使所有节点一起改，这些表的 Region 也无法打开，并报错 `Object store WAL prefix mismatch`。
- **所有 Datanode 的对象存储位置相同**：在每个 Datanode 上，`storage_provider` 选中的存储必须使用相同的 bucket 和 root。表数据的存储也必须如此，即使 WAL 使用另一个存储。

配置不一致时，Region 无法打开，或者迁移、故障切换、WAL 尾部回放持续失败。

:::

Metasrv 根据 `provider` 选择 WAL，并为新表记录 `prefix`。它忽略这种 WAL 的其他选项，也不访问 WAL 文件，因此也可以直接使用与 Datanode 相同的 `[wal]` 配置。默认值为 `prefix = "wal"`、`storage_provider = ""` 和 `ack_mode = "durable"`。Datanode 的其他选项参见[选项](/user-guide/deployments-administration/wal/object-store-wal.md#选项)。

使用这种 WAL 时，Region Failover 不需要设置 `allow_region_failover_on_local_wal`。

## 部署要求

不满足以下要求，可能丢失已确认的写入，或导致 Region 不可用。

### 对象存储

- **受支持的存储**：对象存储必须支持条件创建、强一致的列举（LIST）和写后读一致性。请使用[受支持的对象存储](/user-guide/deployments-administration/wal/object-store-wal.md#受支持的对象存储)，并使用未开启版本控制的 bucket。不要使用 Google Cloud Storage 的 S3 兼容端点，也不要使用 HDFS。每个 Datanode 启动时会检查 WAL 存储是否支持条件创建，但不会检查一致性。
- **表数据的存储**：如果 WAL 和表数据存放在不同的存储中，表数据的存储也必须满足上述要求。GreptimeDB 启动时不检查这一点。
- **权限**：每个 Datanode 需要对自己的目录 `<prefix>/datanodes/<node_id>/` 拥有读、写、列举和删除权限，对其他所有 Datanode 的目录拥有读和列举权限。启动时的存储检查还需要对存储根目录下的 `.greptime_probe/` 拥有读、写、列举和删除权限，除非在 `[storage]` 中设置 `probe_on_startup = false`。如果所有 Datanode 共用一套凭证，例如同一个 StatefulSet 的 Pod 使用相同的 service account，它们都需要对整个 `<prefix>/` 拥有读、写、列举和删除权限。**这种情况下，出现故障或配置错误的 Datanode 可能删除其他 Datanode 的 WAL，包括只存在于其中、尚未 flush 的写入。**
- **每个集群使用独立的位置**：不要让两个集群，或者一个集群和一个单机实例，使用相同的 bucket 和 root 存放表数据。`prefix` 只隔离 WAL，因此只有在不存放表数据的存储中，使用不同的 `prefix` 才足够。

### 集群和 Datanode

- **只用于新集群**：请在创建集群时就选定这种 WAL。
- **每个节点 ID 只能有一个进程**：旧进程退出之后，才能用相同的节点 ID 启动新进程。Kubernetes StatefulSet 可以保证这一点，但强制删除 Pod 时除外；Deployment 的滚动更新不能保证。如果节点失联，请先确认进程已经退出，或者机器已经断电。仅仅网络隔离是不够的，因为旧进程可能仍在运行，并且仍能访问对象存储。新旧进程同时运行，可能丢失已确认的写入、使新进程的 WAL 停止工作，或导致 Datanode 无法启动。如果 `greptime_logstore_object_store_wal_poisoned_total` 增长，请先确认旧进程已经退出，再重启 Datanode。
- **优雅停机**：请留出足够的时间，让 Datanode 把内存中的 WAL 数据写入对象存储。对象存储没有响应时，停机可能需要约 2 分钟，因此在 Kubernetes 上请把 `terminationGracePeriodSeconds` 设置得比这更长。进程提前被终止时，按崩溃处理。
- **不要挂起 Datanode**：不要让 Datanode 休眠或冻结，也不要从内存快照克隆 Datanode。租约依赖本机的单调时钟，恢复运行的 Datanode 可能在租约过期后仍然确认写入。
- **保留已下线 Datanode 的 WAL**：不要删除 Datanode 的目录，即使该节点已经下线。其他 Region 可能还需要回放其中的 WAL 尾部，而 GreptimeDB 不提供查看方法。迁移已完成、节点上没有 Region，或者失败计数不再增长，都不能证明可以删除。对象存储的生命周期规则和其他自动删除机制，也必须排除整个 `<prefix>/`。**过早删除目录，会永久丢失已确认但尚未 flush 的写入。** 如果 Datanode 不再恢复运行，GreptimeDB 不会删除它的目录，该目录会一直占用存储空间。
- **目录已被删除的节点 ID 不要再使用**：仍然需要这些 WAL 的 Region 可能无法打开、使新 Datanode 的 WAL 停止工作，或者丢失尚未 flush 的写入而不报任何错误。如果目录仍然完整，并且旧进程已经退出，可以安全地重新使用该节点 ID。

### Metasrv 和元数据

- **时钟**：Metasrv 的系统时钟不能向前跳变，否则故障切换可能在旧租约过期之前开始。Metasrv 和 Datanode 的系统时钟相差不能超过 5 分钟。如果 Datanode 启动时的时钟超前更多，Metasrv 会拒绝该节点。
- **只有一个活跃的 Metasrv**：同一时刻只能有一个 Metasrv 发放租约，所有 Metasrv 实例必须使用相同的 `heartbeat_interval`。
- **元数据存储**：元数据存储的读写必须是线性一致的。
- **元数据快照**：请按照[恢复元数据快照](#恢复元数据快照)操作。Datanode 运行期间，不要修改 Metasrv 记录的 Datanode epoch。
- **不要手动修改路由**：只通过 [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) 移动 Region，参见下一节。

## 不要手动修改路由

直接修改表路由会跳过 WAL 交接，尚未 flush 的 WAL 尾部可能丢失，而且不报任何错误；Region 也可能无法在新 Datanode 上打开。如果该 Datanode 启动时 WAL 目录为空，它的 WAL 还可能停止工作，之后它会拒绝写入其所有使用 WAL 的 Region。

企业版命令 `greptime cli migrate-region-route` 用于改写元数据快照文件中的 Region 路由。它遇到第一张使用对象存储 WAL 的表就会停止，带 `--dry-run` 时也一样。此时它不会写出快照，其他表也不会处理，并返回 `Unsupported` 错误，其中包含以下内容：

```text
table <table> uses the object-store WAL; use region migration instead
```

[`greptime cli meta`](/reference/command-lines/utilities/metadata-interaction.md) 命令没有这项检查，开源版和企业版的二进制都是如此。**不要对使用对象存储 WAL 的表执行以下命令：**

| 命令 | 风险 |
| --- | --- |
| `greptime cli meta put table route` | 不经过 WAL 交接，直接替换表路由。 |
| `greptime cli meta put key --no-validate` | 可以不经任何校验，直接覆盖表路由和 Datanode 表元数据。 |
| `greptime cli meta del key`、`greptime cli meta del table` | 删除表的元数据。之后 Datanode 可能认为表已被删除，并删除它的 WAL。 |
| 在 Datanode 运行时执行 `greptime cli meta snapshot restore`，尤其是带 `--force` 时 | 替换正在使用的路由和 Datanode epoch。元数据存储非空时，`--force` 会覆盖它们。 |

## 恢复元数据快照

**只能恢复所有 Region 的 Leader 都与当前相同的快照。** 如果 Leader 不同，即使已经 flush，Region 也可能无法打开，错误中包含 `does not hold the history of region`；尚未 flush 的写入还可能丢失。如果第 1 到第 3 步中有任何一步无法完成，请不要恢复。请联系 Greptime 技术支持，不要按错误提示设置 `accept_missing_history`。

1. 启用[集群维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md)并[暂停 Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md)，避免 Region 移动。然后等待以下查询不再返回任何行：

   ```sql
   SELECT * FROM information_schema.procedure_info WHERE status NOT IN ('Done', 'Failed');
   ```

2. 停止写入，并 flush 所有表，包括 Metric Engine 的物理表。记录当前[待分配的表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md#获取待分配的表-id)。
3. 把[当前的元数据导出](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#导出操作)到新的快照文件，并用 `--file-path` 指定单独的文件名。如果 Metasrv 设置了 `store_key_prefix`，请在这里和第 5 步中传入相同的 `--store-key-prefix`。分别输出新快照和待恢复快照中的表路由：

   ```bash
   greptime cli meta snapshot info --file-path <snapshot_file> --inspect-key '__table_route/*'
   ```

   在类型为 `physical` 的路由中，两者必须包含相同的 `region.id`，并且每个 Region 的 `leader_peer.id` 相同。如果列表为空，或者没有包含集群的所有 Region，则检查不通过。

   再用 `--inspect-key '__table_info/*'` 执行该命令，两个快照的输出必须完全相同。否则，说明生成快照之后创建、修改或删除过表。

   待恢复的快照也不能包含未完成的 procedure，因为即使 Procedure Manager 已暂停，Metasrv 启动时仍会重新执行它们。对该快照执行以下命令，不能输出任何键：

   ```bash
   greptime cli meta snapshot info --file-path <snapshot_file> --inspect-key '/__procedure__/*'
   ```

4. 停止整个集群，包括所有 Datanode 和 Metasrv。
5. 把[快照恢复](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#导入操作)到空的元数据存储，不要使用 `--force`。请用 `--file-path` 指定第 3 步中检查过的文件。请检查命令输出：元数据存储非空时，该命令不会恢复任何内容，但仍然返回成功。
6. 启动 Metasrv。再次启用维护模式并暂停 Procedure Manager，因为恢复快照也会替换这些设置。如果现在待分配的表 ID 小于之前记录的值，请[把它设置为记录的值](/user-guide/deployments-administration/maintenance/sequence-management.md#设置待分配的表-id)，但保持 Procedure Manager 暂停。否则，新表可能重复使用已删除的表的 ID。请确认恢复模式已关闭。然后启动 Datanode 和其他组件。所有组件恢复正常后，关闭维护模式，恢复 Procedure Manager，然后恢复写入。

## 已知限制

### WAL 提供者和版本

- **不能切换**：已有的集群或表不能在这种 WAL 与 `raft_engine`、`kafka` 之间切换，即使事先 flush 过也一样。
- **不能使用 Noop WAL**：不要把 Datanode 切换到 [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md)，即使对象存储不可用也不行。GreptimeDB 不会拒绝这种配置，但 Region 打开时不会回放 WAL，**已确认但尚未 flush 的写入可能丢失**。请恢复对象存储的访问。
- **不能降级**：不支持集群模式对象存储 WAL 的版本，使用该配置会拒绝启动；换成 `raft_engine` 或 `kafka`，也无法打开这些表。

### 持久性

- **`enqueued` 模式可能丢失写入**：如果 Datanode 崩溃、在无法上传时停机，或者 Region 在上传之前被另一个 Datanode 接管，已确认但尚未写入对象存储的数据会丢失。与 Metasrv 失联的 Datanode 在租约过期后停止上传，续约后继续上传，因此短暂失联本身不会丢失这些数据。如果不能丢失已确认的写入，请使用默认的 `durable` 模式。
- **`skip_wal` 的行**：使用 `skip_wal` 写入的行在 flush 之后才会持久化。有计划的迁移会先 flush 这些行，无法 flush 时会回滚。Datanode 崩溃或重新加载 Region 时，或者 Region 在故障后被另一个 Datanode 接管时，这些行可能丢失。

### 回放 WAL 尾部期间

- **拒绝读取**：查询失败，返回可重试的错误 `Region <region_id> still has WAL tails to recover`。有计划的迁移之后，这段时间通常很短；故障切换之后，可能持续几秒到几分钟。只要查询涉及的任意一个 Region 受影响，整个查询就会失败，[读副本](/enterprise/read-replicas/overview.md)上的查询也是如此。Metric Engine 的多个指标可以共用一个物理 Region；如果它受影响，其中任何指标的查询只要读取该 Region 就会失败。客户端应当重试。迁移状态为 `Done` 时，Region 已接受写入，但可能仍然拒绝读取。要确认能否读取，请执行一个会读取该 Region 的查询；`information_schema` 不显示回放状态。
- **拒绝部分操作**：`TRUNCATE`、`ADMIN discard_unflushed`、大多数 `ALTER TABLE` 操作、[soft-drop](/enterprise/soft-drop.md) 和 repartition 会失败，并返回可重试的错误。修改表选项，以及添加可为空且没有默认值的列，仍然可以执行。
- **暂停 Compaction 和 GC**：该 Region 不执行 Compaction，SST 文件数量会增加。`ADMIN compact_table` 会返回成功，但不会对它执行 Compaction。GC 也不清理它的孤儿文件。
- **回放持续失败**：读取会一直被拒绝，原 Datanode 的 WAL 也无法完全回收。此时 `greptime_mito_tail_replay_failure_total` 增长，Datanode 日志中出现 `Failed to replay the pending WAL tails of region`。GreptimeDB 会持续重试，请排除故障原因，例如缺少权限。如果 WAL 已无法恢复，参见下一节。

### 丢弃无法回放的 WAL 尾部

:::danger 危险操作

`ADMIN discard_pending_tails` 会永久删除只存在于这些 WAL 尾部中的已确认写入。只有在原 Datanode 的 WAL 丢失或损坏，并且无法恢复时，才能使用。

:::

1. 在该 Region 当前 Leader 所在 Datanode 的日志中，找到 `Failed to replay the pending WAL tails of region`。日志中的 Region 形如 `4398046511104(1024, 0)`，括号前的数字就是 Region ID。
2. 在该错误的原因中，找到写入这段 WAL 尾部的节点，例如 `Failed to read the WAL of node 1 for region 4398046511104(1024, 0)`。不要使用 `region_peers` 中的节点 ID，它显示的是 Region 现在所在的节点。如果错误原因中没有节点，请不要猜测，也不要丢弃任何内容，请联系 Greptime 技术支持。
3. 丢弃该节点为这个 Region 写入的 WAL 尾部：

   ```sql
   ADMIN discard_pending_tails(4398046511104, 1);
   ```

该 Region 必须是可写的 Leader，否则该语句会失败。该语句返回丢弃的 WAL 尾部数量，没有匹配时返回 0。一个 Region 可能有来自多个节点的 WAL 尾部；如果回放仍然失败，请再次查看日志。

如果传入表名，例如 `ADMIN discard_pending_tails('my_table', 1)`，该语句会丢弃节点 1 在这张表的**所有** Region 中写入的 WAL 尾部，包括仍然可以回放的部分。如果返回错误，部分 Region 可能已经完成丢弃。该语句不接受 Metric Engine 的逻辑表；对物理表或物理 Region 执行时，会影响共享它的所有逻辑表。

Datanode 选项 `accept_missing_history` 和 `on_corrupted_segment` 在这里不起作用。它们只在 Datanode 读取自己的 WAL 时生效，回放其他 Datanode 的 WAL 尾部时不生效。不要为了解决回放失败而设置 `accept_missing_history = true`：它对该 Datanode 打开的所有 Region 生效，可能丢失这些 Region 尚未 flush 的写入。

不要把 `discard_pending_tails` 与 [`ADMIN discard_unflushed`](/reference/sql/admin.md#丢弃未刷盘数据) 混淆。后者用于 flush 反复失败并阻塞写入的 Region，会永久删除其中所有尚未 flush 的数据。它不能解决回放失败，而且在回放完成之前会被拒绝。

### 可用性

- **请求限流**：Region 较多的 Datanode 发生故障切换时，多个 Datanode 会同时读取同一个 WAL 目录。Amazon S3 的每个前缀每秒支持约 5,500 次 GET 请求，因此限流可能拖慢回放，延长拒绝读取的时间。
- **暂时拒绝写入**：对象存储限流时，Region 可能与自己之前的元数据更新发生冲突，并重新加载。该 Region 会在几秒到几十秒内拒绝写入，之后自动恢复。如果频繁出现，请检查对象存储是否限流。

### 预览阶段的限制

- **迁移回滚**：如果迁移超时并回滚，而目标 Datanode 仍在完成交接，目标 Datanode 仍可能提交对该 Region manifest 的修改，源 Datanode 随后需要重新加载该 Region。已写入 WAL 的数据会保留，但回滚之后在源 Datanode 上写入的 `skip_wal` 行可能丢失。
- **Repartition**：不要在生产环境中对使用这种 WAL 的表执行 repartition，无论是手动执行还是通过 [Auto Repartition](/enterprise/autopilot/auto-repartition.md)。如果 repartition 失败并回滚，或者表在 repartition 期间有写入，已确认的写入可能丢失，或被旧值覆盖。
